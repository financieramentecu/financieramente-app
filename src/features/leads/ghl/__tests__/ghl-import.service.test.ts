import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { importGhlPage } from '../ghl-import.service'

const db = vi.hoisted(() => ({
	lead: {
		findUnique: vi.fn(),
		findMany: vi.fn(),
		findFirst: vi.fn(),
		create: vi.fn(),
		update: vi.fn(),
		updateMany: vi.fn(),
	},
	user: { findFirst: vi.fn() },
	leadLink: { findMany: vi.fn(), create: vi.fn(), upsert: vi.fn() },
	leadStageHistory: { create: vi.fn(), findFirst: vi.fn() },
	leadChangeHistory: { findFirst: vi.fn(), createMany: vi.fn() },
	leadFunnelColumn: { findMany: vi.fn() },
	audit: vi.fn(),
}))

vi.mock('@/lib/prisma', () => ({
	prisma: { ...db, $transaction: vi.fn((callback) => callback(db)) },
}))
vi.mock('@/features/auth/lib/audit-logger', () => ({
	AuditAction: { LEAD_GHL_IMPORT_COMPLETED: 'LEAD_GHL_IMPORT_COMPLETED' },
	logAuditEvent: db.audit,
}))

const row = {
	id: 'opportunity-1',
	locationId: 'location-1',
	contactId: 'contact-1',
	pipelineStageId: 'stage-1',
	status: 'open',
	monetaryValue: 0,
	createdAt: '2026-11-18T13:44:00-05:00',
	updatedAt: '2026-11-19T09:00:00-05:00',
	contact: { firstName: 'Cliente de prueba' },
}
function batch(opportunities: Record<string, unknown>[], preview = false) {
	return {
		mode: 'ingest' as const,
		actorEmail: 'admin@example.test',
		preview,
		opportunities,
		total: opportunities.length,
		nextCursor: null,
	}
}

