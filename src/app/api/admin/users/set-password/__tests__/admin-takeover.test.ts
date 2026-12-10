import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@/lib/auth/nextauth', () => ({ auth: vi.fn() }))
vi.mock('@/lib/auth/require-role', () => ({ requireRolePermission: vi.fn() }))
// A delegated manager holding every user permission.
vi.mock('@/features/access-control/services/role-permission-check', () => ({
	roleCan: vi.fn(async () => true),
}))
vi.mock('@/lib/prisma', () => ({
	prisma: {
		user: { findUnique: vi.fn(), update: vi.fn() },
		role: { findUnique: vi.fn() },
	},
}))
vi.mock('@/features/auth/lib/audit-logger', () => ({
	logAuditEvent: vi.fn(),
	AuditAction: {},
	getClientIp: vi.fn(),
	getUserAgent: vi.fn(),
}))
vi.mock('@/features/email/lib/email-service', () => ({ sendTemplatedEmail: vi.fn() }))

import { POST as setPassword } from '../route'
import { POST as deactivate } from '../../[id]/deactivate/route'
import { POST as activate } from '../../[id]/activate/route'
import { auth } from '@/lib/auth/nextauth'
import { requireRolePermission } from '@/lib/auth/require-role'
import { prisma } from '@/lib/prisma'

const params = { params: Promise.resolve({ id: '9' }) }

function request(body: unknown) {
	return new Request('http://localhost/api/admin/users', {
		method: 'POST',
		body: JSON.stringify(body),
	})
}

function target(role: string, active: boolean) {
	vi.mocked(prisma.user.findUnique).mockResolvedValue({
		idUser: 9,
		idRole: 2,
		active,
		role: { code: role },
		level: null,
	} as never)
}

beforeEach(() => {
	vi.clearAllMocks()
	const session = { user: { id: '1', role: 'USER_MANAGER' } }
	vi.mocked(auth).mockResolvedValue(session as never)
	vi.mocked(requireRolePermission).mockResolvedValue({ ok: true, session } as never)
})

describe('delegated user permissions never reach ADMIN accounts', () => {
	it('refuses to set an ADMIN password', async () => {
		target('ADMIN', true)
		const response = await setPassword(
			request({ userId: 9, password: 'Abcdef12!', ssoOnly: false })
		)
		expect(response.status).toBe(403)
		expect(prisma.user.update).not.toHaveBeenCalled()
	})

	it('refuses to deactivate an ADMIN', async () => {
		target('ADMIN', true)
		const response = await deactivate(request({}), params)
		expect(response.status).toBe(403)
		expect(prisma.user.update).not.toHaveBeenCalled()
	})

	it('refuses to assign ADMIN while activating a user', async () => {
		target('AGENTE', false)
		vi.mocked(prisma.role.findUnique).mockResolvedValue({
			idRole: 1,
			code: 'ADMIN',
			isSystem: true,
		} as never)
		const response = await activate(request({ roleId: 1 }), params)
		expect(response.status).toBe(403)
		expect(prisma.user.update).not.toHaveBeenCalled()
	})
})
