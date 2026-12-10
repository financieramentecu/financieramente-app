/** @vitest-environment node */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { POST } from '@/app/mcp/crm/route'
import { hashToken } from '@/features/auth/lib/account-token'
import { prisma } from '@/lib/prisma'

vi.mock('@/lib/prisma', () => ({
	prisma: {
		crmMcpToken: { findUnique: vi.fn(), updateMany: vi.fn() },
		lead: { findUnique: vi.fn(), updateMany: vi.fn() },
	},
}))
vi.mock('@/features/shared/lib/flagsmith-server', () => ({
	isFeatureEnabledServer: vi.fn().mockResolvedValue(true),
}))

vi.mock('@/features/access-control/services/role-permission-check', () => ({
	getRoleGrants: vi
		.fn()
		.mockResolvedValue({ 'leads.gestionar': { scope: 'TEAM' } }),
}))

const url = 'https://crm.example.test/mcp/crm'
const token = 'fcrm_' + 'x'.repeat(43)
const user = {
	idUser: 7,
	active: true,
	email: 'agent@example.test',
	role: { code: 'AGENTE' },
}
const grant = { id: 'test-grant', scopes: ['read', 'update', 'delete'], user }

function request(
	method: string,
	params: object = {},
	headers: Record<string, string> = {}
) {
	return new Request(url, {
		method: 'POST',
		headers: {
			host: new URL(url).host,
			accept: 'application/json, text/event-stream',
			'content-type': 'application/json',
			authorization: `Bearer ${token}`,
			...headers,
		},
		body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
	})
}

beforeEach(() => {
	vi.stubEnv('CRM_MCP_URL', url)
	vi.mocked(prisma.crmMcpToken.findUnique).mockResolvedValue(grant as never)
	vi.mocked(prisma.crmMcpToken.updateMany).mockResolvedValue({ count: 1 })
})

afterEach(() => {
	vi.clearAllMocks()
	vi.unstubAllEnvs()
})

describe('CRM MCP over Streamable HTTP', () => {
	it('is off by default and rejects foreign origins before database access', async () => {
		expect(
			(
				await POST(
					request('tools/list', {}, { origin: 'https://other.example.test' })
				)
			).status
		).toBe(403)
		vi.stubEnv('CRM_MCP_URL', '')
		expect((await POST(request('tools/list'))).status).toBe(404)
		expect(prisma.crmMcpToken.findUnique).not.toHaveBeenCalled()
	})

	it('requires a bearer credential and excludes expired or revoked hashes', async () => {
		expect(
			(await POST(request('tools/list', {}, { authorization: '' }))).status
		).toBe(401)
		expect(prisma.crmMcpToken.findUnique).not.toHaveBeenCalled()
		vi.mocked(prisma.crmMcpToken.findUnique).mockResolvedValueOnce(null)
		expect((await POST(request('tools/list'))).status).toBe(401)
		expect(prisma.crmMcpToken.findUnique).toHaveBeenCalledWith(
			expect.objectContaining({
				where: {
					tokenHash: hashToken(token),
					expiresAt: { gt: expect.any(Date) },
					revokedAt: null,
				},
			})
		)
	})

	it('negotiates MCP and only lists tools the role and token both allow', async () => {
		const initialize = await POST(
			request('initialize', {
				protocolVersion: '2025-11-25',
				capabilities: {},
				clientInfo: { name: 'test', version: '1' },
			})
		)
		expect(initialize.status).toBe(200)
		expect((await initialize.json()).result.serverInfo.name).toBe(
			'financieramente-crm'
		)
		const response = await POST(request('tools/list'))
		const body = await response.json()
		expect(
			body.result.tools.map((tool: { name: string }) => tool.name)
		).toEqual(['lead_get', 'lead_update'])
	})

	it('scopes the actual write to the owner and blocks a call after revocation', async () => {
		vi.mocked(prisma.lead.updateMany).mockResolvedValue({ count: 0 })
		const params = {
			name: 'lead_update',
			arguments: { idLead: 42, probability: 75 },
		}
		const response = await POST(request('tools/call', params))
		expect((await response.json()).result.isError).toBe(true)
		expect(prisma.lead.updateMany).toHaveBeenCalledWith({
			where: { idLead: 42, idUser: 7, active: true },
			data: { probability: 75 },
		})
		vi.mocked(prisma.lead.updateMany).mockClear()
		vi.mocked(prisma.crmMcpToken.updateMany).mockResolvedValueOnce({ count: 0 })
		expect(
			(await (await POST(request('tools/call', params))).json()).result.isError
		).toBe(true)
		expect(prisma.lead.updateMany).not.toHaveBeenCalled()
	})

	it('rejects caller-supplied ownership and never runs an ungranted tool', async () => {
		const invalid = await POST(
			request('tools/call', {
				name: 'lead_update',
				arguments: { idLead: 42, probability: 75, idUser: 8 },
			})
		)
		const invalidBody = await invalid.json()
		expect(invalidBody.error ?? invalidBody.result?.isError).toBeTruthy()
		const forbidden = await POST(
			request('tools/call', {
				name: 'lead_delete',
				arguments: { idLead: 42, confirm: true },
			})
		)
		const forbiddenBody = await forbidden.json()
		expect(forbiddenBody.error ?? forbiddenBody.result?.isError).toBeTruthy()
		expect(prisma.lead.updateMany).not.toHaveBeenCalled()
	})
})