describe('importGhlPage', () => {
	beforeEach(() => {
		vi.resetAllMocks()
		vi.stubEnv('GHL_IMPORT_LOCATION_ID', 'location-1')
		vi.stubEnv('GHL_IMPORT_STAGE_MAP', '{"stage-1":"NEW"}')
		vi.stubEnv('GHL_IMPORT_OWNER_MAP', '')
		vi.stubEnv('GHL_IMPORT_LEGACY_CONTACT_MAP', '')
		db.leadFunnelColumn.findMany.mockResolvedValue([
			{ idLeadFunnelColumn: 1, externalStatusKey: 'NEW' },
			{ idLeadFunnelColumn: 2, externalStatusKey: '__unmapped__' },
		])
		db.lead.findUnique.mockResolvedValue(null)
		db.lead.findMany.mockResolvedValue([])
		db.lead.findFirst.mockResolvedValue(null)
		db.leadLink.findMany.mockResolvedValue([])
		db.leadStageHistory.findFirst.mockResolvedValue(null)
		db.leadChangeHistory.findFirst.mockResolvedValue(null)
		db.lead.create.mockResolvedValue({ idLead: 7 })
		db.lead.update.mockResolvedValue({ idLead: 7 })
	})

	afterEach(() => {
		vi.unstubAllEnvs()
	})

	it('previews a page without any database mutations or external writes', async () => {
		await expect(importGhlPage(batch([row], true))).resolves.toMatchObject({
			created: 1,
			updated: 0,
			total: 1,
		})
		expect(db.lead.create).not.toHaveBeenCalled()
		expect(db.lead.update).not.toHaveBeenCalled()
		expect(db.leadStageHistory.create).not.toHaveBeenCalled()
		expect(db.audit).not.toHaveBeenCalled()
	})

	it.each([true, false])(
		'ignores closed GHL opportunities before resolving lead identity (preview %s)',
		async (preview) => {
			const opportunities = ['won', 'lost', 'abandoned'].map((status) => ({
				...row,
				id: status,
				status,
			}))

			await expect(
				importGhlPage(batch(opportunities, preview))
			).resolves.toMatchObject({
				created: 0,
				updated: 0,
				unchanged: 0,
				review: [],
			})
			expect(db.lead.findUnique).not.toHaveBeenCalled()
			expect(db.lead.create).not.toHaveBeenCalled()
			expect(db.lead.update).not.toHaveBeenCalled()
		}
	)

	it('returns the next cursor from the normalized n8n batch', async () => {
		await expect(
			importGhlPage({
				...batch([row], true),
				nextCursor: [49, 'opportunity-49'],
			})
		).resolves.toMatchObject({ nextCursor: [49, 'opportunity-49'] })
	})

	it('creates distinct opportunities for one identified person and links their records', async () => {
		db.lead.findFirst
			.mockResolvedValueOnce(null)
			.mockResolvedValueOnce({ idLead: 7 })
		db.lead.create
			.mockResolvedValueOnce({ idLead: 7 })
			.mockResolvedValueOnce({ idLead: 8 })

		await expect(
			importGhlPage(batch([row, { ...row, id: 'opportunity-2' }]))
		).resolves.toMatchObject({ created: 2 })
		expect(db.lead.create).toHaveBeenNthCalledWith(1, {
			data: expect.objectContaining({
				ghlOpportunityId: 'opportunity-1',
				ghlContactId: 'contact-1',
				estimatedValue: 0,
				createdAt: new Date(row.createdAt),
				idLeadFunnelColumn: 1,
			}),
		})
		expect(db.lead.create).toHaveBeenNthCalledWith(2, {
			data: expect.objectContaining({
				ghlOpportunityId: 'opportunity-2',
				ghlContactId: 'contact-1',
			}),
		})
		expect(db.leadLink.create).toHaveBeenCalledWith({
			data: expect.objectContaining({
				idLead: 8,
				idRelatedLead: 7,
				source: 'AUTO',
			}),
		})
		expect(db.audit).toHaveBeenCalledWith(
			expect.objectContaining({ email: 'admin@example.test' })
		)
		expect(db.leadStageHistory.create).toHaveBeenCalledTimes(2)
	})

	it('skips an ambiguous contact-level legacy record instead of overwriting it', async () => {
		db.lead.findMany.mockResolvedValueOnce([{ externalCrmId: row.contactId }])

		await expect(importGhlPage(batch([row]))).resolves.toMatchObject({
			created: 0,
			updated: 0,
			review: [{ opportunityId: row.id }],
		})
		expect(db.lead.create).not.toHaveBeenCalled()
		expect(db.lead.update).not.toHaveBeenCalled()
	})

	it('claims an explicitly reconciled legacy row without changing its stage or owner', async () => {
		vi.stubEnv('GHL_IMPORT_LEGACY_CONTACT_MAP', '{"contact-1":"opportunity-1"}')
		db.lead.findMany.mockResolvedValueOnce([
			{
				idLead: 7,
				externalCrmId: row.contactId,
				active: true,
			},
		])

		await expect(importGhlPage(batch([row]))).resolves.toMatchObject({
			created: 0,
			updated: 1,
		})
		expect(db.lead.update).toHaveBeenCalledWith({
			where: { idLead: 7 },
			data: expect.objectContaining({
				ghlOpportunityId: row.id,
				ghlLocationId: row.locationId,
			}),
		})
		expect(db.lead.update.mock.calls[0][0].data).not.toHaveProperty(
			'idLeadFunnelColumn'
		)
		expect(db.lead.update.mock.calls[0][0].data).not.toHaveProperty('idUser')
		expect(db.leadStageHistory.create).not.toHaveBeenCalled()
	})

	it('does not write when the same GHL version is replayed', async () => {
		db.lead.findUnique.mockResolvedValue({
			idLead: 7,
			active: true,
			ghlSourceUpdatedAt: new Date(row.updatedAt),
		})

		await expect(importGhlPage(batch([row]))).resolves.toMatchObject({
			unchanged: 1,
		})
		expect(db.lead.update).not.toHaveBeenCalled()
		expect(db.leadStageHistory.create).not.toHaveBeenCalled()
	})

	it('leaves the lead for review when a person edited it after the import', async () => {
		db.lead.findUnique.mockResolvedValue({
			idLead: 7,
			active: true,
			idLeadFunnelColumn: 1,
			ghlSourceUpdatedAt: new Date(row.createdAt),
			ghlImportedAt: new Date('2026-11-19T16:00:00Z'),
			updatedAt: new Date('2026-11-20T01:00:00Z'),
		})
		db.leadStageHistory.findFirst.mockResolvedValue({
			idLeadStageHistory: 3,
		})

		await expect(importGhlPage(batch([row]))).resolves.toMatchObject({
			updated: 0,
			review: [{ opportunityId: row.id }],
		})
		expect(db.lead.update).not.toHaveBeenCalled()
	})

	it('reimports when only a system write moved updatedAt', async () => {
		db.lead.findUnique.mockResolvedValue({
			idLead: 7,
			active: true,
			idLeadFunnelColumn: 1,
			ghlSourceUpdatedAt: new Date(row.createdAt),
			ghlImportedAt: new Date('2026-11-19T16:00:00Z'),
			updatedAt: new Date('2026-11-20T01:00:00Z'),
		})

		await expect(importGhlPage(batch([row]))).resolves.toMatchObject({
			updated: 1,
			review: [],
		})
	})

	it('moves a reimport off an inactive funnel column', async () => {
		db.lead.findUnique.mockResolvedValue({
			idLead: 7,
			active: true,
			idLeadFunnelColumn: 99,
			ghlSourceUpdatedAt: new Date('2026-01-01T00:00:00Z'),
		})

		await expect(
			importGhlPage(batch([{ ...row, pipelineStageId: 'missing-stage' }]))
		).resolves.toMatchObject({ updated: 1, unmappedStages: 1 })
		expect(db.lead.update).toHaveBeenCalledWith(
			expect.objectContaining({
				data: expect.objectContaining({ idLeadFunnelColumn: 2 }),
			})
		)
	})

	it('links a landing lead that shares the email and keeps that advisor', async () => {
		db.lead.findMany.mockImplementation(
			async (args: {
				where?: { externalCrmId?: unknown; OR?: unknown; idLead?: unknown }
			}) => {
				if (args.where?.externalCrmId) return []
				if (args.where?.OR) return [{ idLead: 15 }]
				if (args.where?.idLead) return [{ idLead: 15, idUser: 9 }]
				return []
			}
		)

		await expect(
			importGhlPage(
				batch([{ ...row, contact: { email: 'x@y.com', firstName: 'Ana' } }])
			)
		).resolves.toMatchObject({ created: 1, review: [] })
		expect(db.lead.create).toHaveBeenCalledWith({
			data: expect.objectContaining({ idUser: 9, email: 'x@y.com' }),
		})
		expect(db.leadLink.create).toHaveBeenCalledWith({
			data: expect.objectContaining({
				idLead: 7,
				idRelatedLead: 15,
				source: 'AUTO',
			}),
		})
	})

	it('sends two unlinked people with the same email to review', async () => {
		db.lead.findMany.mockImplementation(
			async (args: { where?: { externalCrmId?: unknown; OR?: unknown } }) => {
				if (args.where?.OR) return [{ idLead: 15 }, { idLead: 16 }]
				return []
			}
		)

		await expect(
			importGhlPage(batch([{ ...row, contact: { email: 'x@y.com' } }]))
		).resolves.toMatchObject({
			created: 0,
			review: [{ opportunityId: row.id }],
		})
		expect(db.lead.create).not.toHaveBeenCalled()
	})

	it('assigns the GHL advisor when the linked landing has none', async () => {
		vi.stubEnv('GHL_IMPORT_OWNER_MAP', '{"user-1":"advisor@example.test"}')
		db.user.findFirst.mockResolvedValue({
			idUser: 4,
			name: 'Ana',
			lastName: 'Paz',
		})
		db.lead.findMany.mockImplementation(
			async (args: {
				where?: { externalCrmId?: unknown; OR?: unknown; idLead?: unknown }
			}) => {
				if (args.where?.externalCrmId) return []
				if (args.where?.idLead && args.where?.OR)
					return [{ idLead: 15, idUser: null, user: null }]
				if (args.where?.OR) return [{ idLead: 15 }]
				if (args.where?.idLead) return [{ idLead: 15, idUser: null }]
				return []
			}
		)

		await expect(
			importGhlPage(
				batch([
					{
						...row,
						assignedTo: 'user-1',
						contact: { email: 'x@y.com', firstName: 'Ana' },
					},
				])
			)
		).resolves.toMatchObject({ created: 1, review: [] })
		expect(db.lead.create).toHaveBeenCalledWith({
			data: expect.objectContaining({ idUser: 4 }),
		})
		expect(db.lead.updateMany).toHaveBeenCalledWith(
			expect.objectContaining({
				data: expect.objectContaining({ idUser: 4 }),
			})
		)
	})
})
