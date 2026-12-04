import { describe, it, expect, vi, beforeEach } from 'vitest'
import { prisma } from '@/lib/prisma'
import { logAuditEvent, AuditAction } from '@/features/auth/lib/audit-logger'
import {
	resolveFunnelColumn,
	resolveOwner,
	upsertLeadFromCrm,
} from '@/features/leads/services/lead-sync.service'

const FALLBACK_COLUMN = {
	idLeadFunnelColumn: 1,
	externalStatusKey: '__unmapped__',
	name: 'Sin mapear',
	isFallback: true,
	position: 0,
	active: true,
}

function makeExistingLead(overrides: Record<string, unknown> = {}) {
	return {
		idLead: 10,
		externalCrmId: 'crm-1',
		name: 'Juan',
		lastName: 'Perez',
		email: null,
		phone: null,
		identityNumber: null,
		originTag: null,
		externalUrl: null,
		idUser: null,
		idLeadFunnelColumn: 1,
		idBusiness: null,
		outcomeStatus: 'OPEN',
		active: true,
		createdAt: new Date('2026-01-01'),
		updatedAt: new Date('2026-01-01'),
		...overrides,
	}
}

vi.mock('@/lib/prisma', () => ({
	prisma: {
		leadFunnelColumn: {
			findFirst: vi.fn(),
		},
		user: {
			findFirst: vi.fn(),
		},
		lead: {
			findFirst: vi.fn(),
			findUnique: vi.fn(),
			findMany: vi.fn(),
			upsert: vi.fn(),
			updateMany: vi.fn(),
		},
		leadLink: { findMany: vi.fn(), upsert: vi.fn() },
		leadStageHistory: { create: vi.fn() },
		leadChangeHistory: { createMany: vi.fn() },
		leadCapture: { findFirst: vi.fn() },
		$transaction: vi.fn(),
		clientOrigin: {
			findMany: vi.fn(),
			create: vi.fn(),
		},
		leadClientOrigin: {
			findUnique: vi.fn(),
			findFirst: vi.fn(),
			create: vi.fn(),
			update: vi.fn(),
		},
	},
}))

vi.mock('@/features/auth/lib/audit-logger', () => ({
	logAuditEvent: vi.fn(),
	AuditAction: {
		LEAD_CREATED: 'LEAD_CREATED',
		LEAD_STATUS_CHANGED: 'LEAD_STATUS_CHANGED',
		LEAD_OWNER_ASSIGNED: 'LEAD_OWNER_ASSIGNED',
		LEAD_OWNER_UNRESOLVED: 'LEAD_OWNER_UNRESOLVED',
		LEAD_OUTCOME_STATUS_CHANGED: 'LEAD_OUTCOME_STATUS_CHANGED',
		LEAD_OUTCOME_STATUS_UNRESOLVED: 'LEAD_OUTCOME_STATUS_UNRESOLVED',
		LEAD_OUTCOME_STATUS_LOCKED: 'LEAD_OUTCOME_STATUS_LOCKED',
		LEAD_REACTIVATED: 'LEAD_REACTIVATED',
		LEAD_ORIGIN_CREATED: 'LEAD_ORIGIN_CREATED',
		LEAD_ORIGIN_ASSIGNED: 'LEAD_ORIGIN_ASSIGNED',
		LEAD_ORIGIN_INACTIVE: 'LEAD_ORIGIN_INACTIVE',
		LEAD_RELATED: 'LEAD_RELATED',
	},
	getClientIp: vi.fn(() => '127.0.0.1'),
	getUserAgent: vi.fn(() => 'n8n'),
}))

beforeEach(() => {
	vi.mocked(prisma.$transaction).mockImplementation(
		async (callback) =>
			(callback as unknown as (tx: typeof prisma) => Promise<unknown>)(
				prisma
			) as never
	)
	vi.mocked(prisma.leadLink.findMany).mockResolvedValue([])
	vi.mocked(prisma.lead.findMany).mockResolvedValue([])
	vi.mocked(prisma.lead.findUnique).mockResolvedValue(null)
})

describe('resolveFunnelColumn', () => {
	beforeEach(() => vi.clearAllMocks())

	it('returns the matched column when statusKey maps to one', async () => {
		const wonColumn = {
			...FALLBACK_COLUMN,
			idLeadFunnelColumn: 5,
			externalStatusKey: 'won',
			isFallback: false,
		}
		vi.mocked(prisma.leadFunnelColumn.findFirst).mockResolvedValue(
			wonColumn as never
		)

		const result = await resolveFunnelColumn('won')
		expect(result.idLeadFunnelColumn).toBe(5)
	})

	it('falls back to the "Sin mapear" column when statusKey matches nothing', async () => {
		vi.mocked(prisma.leadFunnelColumn.findFirst)
			.mockResolvedValueOnce(null) // exact statusKey lookup misses
			.mockResolvedValueOnce(FALLBACK_COLUMN as never) // fallback lookup

		const result = await resolveFunnelColumn('unknown_stage')
		expect(result.isFallback).toBe(true)
		expect(result.externalStatusKey).toBe('__unmapped__')
	})

	it('uses the transaction client for both the exact and fallback lookups', async () => {
		const findFirst = vi
			.fn()
			.mockResolvedValueOnce(null)
			.mockResolvedValueOnce(FALLBACK_COLUMN)
		const client = { leadFunnelColumn: { findFirst } } as unknown as Pick<
			typeof prisma,
			'leadFunnelColumn'
		>

		await expect(resolveFunnelColumn('unknown_stage', client)).resolves.toEqual(
			FALLBACK_COLUMN
		)
		expect(findFirst).toHaveBeenCalledTimes(2)
		expect(prisma.leadFunnelColumn.findFirst).not.toHaveBeenCalled()
	})
})

