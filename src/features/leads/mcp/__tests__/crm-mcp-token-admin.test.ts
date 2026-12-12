/** @vitest-environment node */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Session } from 'next-auth'
import { revalidatePath } from 'next/cache'
import { auth } from '@/lib/auth/nextauth'
import { requireMcpTokenAdmin } from '@/lib/auth/require-mcp-token-admin'
import { getSessionUserState } from '@/features/auth/services/session-user.service'
import { logAuditEvent } from '@/features/auth/lib/audit-logger'
import { prisma } from '@/lib/prisma'
import { buildMenuByRole } from '@/lib/navigation/menu-builder'
import {
	issueCrmMcpTokenAction,
	revokeCrmMcpTokenAction,
} from '../crm-mcp-token.actions'
import {
	issueCrmMcpToken,
	listCrmMcpTokens,
	revokeCrmMcpToken,
} from '../crm-mcp-token.service'

vi.mock('server-only', () => ({}))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/auth/nextauth', () => ({ auth: vi.fn() }))
vi.mock('@/features/auth/services/session-user.service', () => ({
	getSessionUserState: vi.fn(),
}))
vi.mock('@/features/auth/lib/audit-logger', () => ({
	AuditAction: {
		CRM_MCP_TOKEN_ISSUED: 'CRM_MCP_TOKEN_ISSUED',
		CRM_MCP_TOKEN_REVOKED: 'CRM_MCP_TOKEN_REVOKED',
	},
	logAuditEvent: vi.fn(),
}))
vi.mock('@/features/access-control/services/role-permission-check', () => ({
	roleCan: vi.fn(
		async (role, permission) =>
			role === 'ADMIN' && permission === 'configuracion.tokens_mcp'
	),
	getRoleGrants: vi
		.fn()
		.mockResolvedValue({ 'leads.gestionar': { scope: 'OWN' } }),
}))
vi.mock('@/lib/prisma', () => ({
	prisma: {
		user: { findUnique: vi.fn() },
		crmMcpToken: { create: vi.fn(), updateMany: vi.fn(), findMany: vi.fn() },
	},
}))

const id = '550e8400-e29b-41d4-a716-446655440000'
const expiresAt = new Date('2026-12-10T12:00:00Z')
const admin = { id: '1', email: 'admin@example.test', role: 'ADMIN' }
const authMock = auth as unknown as ReturnType<
	typeof vi.fn<() => Promise<Session | null>>
>

function form(fields: Record<string, string>) {
	const body = new FormData()
	for (const [key, value] of Object.entries(fields)) body.set(key, value)
	return body
}

beforeEach(() => {
	vi.clearAllMocks()
	authMock.mockResolvedValue({ user: admin } as Session)
	vi.mocked(getSessionUserState).mockResolvedValue({
		active: true,
		roleCode: 'ADMIN',
		canViewOthersCrm: false,
	})
	vi.mocked(prisma.user.findUnique).mockResolvedValue({
		idUser: 7,
		active: true,
		role: { code: 'AGENTE', active: true },
	} as never)
	vi.mocked(prisma.crmMcpToken.create).mockResolvedValue({
		id,
		expiresAt,
	} as never)
	vi.mocked(prisma.crmMcpToken.updateMany).mockResolvedValue({ count: 1 })
})

