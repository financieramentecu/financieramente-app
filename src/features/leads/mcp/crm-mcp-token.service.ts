import { z } from 'zod'
import { prisma } from '@/lib/prisma'
import { generateRawToken, hashToken } from '@/features/auth/lib/account-token'
import { can, getScope } from '@/features/access-control/lib/authorization'
import { getRoleGrants } from '@/features/access-control/services/role-permission-check'

export const crmMcpScope = z.enum(['read', 'create', 'update', 'delete'])
const tokenPrefix = 'fcrm_'
const maxCalls = 60
const userSelect = {
	idUser: true,
	active: true,
	email: true,
	canViewOthersCrm: true,
	role: { select: { code: true } },
} as const

async function effectiveCrmMcpScopes(
	role: string | undefined,
	canViewOthersCrm: boolean,
	requested: readonly string[]
) {
	if (!role) return []
	const grants = await getRoleGrants(role)
	const canManage = getScope(grants, 'leads.gestionar') !== undefined
	const canRead = canManage || (canViewOthersCrm && can(grants, 'leads.ver'))
	return crmMcpScope.options.filter((scope) => {
		if (!requested.includes(scope)) return false
		if (scope === 'read') return canRead
		if (scope === 'delete') return canManage && can(grants, 'leads.eliminar')
		return canManage
	})
}

export async function issueCrmMcpToken(
	idUser: number,
	scopes: readonly string[]
) {
	const user = await prisma.user.findUnique({
		where: { idUser },
		select: userSelect,
	})
	if (
		!user?.active ||
		scopes.length === 0 ||
		(
			await effectiveCrmMcpScopes(
				user.role?.code,
				user.canViewOthersCrm,
				scopes
			)
		).length !== scopes.length
	) {
		throw new Error(
			'El usuario no está activo o no tiene los permisos solicitados'
		)
	}
	const token = tokenPrefix + generateRawToken()
	const grant = await prisma.crmMcpToken.create({
		data: {
			idUser,
			scopes: [...scopes],
			tokenHash: hashToken(token),
			expiresAt: new Date(Date.now() + 15 * 60_000),
		},
		select: { id: true, expiresAt: true },
	})
	return { ...grant, token }
}

export async function revokeCrmMcpToken(id: string) {
	const result = await prisma.crmMcpToken.updateMany({
		where: { id, revokedAt: null },
		data: { revokedAt: new Date() },
	})
	return result.count === 1
}

export async function authenticateCrmMcp(authorization: string | null) {
	const match = /^Bearer (fcrm_[A-Za-z0-9_-]{43})$/i.exec(authorization ?? '')
	if (!match) return null
	const grant = await prisma.crmMcpToken.findUnique({
		where: {
			tokenHash: hashToken(match[1]),
			expiresAt: { gt: new Date() },
			revokedAt: null,
		},
		select: { id: true, scopes: true, user: { select: userSelect } },
	})
	if (!grant?.user.active) return null
	const roleCode = grant.user.role?.code
	const scopes = await effectiveCrmMcpScopes(
		roleCode,
		grant.user.canViewOthersCrm,
		grant.scopes
	)
	return roleCode && scopes.length
		? { id: grant.id, user: grant.user, roleCode, scopes }
		: null
}

export async function consumeCrmMcpCall(id: string, roleCode: string) {
	const result = await prisma.crmMcpToken.updateMany({
		where: {
			id,
			revokedAt: null,
			expiresAt: { gt: new Date() },
			calls: { lt: maxCalls },
			user: { active: true, role: { code: roleCode } },
		},
		data: { calls: { increment: 1 } },
	})
	return result.count === 1
}