describe('resolveOwner', () => {
	beforeEach(() => vi.clearAllMocks())

	it('reassigns to a different resolved owner when ownerEmail matches a User', async () => {
		vi.mocked(prisma.user.findFirst).mockResolvedValue({
			idUser: 99,
		} as never)

		const result = await resolveOwner('agent@example.com')
		expect(result).toBe(99)
	})

	it('preserves current owner (returns undefined) when ownerEmail is absent', async () => {
		const result = await resolveOwner(undefined)
		expect(result).toBeUndefined()
		expect(prisma.user.findFirst).not.toHaveBeenCalled()
	})

	it('preserves current owner (returns undefined) when ownerEmail is empty', async () => {
		const result = await resolveOwner('')
		expect(result).toBeUndefined()
	})

	it('nulls the owner when ownerEmail matches no User', async () => {
		vi.mocked(prisma.user.findFirst).mockResolvedValue(null)

		const result = await resolveOwner('typo@example.com')
		expect(result).toBeNull()
	})

	it('matches case-insensitively and trims whitespace', async () => {
		vi.mocked(prisma.user.findFirst).mockResolvedValue({
			idUser: 99,
		} as never)

		const result = await resolveOwner('  Agent@Example.com  ')

		expect(result).toBe(99)
		expect(prisma.user.findFirst).toHaveBeenCalledWith(
			expect.objectContaining({
				where: expect.objectContaining({
					email: { equals: 'Agent@Example.com', mode: 'insensitive' },
				}),
			})
		)
	})

	it('uses the transaction client instead of another pool connection', async () => {
		const findFirst = vi.fn().mockResolvedValue({ idUser: 99 })
		const client = { user: { findFirst } } as unknown as Pick<
			typeof prisma,
			'user'
		>

		await expect(resolveOwner('agent@example.com', client)).resolves.toBe(99)
		expect(findFirst).toHaveBeenCalledOnce()
		expect(prisma.user.findFirst).not.toHaveBeenCalled()
	})

	it('treats wildcard characters in owner emails literally after trimming', async () => {
		vi.mocked(prisma.user.findFirst).mockResolvedValue(null)
		await expect(
			resolveOwner('  Agent_Name%Test@Example.com  ')
		).resolves.toBeNull()
		expect(prisma.user.findFirst).toHaveBeenCalledWith(
			expect.objectContaining({
				where: {
					email: {
						equals: String.raw`Agent\_Name\%Test@Example.com`,
						mode: 'insensitive',
					},
					active: true,
				},
			})
		)
	})
})