describe('MCP token administration', () => {
	it('blocks anonymous access and blocks mutations from an impersonated or demoted session', async () => {
		authMock.mockResolvedValueOnce(null)
		expect(await requireMcpTokenAdmin()).toEqual({ ok: false, status: 401 })
		authMock.mockResolvedValueOnce({
			user: { ...admin, originalUserId: 2 },
		} as Session)
		expect(
			(
				await issueCrmMcpTokenAction(
					{ data: null },
					form({ email: 'agent@example.test', scope: 'read' })
				)
			).error
		).toBeTruthy()
		vi.mocked(getSessionUserState).mockResolvedValueOnce({
			active: true,
			roleCode: 'AGENTE',
			canViewOthersCrm: false,
		})
		expect(
			(await revokeCrmMcpTokenAction({ data: null }, form({ id }))).error
		).toBeTruthy()
		expect(prisma.crmMcpToken.create).not.toHaveBeenCalled()
		expect(prisma.crmMcpToken.updateMany).not.toHaveBeenCalled()
	})

	it('issues only a permitted scope and only returns the raw token on creation', async () => {
		const rejected = await issueCrmMcpTokenAction(
			{ data: null },
			form({ email: 'agent@example.test', scope: 'delete' })
		)
		expect(rejected.data).toBeNull()
		expect(prisma.crmMcpToken.create).not.toHaveBeenCalled()

		const issued = await issueCrmMcpTokenAction(
			{ data: null },
			form({ email: 'agent@example.test', scope: 'read' })
		)
		expect(issued.data).toEqual({
			id,
			expiresAt: expiresAt.toISOString(),
			token: expect.stringMatching(/^fcrm_/),
		})
		expect(logAuditEvent).toHaveBeenCalledOnce()
		expect(JSON.stringify(vi.mocked(logAuditEvent).mock.calls)).not.toContain(
			issued.data!.token
		)

		vi.mocked(prisma.crmMcpToken.findMany).mockResolvedValue([])
		expect(await listCrmMcpTokens(1)).toEqual({ tokens: [], hasNext: false })
		const select = vi.mocked(prisma.crmMcpToken.findMany).mock.calls[0][0]
			?.select
		expect(select).toBeDefined()
		expect(select).not.toHaveProperty('tokenHash')
	})

	it('revokes once, revalidates the list and records one audit event', async () => {
		vi.mocked(prisma.crmMcpToken.updateMany)
			.mockResolvedValueOnce({ count: 1 })
			.mockResolvedValueOnce({ count: 0 })
		expect(await revokeCrmMcpTokenAction({ data: null }, form({ id }))).toEqual(
			{ data: true }
		)
		expect(
			(await revokeCrmMcpTokenAction({ data: null }, form({ id }))).error
		).toBeTruthy()
		expect(prisma.crmMcpToken.updateMany).toHaveBeenCalledWith({
			where: { id, revokedAt: null },
			data: { revokedAt: expect.any(Date) },
		})
		expect(logAuditEvent).toHaveBeenCalledOnce()
		expect(revalidatePath).toHaveBeenCalledWith('/dashboard/admin/mcp-tokens')
	})

	it('audits CLI issuance and revocation without an authenticated panel actor', async () => {
		const issued = await issueCrmMcpToken(7, ['read'])
		expect(await revokeCrmMcpToken(issued.id)).toBe(true)
		expect(logAuditEvent).toHaveBeenCalledWith(
			expect.objectContaining({
				action: 'CRM_MCP_TOKEN_ISSUED',
				details: expect.stringContaining('desde CLI'),
			})
		)
		expect(logAuditEvent).toHaveBeenCalledWith(
			expect.objectContaining({
				action: 'CRM_MCP_TOKEN_REVOKED',
				details: expect.stringContaining('desde CLI'),
			})
		)
		expect(JSON.stringify(vi.mocked(logAuditEvent).mock.calls)).not.toContain(
			issued.token
		)
	})

	it('shows the navigation entry only for a direct administrator', () => {
		const show = (role: string, isImpersonating: boolean) =>
			buildMenuByRole(
				role,
				role === 'ADMIN' ? { 'configuracion.tokens_mcp': {} } : {},
				{ isImpersonating }
			).some((item) =>
				item.subItems?.some(
					(subItem) => subItem.url === '/dashboard/admin/mcp-tokens'
				)
			)
		expect(show('ADMIN', false)).toBe(true)
		expect(show('ADMIN', true)).toBe(false)
		expect(show('ASISTENTE_GERENCIA_OPERATIVA', false)).toBe(false)
	})
})
