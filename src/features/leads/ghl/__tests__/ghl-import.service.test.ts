import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { importGhlPage } from '../ghl-import.service'

const db = vi.hoisted(() => ({
	lead: {
		findUnique: vi.fn(),
		findMany: vi.fn(),
		findFirst: vi.fn(),
		create: vi.fn(),
		update: vi.fn(),
	},
	leadLink: { findMany: vi.fn(), create: vi.fn() },
	leadStageHistory: { create: vi.fn() },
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
const request = { preview: false, actorEmail: 'admin@example.test' }
const client = vi.fn()

function setPage(opportunities: object[]) {
	client.mockResolvedValueOnce(
		new Response(JSON.stringify({ opportunities, total: opportunities.length }))
	)
}

describe('importGhlPage', () => {
	beforeEach(() => {
		vi.resetAllMocks()
		vi.stubGlobal('fetch', client)
		vi.stubEnv('GHL_IMPORT_TOKEN', 'test-token')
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
		db.lead.create.mockResolvedValue({ idLead: 7 })
	})

	afterEach(() => {
		vi.unstubAllEnvs()
		vi.unstubAllGlobals()
	})

	it('previews a page without any database mutations or external writes', async () => {
		setPage([row])

		await expect(
			importGhlPage({ ...request, preview: true })
		).resolves.toMatchObject({
			created: 1,
			updated: 0,
			total: 1,
		})
		expect(db.lead.create).not.toHaveBeenCalled()
		expect(db.lead.update).not.toHaveBeenCalled()
		expect(db.leadStageHistory.create).not.toHaveBeenCalled()
		expect(db.audit).not.toHaveBeenCalled()
		const [url, init] = client.mock.calls[0]
		expect(url).toBe(
			'https://services.leadconnectorhq.com/opportunities/search'
		)
		expect(init).toMatchObject({
			method: 'POST',
			redirect: 'error',
			headers: { Version: 'v3' },
		})
		expect(JSON.parse(init.body)).toMatchObject({
			locationId: 'location-1',
			limit: 50,
			filters: [{ field: 'status', operator: 'eq', value: 'open' }],
		})
	})

	it.each([true, false])(
		'ignores closed GHL opportunities before resolving lead identity (preview %s)',
		async (preview) => {
			setPage(
				['won', 'lost', 'abandoned'].map((status) => ({
					...row,
					id: status,
					status,
				}))
			)

			await expect(
				importGhlPage({ ...request, preview })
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

	it('follows the typed cursor and ignores upstream next-page URLs', async () => {
		const opportunities = Array.from({ length: 50 }, (_, index) => ({
			...row,
			id: `opportunity-${index}`,
			sort: [index, `opportunity-${index}`],
		}))
		client.mockResolvedValueOnce(
			new Response(
				JSON.stringify({
					opportunities,
					meta: { total: 51, nextPageUrl: 'https://example.test/untrusted' },
				})
			)
		)
		setPage([{ ...row, id: 'opportunity-50' }])

		const first = await importGhlPage({ ...request, preview: true })
		expect(first.nextCursor).toEqual([49, 'opportunity-49'])
		const final = await importGhlPage({
			...request,
			preview: true,
			cursor: first.nextCursor ?? undefined,
		})
		expect(final.nextCursor).toBeNull()
		const [url, init] = client.mock.calls[1]
		expect(url).toBe(
			'https://services.leadconnectorhq.com/opportunities/search'
		)
		expect(JSON.parse(init.body)).toMatchObject({
			searchAfter: [49, 'opportunity-49'],
		})
	})

	it('creates distinct opportunities for one identified person and links their records', async () => {
		setPage([row, { ...row, id: 'opportunity-2' }])
		db.lead.findFirst
			.mockResolvedValueOnce(null)
			.mockResolvedValueOnce({ idLead: 7 })
		db.lead.create
			.mockResolvedValueOnce({ idLead: 7 })
			.mockResolvedValueOnce({ idLead: 8 })

		await expect(importGhlPage(request)).resolves.toMatchObject({ created: 2 })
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
		expect(db.leadStageHistory.create).toHaveBeenCalledTimes(2)
	})

	it('skips an ambiguous contact-level legacy record instead of overwriting it', async () => {
		setPage([row])
		db.lead.findMany.mockResolvedValueOnce([{ externalCrmId: row.contactId }])

		await expect(importGhlPage(request)).resolves.toMatchObject({
			created: 0,
			updated: 0,
			review: [{ opportunityId: row.id }],
		})
		expect(db.lead.create).not.toHaveBeenCalled()
		expect(db.lead.update).not.toHaveBeenCalled()
	})

	it('claims an explicitly reconciled legacy row without changing its stage or owner', async () => {
		setPage([row])
		vi.stubEnv('GHL_IMPORT_LEGACY_CONTACT_MAP', '{"contact-1":"opportunity-1"}')
		db.lead.findMany.mockResolvedValueOnce([
			{
				idLead: 7,
				externalCrmId: row.contactId,
				active: true,
			},
		])

		await expect(importGhlPage(request)).resolves.toMatchObject({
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
		setPage([row])
		db.lead.findUnique.mockResolvedValue({
			idLead: 7,
			active: true,
			ghlSourceUpdatedAt: new Date(row.updatedAt),
		})

		await expect(importGhlPage(request)).resolves.toMatchObject({
			unchanged: 1,
		})
		expect(db.lead.update).not.toHaveBeenCalled()
		expect(db.leadStageHistory.create).not.toHaveBeenCalled()
	})

	it('leaves the lead for review if there are local edits and a newer external version', async () => {
		setPage([row])
		db.lead.findUnique.mockResolvedValue({
			idLead: 7,
			active: true,
			ghlSourceUpdatedAt: new Date(row.createdAt),
			ghlImportedAt: new Date('2026-11-19T16:00:00Z'),
			updatedAt: new Date('2026-11-20T01:00:00Z'),
		})

		await expect(importGhlPage(request)).resolves.toMatchObject({
			updated: 0,
			review: [{ opportunityId: row.id }],
		})
		expect(db.lead.update).not.toHaveBeenCalled()
	})
})