describe('upsertLeadFromCrm', () => {
	beforeEach(() => {
		vi.clearAllMocks()
		vi.mocked(prisma.leadFunnelColumn.findFirst).mockResolvedValue(
			FALLBACK_COLUMN as never
		)
		vi.mocked(prisma.lead.upsert).mockResolvedValue({
			idLead: 10,
		} as never)
		vi.mocked(prisma.lead.findMany).mockResolvedValue([])
	})


	it('rejects the old webhook once the existing record has been claimed by the GHL importer', async () => {
		vi.mocked(prisma.lead.findUnique).mockResolvedValue(
			makeExistingLead({ ghlOpportunityId: 'ghl-1' }) as never
		)

		await expect(upsertLeadFromCrm({ externalCrmId: 'crm-1', statusKey: '__unmapped__' })).rejects.toThrow(
			'La oportunidad se gestiona localmente en Financieramente'
		)
		expect(prisma.lead.upsert).not.toHaveBeenCalled()
	})

	it('rejects duplicate creation from an old contact-level webhook for an imported opportunity', async () => {
		vi.mocked(prisma.lead.findFirst).mockResolvedValueOnce({ ghlOpportunityId: 'ghl-1' } as never)

		await expect(upsertLeadFromCrm({ externalCrmId: 'ghl-contact-contact-1', statusKey: '__unmapped__' })).rejects.toThrow(
			'La oportunidad se gestiona localmente en Financieramente'
		)
		expect(prisma.lead.upsert).not.toHaveBeenCalled()
	})
	it('creates a lead and logs LEAD_CREATED when it did not previously exist', async () => {
		vi.mocked(prisma.lead.findUnique).mockResolvedValue(null)

		const result = await upsertLeadFromCrm({
			externalCrmId: 'crm-1',
			statusKey: '__unmapped__',
		})

		expect(result.created).toBe(true)
		expect(prisma.lead.upsert).toHaveBeenCalled()
		expect(logAuditEvent).toHaveBeenCalledWith(
			expect.objectContaining({ action: AuditAction.LEAD_CREATED })
		)
	})

	it('logs LEAD_OWNER_UNRESOLVED when ownerEmail matches no User', async () => {
		vi.mocked(prisma.lead.findUnique).mockResolvedValue(null)
		vi.mocked(prisma.user.findFirst).mockResolvedValue(null)

		await upsertLeadFromCrm({
			externalCrmId: 'crm-2',
			statusKey: '__unmapped__',
			ownerEmail: 'typo@example.com',
		})

		expect(logAuditEvent).toHaveBeenCalledWith(
			expect.objectContaining({
				action: AuditAction.LEAD_OWNER_UNRESOLVED,
			})
		)
	})

	describe('outcomeStatus resolution (D14, not yet WON)', () => {
		it('defaults to OPEN when created without outcomeStatus (no attempt, no audit)', async () => {
			vi.mocked(prisma.lead.findUnique).mockResolvedValue(null)

			await upsertLeadFromCrm({
				externalCrmId: 'crm-1',
				statusKey: 'new',
			})

			const upsertCall = vi.mocked(prisma.lead.upsert).mock.calls[0][0]
			expect(upsertCall.create).not.toHaveProperty('outcomeStatus')
			expect(logAuditEvent).not.toHaveBeenCalledWith(
				expect.objectContaining({
					action: AuditAction.LEAD_OUTCOME_STATUS_CHANGED,
				})
			)
		})

		it('preserves the stored outcomeStatus when the payload omits it on update', async () => {
			vi.mocked(prisma.lead.findUnique).mockResolvedValue(
				makeExistingLead({ outcomeStatus: 'LOST' }) as never
			)

			await upsertLeadFromCrm({
				externalCrmId: 'crm-1',
				statusKey: 'new',
			})

			const upsertCall = vi.mocked(prisma.lead.upsert).mock.calls[0][0]
			expect(upsertCall.update).not.toHaveProperty('outcomeStatus')
			expect(logAuditEvent).not.toHaveBeenCalledWith(
				expect.objectContaining({
					action: AuditAction.LEAD_OUTCOME_STATUS_CHANGED,
				})
			)
		})

		it('overwrites a recognized different value and emits exactly one LEAD_OUTCOME_STATUS_CHANGED', async () => {
			vi.mocked(prisma.lead.findUnique).mockResolvedValue(
				makeExistingLead({ outcomeStatus: 'OPEN' }) as never
			)

			await upsertLeadFromCrm({
				externalCrmId: 'crm-1',
				statusKey: 'new',
				outcomeStatus: 'LOST',
			})

			const upsertCall = vi.mocked(prisma.lead.upsert).mock.calls[0][0]
			expect(upsertCall.update).toMatchObject({ outcomeStatus: 'LOST' })
			expect(logAuditEvent).toHaveBeenCalledTimes(1 + 1) // LEAD_STATUS_CHANGED + this one
			expect(logAuditEvent).toHaveBeenCalledWith(
				expect.objectContaining({
					action: AuditAction.LEAD_OUTCOME_STATUS_CHANGED,
				})
			)
		})

		it('normalizes an unrecognized value to OPEN, audits UNRESOLVED, and still returns 200-equivalent success', async () => {
			vi.mocked(prisma.lead.findUnique).mockResolvedValue(
				makeExistingLead({ outcomeStatus: 'OPEN' }) as never
			)

			const result = await upsertLeadFromCrm({
				externalCrmId: 'crm-1',
				statusKey: 'new',
				outcomeStatus: 'IN_REVIEW',
			})

			expect(result.idLead).toBe(10)
			expect(logAuditEvent).toHaveBeenCalledWith(
				expect.objectContaining({
					action: AuditAction.LEAD_OUTCOME_STATUS_UNRESOLVED,
				})
			)
		})

		it('stays silent (no LEAD_OUTCOME_STATUS_CHANGED) on an identical re-post', async () => {
			vi.mocked(prisma.lead.findUnique).mockResolvedValue(
				makeExistingLead({ outcomeStatus: 'LOST' }) as never
			)

			await upsertLeadFromCrm({
				externalCrmId: 'crm-1',
				statusKey: 'new',
				outcomeStatus: 'LOST',
			})

			expect(logAuditEvent).not.toHaveBeenCalledWith(
				expect.objectContaining({
					action: AuditAction.LEAD_OUTCOME_STATUS_CHANGED,
				})
			)
		})
	})

	describe('outcomeStatus lock — WON is terminal (D19-D23)', () => {
		it('discards a different recognized outcomeStatus, keeps WON, still updates other fields, audits exactly one LOCKED and zero CHANGED', async () => {
			vi.mocked(prisma.lead.findUnique).mockResolvedValue(
				makeExistingLead({ outcomeStatus: 'WON', idBusiness: null }) as never
			)
			vi.mocked(prisma.leadFunnelColumn.findFirst).mockResolvedValue({
				...FALLBACK_COLUMN,
				idLeadFunnelColumn: 7,
				externalStatusKey: 'negotiation',
				isFallback: false,
			} as never)

			await upsertLeadFromCrm({
				externalCrmId: 'crm-1',
				statusKey: 'negotiation',
				outcomeStatus: 'LOST',
			})

			const upsertCall = vi.mocked(prisma.lead.upsert).mock.calls[0][0]
			expect(upsertCall.update).toMatchObject({
				outcomeStatus: 'WON',
				idLeadFunnelColumn: 7,
			})
			expect(logAuditEvent).toHaveBeenCalledWith(
				expect.objectContaining({
					action: AuditAction.LEAD_OUTCOME_STATUS_LOCKED,
				})
			)
			expect(logAuditEvent).not.toHaveBeenCalledWith(
				expect.objectContaining({
					action: AuditAction.LEAD_OUTCOME_STATUS_CHANGED,
				})
			)
		})

		it('does not lock/audit at all when the payload omits outcomeStatus entirely', async () => {
			vi.mocked(prisma.lead.findUnique).mockResolvedValue(
				makeExistingLead({ outcomeStatus: 'WON' }) as never
			)

			await upsertLeadFromCrm({
				externalCrmId: 'crm-1',
				statusKey: 'new',
			})

			expect(logAuditEvent).not.toHaveBeenCalledWith(
				expect.objectContaining({
					action: AuditAction.LEAD_OUTCOME_STATUS_LOCKED,
				})
			)
		})

		it('re-posting WON on a WON lead is idempotent: no lock, no CHANGED', async () => {
			vi.mocked(prisma.lead.findUnique).mockResolvedValue(
				makeExistingLead({ outcomeStatus: 'WON' }) as never
			)

			await upsertLeadFromCrm({
				externalCrmId: 'crm-1',
				statusKey: 'new',
				outcomeStatus: 'WON',
			})

			expect(logAuditEvent).not.toHaveBeenCalledWith(
				expect.objectContaining({
					action: AuditAction.LEAD_OUTCOME_STATUS_LOCKED,
				})
			)
			expect(logAuditEvent).not.toHaveBeenCalledWith(
				expect.objectContaining({
					action: AuditAction.LEAD_OUTCOME_STATUS_CHANGED,
				})
			)
		})

		it('an unrecognized value against a WON lead emits BOTH UNRESOLVED and LOCKED, lead stays WON', async () => {
			vi.mocked(prisma.lead.findUnique).mockResolvedValue(
				makeExistingLead({ outcomeStatus: 'WON' }) as never
			)

			await upsertLeadFromCrm({
				externalCrmId: 'crm-1',
				statusKey: 'new',
				outcomeStatus: 'CLOSED',
			})

			const upsertCall = vi.mocked(prisma.lead.upsert).mock.calls[0][0]
			expect(upsertCall.update).toMatchObject({ outcomeStatus: 'WON' })
			expect(logAuditEvent).toHaveBeenCalledWith(
				expect.objectContaining({
					action: AuditAction.LEAD_OUTCOME_STATUS_UNRESOLVED,
				})
			)
			expect(logAuditEvent).toHaveBeenCalledWith(
				expect.objectContaining({
					action: AuditAction.LEAD_OUTCOME_STATUS_LOCKED,
				})
			)
		})

		it('lock behaves identically whether the WON lead is already converted (idBusiness set) or not', async () => {
			vi.mocked(prisma.lead.findUnique).mockResolvedValue(
				makeExistingLead({ outcomeStatus: 'WON', idBusiness: 42 }) as never
			)

			await upsertLeadFromCrm({
				externalCrmId: 'crm-1',
				statusKey: 'new',
				outcomeStatus: 'ABANDONED',
			})

			const upsertCall = vi.mocked(prisma.lead.upsert).mock.calls[0][0]
			expect(upsertCall.update).toMatchObject({ outcomeStatus: 'WON' })
			expect(logAuditEvent).toHaveBeenCalledWith(
				expect.objectContaining({
					action: AuditAction.LEAD_OUTCOME_STATUS_LOCKED,
				})
			)
		})
	})

	describe('historical timestamps (createdAt immutability)', () => {
		it('create without createdAt falls back to receivedAt', async () => {
			vi.mocked(prisma.lead.findUnique).mockResolvedValue(null)

			await upsertLeadFromCrm({
				externalCrmId: 'crm-1',
				statusKey: 'new',
			})

			const upsertCall = vi.mocked(prisma.lead.upsert).mock.calls[0][0]
			expect(upsertCall.create).toHaveProperty('createdAt')
			expect(upsertCall.create.createdAt).toBeInstanceOf(Date)
		})

		it('create with createdAt stores the payload value', async () => {
			vi.mocked(prisma.lead.findUnique).mockResolvedValue(null)
			const createdAt = new Date('2020-06-01T08:00:00-05:00')

			await upsertLeadFromCrm({
				externalCrmId: 'crm-1',
				statusKey: 'new',
				createdAt,
			})

			const upsertCall = vi.mocked(prisma.lead.upsert).mock.calls[0][0]
			expect(upsertCall.create.createdAt).toEqual(createdAt)
		})

		it('update never includes createdAt, even when the payload carries a different value', async () => {
			vi.mocked(prisma.lead.findUnique).mockResolvedValue(
				makeExistingLead({ createdAt: new Date('2020-01-01') }) as never
			)

			await upsertLeadFromCrm({
				externalCrmId: 'crm-1',
				statusKey: 'new',
				createdAt: new Date('2025-01-01'),
			})

			const upsertCall = vi.mocked(prisma.lead.upsert).mock.calls[0][0]
			expect(upsertCall.update).not.toHaveProperty('createdAt')
		})

		it('update without createdAt in payload still omits createdAt', async () => {
			vi.mocked(prisma.lead.findUnique).mockResolvedValue(
				makeExistingLead() as never
			)

			await upsertLeadFromCrm({
				externalCrmId: 'crm-1',
				statusKey: 'new',
			})

			const upsertCall = vi.mocked(prisma.lead.upsert).mock.calls[0][0]
			expect(upsertCall.update).not.toHaveProperty('createdAt')
		})
	})

	describe('updatedAt resolution on every sync', () => {
		it('applies updatedAt on create using the payload value', async () => {
			vi.mocked(prisma.lead.findUnique).mockResolvedValue(null)
			const updatedAt = new Date('2020-06-02T08:00:00-05:00')

			await upsertLeadFromCrm({
				externalCrmId: 'crm-1',
				statusKey: 'new',
				updatedAt,
			})

			const upsertCall = vi.mocked(prisma.lead.upsert).mock.calls[0][0]
			expect(upsertCall.create.updatedAt).toEqual(updatedAt)
		})

		it('applies updatedAt on update using the payload value', async () => {
			vi.mocked(prisma.lead.findUnique).mockResolvedValue(
				makeExistingLead() as never
			)
			const updatedAt = new Date('2020-06-03T08:00:00-05:00')

			await upsertLeadFromCrm({
				externalCrmId: 'crm-1',
				statusKey: 'new',
				updatedAt,
			})

			const upsertCall = vi.mocked(prisma.lead.upsert).mock.calls[0][0]
			expect(upsertCall.update.updatedAt).toEqual(updatedAt)
		})

		it('falls back to receivedAt on both branches when updatedAt is absent', async () => {
			vi.mocked(prisma.lead.findUnique).mockResolvedValueOnce(null)
			await upsertLeadFromCrm({
				externalCrmId: 'crm-1',
				statusKey: 'new',
			})
			const createCall = vi.mocked(prisma.lead.upsert).mock.calls[0][0]
			expect(createCall.create.updatedAt).toBeInstanceOf(Date)

			vi.mocked(prisma.lead.findUnique).mockResolvedValueOnce(
				makeExistingLead() as never
			)
			await upsertLeadFromCrm({
				externalCrmId: 'crm-1',
				statusKey: 'new',
			})
			const updateCall = vi.mocked(prisma.lead.upsert).mock.calls[1][0]
			expect(updateCall.update.updatedAt).toBeInstanceOf(Date)
		})
	})

	describe('forced active revival + LEAD_REACTIVATED (D2b)', () => {
		it('sets active: true on both create and update branches', async () => {
			vi.mocked(prisma.lead.findUnique).mockResolvedValueOnce(null)
			await upsertLeadFromCrm({
				externalCrmId: 'crm-1',
				statusKey: 'new',
			})
			const createCall = vi.mocked(prisma.lead.upsert).mock.calls[0][0]
			expect(createCall.create.active).toBe(true)

			vi.mocked(prisma.lead.findUnique).mockResolvedValueOnce(
				makeExistingLead({ active: false }) as never
			)
			await upsertLeadFromCrm({
				externalCrmId: 'crm-1',
				statusKey: 'new',
			})
			const updateCall = vi.mocked(prisma.lead.upsert).mock.calls[1][0]
			expect(updateCall.update.active).toBe(true)
		})

		it('resync of an active lead stays active and does not emit LEAD_REACTIVATED', async () => {
			vi.mocked(prisma.lead.findUnique).mockResolvedValue(
				makeExistingLead({ active: true }) as never
			)

			await upsertLeadFromCrm({
				externalCrmId: 'crm-1',
				statusKey: 'new',
			})

			expect(logAuditEvent).not.toHaveBeenCalledWith(
				expect.objectContaining({ action: AuditAction.LEAD_REACTIVATED })
			)
		})

		it('resync of an inactive lead emits LEAD_REACTIVATED exactly once', async () => {
			vi.mocked(prisma.lead.findUnique).mockResolvedValue(
				makeExistingLead({ active: false }) as never
			)

			await upsertLeadFromCrm({
				externalCrmId: 'crm-1',
				statusKey: 'new',
			})

			expect(logAuditEvent).toHaveBeenCalledWith(
				expect.objectContaining({ action: AuditAction.LEAD_REACTIVATED })
			)
			expect(
				vi
					.mocked(logAuditEvent)
					.mock.calls.filter(
						(call) => call[0].action === AuditAction.LEAD_REACTIVATED
					)
			).toHaveLength(1)
		})

		it('a new create never emits LEAD_REACTIVATED', async () => {
			vi.mocked(prisma.lead.findUnique).mockResolvedValue(null)

			await upsertLeadFromCrm({
				externalCrmId: 'crm-1',
				statusKey: 'new',
			})

			expect(logAuditEvent).not.toHaveBeenCalledWith(
				expect.objectContaining({ action: AuditAction.LEAD_REACTIVATED })
			)
		})
	})
})

