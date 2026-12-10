import { beforeEach, expect, it, vi } from 'vitest'
import { Prisma } from '@prisma/client'
import { actorLeadsMoneyStrategies, crmErrorResponse, requireCrmActor } from '@/lib/auth/require-crm-actor'
import { LeadReassignmentError, reassignLeadPortfolio } from '@/features/leads/services/bulk-lead-reassignment.service'
import { GET, POST } from '../route'

vi.mock('@/lib/auth/require-crm-actor', async (original) => ({
	...await original<typeof import('@/lib/auth/require-crm-actor')>(),
	requireCrmActor: vi.fn(),
	actorLeadsMoneyStrategies: vi.fn(),
}))
vi.mock('@/features/leads/services/bulk-lead-reassignment.service', async (original) => ({
	...await original<typeof import('@/features/leads/services/bulk-lead-reassignment.service')>(),
	reassignLeadPortfolio: vi.fn(),
}))

const url = 'http://localhost/api/crm/lead-reassignment'
const validBody = { sourceId: 2, targetId: 3, expectedTotal: 2 }
function transfer(overrides: Partial<typeof validBody & { selectedLeadIds: number[] }> = {}) {
	return POST(new Request(url, { method: 'POST', body: JSON.stringify({ ...validBody, ...overrides }) }))
}

beforeEach(() => {
	vi.resetAllMocks()
	vi.mocked(requireCrmActor).mockResolvedValue({
		ok: true,
		actor: {
			idUser: 1, email: 'lider@example.com', roleCode: null, visibleUserIds: [1, 2, 3],
			manageableUserIds: [1, 2, 3], canViewOthersCrm: false, canManage: true, idCategory: null,
		},
	})
	vi.mocked(actorLeadsMoneyStrategies).mockResolvedValue(true)
})

it.each([401, 403])('preserves the CRM guard rejection (%i)', async (status) => {
	vi.mocked(requireCrmActor).mockResolvedValue({ ok: false, response: crmErrorResponse('Denegado', status) })
	expect((await GET(new Request(url))).status).toBe(status)
	expect((await transfer()).status).toBe(status)
	expect(requireCrmActor).toHaveBeenCalledWith('crm_lead_table', { manage: true })
	expect(reassignLeadPortfolio).not.toHaveBeenCalled()
})

it('rejects callers who cannot reassign Money Strategies', async () => {
	vi.mocked(actorLeadsMoneyStrategies).mockResolvedValue(false)
	expect((await GET(new Request(url))).status).toBe(403)
	expect((await transfer()).status).toBe(403)
	expect(reassignLeadPortfolio).not.toHaveBeenCalled()
})

it.each([
	{ targetId: 2 },
	{ selectedLeadIds: [11, 11] },
	{ expectedTotal: 5001, selectedLeadIds: Array.from({ length: 5001 }, (_, index) => index + 1) },
])('rejects invalid transfers before calling the service', async (body) => {
	expect((await transfer(body)).status).toBe(400)
	expect(reassignLeadPortfolio).not.toHaveBeenCalled()
})

it.each([403, 409])('returns the domain error for rejected transfers (%i)', async (status) => {
	vi.mocked(reassignLeadPortfolio).mockRejectedValue(new LeadReassignmentError('Cartera inválida', status))
	expect((await transfer()).status).toBe(status)
})

it.each([['P2034', 409], ['P2028', 503]])('maps Prisma error %s to %i', async (code, status) => {
	vi.mocked(reassignLeadPortfolio).mockRejectedValue(
		new Prisma.PrismaClientKnownRequestError('Transaction error', { code, clientVersion: 'test' })
	)
	expect((await transfer()).status).toBe(status)
})