describe('upsertLeadFromCrm — stage history (crm-phase-0-foundation)', () => {
	const WON_COLUMN = {
		...FALLBACK_COLUMN,
		idLeadFunnelColumn: 5,
		externalStatusKey: 'won',
		isFallback: false,
	}

	beforeEach(() => {
		vi.clearAllMocks()
		vi.mocked(prisma.leadFunnelColumn.findFirst).mockResolvedValue(
			WON_COLUMN as never
		)
		vi.mocked(prisma.lead.upsert).mockResolvedValue({ idLead: 10 } as never)
	})

	it('records the first stage of a new lead with source CRM_SYNC', async () => {
		vi.mocked(prisma.lead.findUnique).mockResolvedValue(null)

		await upsertLeadFromCrm({
			externalCrmId: 'crm-1',
			statusKey: 'won',
		})

		expect(prisma.leadStageHistory.create).toHaveBeenCalledWith({
			data: expect.objectContaining({
				idLead: 10,
				fromIdLeadFunnelColumn: null,
				toIdLeadFunnelColumn: 5,
				source: 'CRM_SYNC',
			}),
		})
	})

	it('passes the previous column so a move is recorded from → to', async () => {
		vi.mocked(prisma.lead.findUnique).mockResolvedValue(
			makeExistingLead({ idLeadFunnelColumn: 1 }) as never
		)

		await upsertLeadFromCrm({
			externalCrmId: 'crm-1',
			statusKey: 'won',
		})

		expect(prisma.leadStageHistory.create).toHaveBeenCalledWith({
			data: expect.objectContaining({
				fromIdLeadFunnelColumn: 1,
				toIdLeadFunnelColumn: 5,
			}),
		})
	})

	it('uses the payload updatedAt as changedAt for historical syncs', async () => {
		vi.mocked(prisma.lead.findUnique).mockResolvedValue(
			makeExistingLead({ idLeadFunnelColumn: 1 }) as never
		)
		const updatedAt = new Date('2026-08-01T10:00:00Z')

		await upsertLeadFromCrm({
			externalCrmId: 'crm-1',
			statusKey: 'won',
			updatedAt,
		})

		expect(prisma.leadStageHistory.create).toHaveBeenCalledWith({
			data: expect.objectContaining({ changedAt: updatedAt }),
		})
	})

	it('falls back to the processing instant as changedAt', async () => {
		vi.mocked(prisma.lead.findUnique).mockResolvedValue(null)
		const before = Date.now()

		await upsertLeadFromCrm({
			externalCrmId: 'crm-1',
			statusKey: 'won',
		})

		const [{ data: input }] = vi.mocked(prisma.leadStageHistory.create).mock
			.calls[0]!
		expect((input.changedAt as Date).getTime()).toBeGreaterThanOrEqual(before)
	})
})

describe('upsertLeadFromCrm origin label', () => {
	beforeEach(() => {
		vi.clearAllMocks()
		vi.mocked(prisma.leadFunnelColumn.findFirst).mockResolvedValue(
			FALLBACK_COLUMN as never
		)
		vi.mocked(prisma.lead.upsert).mockResolvedValue({ idLead: 10 } as never)
		vi.mocked(prisma.lead.findUnique).mockResolvedValue(null)
		vi.mocked(prisma.lead.findMany).mockResolvedValue([])
	})

	it('creates the client origin, labels originTag and links the pivot', async () => {
		vi.mocked(prisma.clientOrigin.findMany).mockResolvedValue([])
		vi.mocked(prisma.clientOrigin.create).mockResolvedValue({
			idClientOrigin: 8,
			name: 'Money Map',
		} as never)
		vi.mocked(prisma.leadClientOrigin.findUnique).mockResolvedValue(null)

		const result = await upsertLeadFromCrm({
			externalCrmId: 'crm-1',
			statusKey: 'new',
			utm_source: 'Money Map',
		})

		const upsertCall = vi.mocked(prisma.lead.upsert).mock.calls[0][0]
		expect(upsertCall.create.originTag).toBe('Money Map')
		expect(prisma.leadClientOrigin.create).toHaveBeenCalledWith(
			expect.objectContaining({
				data: expect.objectContaining({
					idLead: 10,
					idClientOrigin: 8,
					active: true,
				}),
			})
		)
		expect(result.origin).toEqual({ code: 'money_map', name: 'Money Map' })
		expect(logAuditEvent).toHaveBeenCalledWith(
			expect.objectContaining({ action: AuditAction.LEAD_ORIGIN_CREATED })
		)
		expect(logAuditEvent).toHaveBeenCalledWith(
			expect.objectContaining({ action: AuditAction.LEAD_ORIGIN_ASSIGNED })
		)
	})

	it('does not label the lead when the client origin is inactive', async () => {
		vi.mocked(prisma.clientOrigin.findMany).mockResolvedValue([
			{ idClientOrigin: 8, name: 'Money Map', status: false },
		] as never)

		const result = await upsertLeadFromCrm({
			externalCrmId: 'crm-1',
			statusKey: 'new',
			utm_source: 'Money Map',
		})

		const upsertCall = vi.mocked(prisma.lead.upsert).mock.calls[0][0]
		expect(upsertCall.create.originTag).toBeUndefined()
		expect(prisma.leadClientOrigin.create).not.toHaveBeenCalled()
		expect(result.origin).toBeNull()
		expect(logAuditEvent).toHaveBeenCalledWith(
			expect.objectContaining({ action: AuditAction.LEAD_ORIGIN_INACTIVE })
		)
	})

	it('links the new CRM card to the form lead when the same person arrives from another origin', async () => {
		vi.mocked(prisma.lead.findMany).mockResolvedValue([
			{ idLead: 8, idUser: 15 },
		] as never)
		vi.mocked(prisma.user.findFirst).mockResolvedValue({ idUser: 99 } as never)
		vi.mocked(prisma.lead.upsert).mockResolvedValue({
			idLead: 44,
			idUser: 15,
		} as never)
		vi.mocked(prisma.clientOrigin.findMany).mockResolvedValue([
			{ idClientOrigin: 20, name: 'Money Flow', status: true },
		] as never)
		vi.mocked(prisma.leadClientOrigin.findFirst).mockResolvedValue(null)
		vi.mocked(prisma.leadClientOrigin.findUnique).mockResolvedValue(null)

		const linkedAt = new Date('2026-11-20T19:00:00.000Z')
		const result = await upsertLeadFromCrm({
			externalCrmId: 'crm-flow-1',
			statusKey: 'new',
			name: 'Ana',
			lastName: 'Pérez',
			email: 'ana.nueva@example.com',
			phone: '3005550101',
			identityNumber: '1234567890',
			ownerEmail: 'otro.asesor@example.com',
			utm_source: 'Money Flow',
			updatedAt: linkedAt,
		})

		expect(result).toEqual({
			idLead: 44,
			created: true,
			origin: { code: 'money_flow', name: 'Money Flow' },
		})
		expect(prisma.lead.findMany).toHaveBeenCalledWith(
			expect.objectContaining({
				where: expect.objectContaining({
					OR: expect.arrayContaining([{ identityNumber: '1234567890' }]),
					active: true,
				}),
			})
		)
		const upsertCall = vi.mocked(prisma.lead.upsert).mock.calls[0]![0]
		expect(upsertCall.create.idUser).toBeUndefined()
		expect(upsertCall.create.originTag).toBe('Money Flow')
		expect(upsertCall.create.email).toBe('ana.nueva@example.com')
		expect(prisma.leadLink.upsert).toHaveBeenCalledWith(
			expect.objectContaining({
				create: expect.objectContaining({
					idLead: 44,
					idRelatedLead: 8,
					idClientOrigin: 20,
					source: 'AUTO',
					active: true,
					linkedAt,
				}),
			})
		)
		expect(logAuditEvent).toHaveBeenCalledWith(
			expect.objectContaining({
				action: AuditAction.LEAD_RELATED,
				details: expect.stringContaining('relacionado automáticamente'),
			})
		)
	})

	it('links every contact match and applies the explicit resolved owner', async () => {
		vi.mocked(prisma.lead.findMany).mockResolvedValue([
			{ idLead: 8, idUser: 15 },
			{ idLead: 9, idUser: 16 },
		] as never)
		vi.mocked(prisma.user.findFirst).mockResolvedValue({ idUser: 99 } as never)
		vi.mocked(prisma.lead.upsert).mockResolvedValue({
			idLead: 45,
			idUser: 99,
		} as never)
		vi.mocked(prisma.clientOrigin.findMany).mockResolvedValue([
			{ idClientOrigin: 20, name: 'Money Flow', status: true },
		] as never)
		vi.mocked(prisma.leadClientOrigin.findFirst).mockResolvedValue(null)
		vi.mocked(prisma.leadClientOrigin.findUnique).mockResolvedValue(null)

		await upsertLeadFromCrm({
			externalCrmId: 'crm-flow-2',
			statusKey: 'new',
			name: 'Ana',
			email: 'ana@example.com',
			identityNumber: '1234567890',
			ownerEmail: 'otro.asesor@example.com',
			utm_source: 'Money Flow',
		})

		const upsertCall = vi.mocked(prisma.lead.upsert).mock.calls.at(-1)![0]
		expect(upsertCall.create.idUser).toBeUndefined()
		expect(prisma.leadLink.upsert).toHaveBeenCalledTimes(2)
	})
})

describe('CSV name-based owner resolution isolation', () => {
	it('the webhook path never references resolveOwnerByName — name-based assignment stays exclusive to the CSV import', () => {
		const sources = [resolveOwner, upsertLeadFromCrm, resolveFunnelColumn].map(
			(fn) => fn.toString()
		)
		for (const source of sources) {
			expect(source).not.toContain('resolveOwnerByName')
		}
	})
})

describe('CRM capture and group invariants', () => {
	beforeEach(() => {
		vi.clearAllMocks()
		vi.mocked(prisma.leadFunnelColumn.findFirst).mockResolvedValue(
			FALLBACK_COLUMN as never
		)
		vi.mocked(prisma.lead.upsert).mockResolvedValue({ idLead: 10 } as never)
	})
	it('rejects replacing a stored capture before any mutation', async () => {
		vi.mocked(prisma.lead.findUnique).mockResolvedValue(
			makeExistingLead({ idLeadCapture: 1 }) as never
		)
		await expect(
			upsertLeadFromCrm({
				externalCrmId: 'crm-1',
				statusKey: 'new',
				idLeadCapture: 2,
			})
		).rejects.toThrow()
		expect(prisma.lead.upsert).not.toHaveBeenCalled()
		expect(prisma.leadLink.upsert).not.toHaveBeenCalled()
	})
	it('retains an unchanged inactive capture and first attribution on retry', async () => {
		vi.mocked(prisma.lead.findUnique).mockResolvedValue(
			makeExistingLead({
				idLeadCapture: 1,
				referrerName: 'First',
				originTag: 'First source',
			}) as never
		)
		await upsertLeadFromCrm({
			externalCrmId: 'crm-1',
			statusKey: 'new',
			idLeadCapture: 1,
			referrerName: 'Later',
			originTag: 'Later source',
		})
		expect(prisma.leadCapture.findFirst).not.toHaveBeenCalled()
		const { update } = vi.mocked(prisma.lead.upsert).mock.calls[0]![0]
		expect(update).not.toHaveProperty('idLeadCapture')
		expect(update).not.toHaveProperty('referrerName')
		expect(update).not.toHaveProperty('originTag')
		expect(prisma.leadStageHistory.create).not.toHaveBeenCalled()
	})
	it('inherits a known related owner when the supplied email is unmatched', async () => {
		vi.mocked(prisma.user.findFirst)
			.mockResolvedValueOnce(null)
			.mockResolvedValue({
				idUser: 15,
				name: 'Advisor',
				lastName: 'One',
			} as never)
		vi.mocked(prisma.lead.findMany)
			.mockResolvedValueOnce([{ idLead: 8 }] as never)
			.mockResolvedValueOnce([
				{ idLead: 10, idUser: null },
				{ idLead: 8, idUser: 15 },
			] as never)
			.mockResolvedValueOnce([{ idLead: 10, user: null }] as never)
		await upsertLeadFromCrm({
			externalCrmId: 'crm-1',
			statusKey: 'new',
			email: 'same@example.com',
			ownerEmail: 'unmatched@example.com',
		})
		expect(prisma.lead.updateMany).toHaveBeenCalledWith(
			expect.objectContaining({ data: expect.objectContaining({ idUser: 15 }) })
		)
		expect(prisma.leadLink.upsert).toHaveBeenCalledWith(
			expect.objectContaining({
				create: expect.objectContaining({
					idLead: 10,
					idRelatedLead: 8,
					active: true,
				}),
			})
		)
		expect(prisma.leadChangeHistory.createMany).toHaveBeenCalledWith(
			expect.objectContaining({
				data: expect.arrayContaining([
					expect.objectContaining({
						idLead: 10,
						kind: 'OWNER',
						source: 'SYSTEM',
					}),
				]),
			})
		)
		expect(prisma.$transaction).toHaveBeenCalledWith(expect.any(Function), {
			isolationLevel: 'Serializable',
		})
	})
	it('rejects conflicting related owners without an explicit resolved target', async () => {
		vi.mocked(prisma.lead.findMany)
			.mockResolvedValueOnce([{ idLead: 8 }, { idLead: 9 }] as never)
			.mockResolvedValueOnce([
				{ idLead: 8, idUser: 15 },
				{ idLead: 9, idUser: 16 },
			] as never)
		await expect(
			upsertLeadFromCrm({
				externalCrmId: 'crm-1',
				statusKey: 'new',
				email: 'same@example.com',
			})
		).rejects.toThrow('No fue posible modificar el grupo relacionado')
		expect(prisma.leadLink.upsert).not.toHaveBeenCalled()
		expect(logAuditEvent).not.toHaveBeenCalled()
	})
})
