import { AuditAction, logAuditEvent } from '@/features/auth/lib/audit-logger'
import { crmMcpScope } from './crm-mcp-token.schemas'
import { prisma } from '@/lib/prisma'
import { generateRawToken, hashToken } from '@/features/auth/lib/account-token'
import {
	canWithLevel,
	getScope,
} from '@/features/access-control/lib/authorization'
import { getRoleGrants } from '@/features/access-control/services/role-permission-check'
import { resolveLevelOrder } from '@/features/access-control/services/role-grants.service'

export { crmMcpScope } from './crm-mcp-token.schemas'

export class CrmMcpTokenRecipientError extends Error {}
const tokenPrefix = 'fcrm_'
export const CRM_MCP_MAX_CALLS = 60
const userSelect = {
	idUser: true,
	active: true,
	email: true,
	canViewOthersCrm: true,
	idLevel: true,
	role: { select: { code: true, active: true } },
} as const

async function effectiveCrmMcpScopes(
	role: string | undefined,
	canViewOthersCrm: boolean,
	idLevel: number | null,
	requested: readonly string[]
) {
	if (!role) return []
	const grants = await getRoleGrants(role)
	const hasLevelRequirement = [
		'leads.gestionar',
		'leads.ver',
		'leads.eliminar',
	].some((permission) => grants[permission]?.minLevelCode)
	const [level, levelOrder] =
		hasLevelRequirement && idLevel != null
			? await Promise.all([
					prisma.level.findUnique({
						where: { idLevel },
						select: { code: true },
					}),
					resolveLevelOrder(prisma),
				])
			: [null, []]
	const hasPermission = (permission: string) =>
		canWithLevel(grants, permission, level?.code, levelOrder)
	const canManage =
		getScope(grants, 'leads.gestionar') !== undefined &&
		hasPermission('leads.gestionar')
	const canRead = canManage || (canViewOthersCrm && hasPermission('leads.ver'))
	return crmMcpScope.options.filter((scope) => {
		if (!requested.includes(scope)) return false
		if (scope === 'read') return canRead
		if (scope === 'delete') return canManage && hasPermission('leads.eliminar')
		return canManage
	})
}

interface TokenOperator {
	readonly idUser: number
	readonly email: string
}

export async function issueCrmMcpToken(
	recipient: number | string,
	scopes: readonly string[],
	operator?: TokenOperator
) {
	const user = await prisma.user.findUnique({
		where:
			typeof recipient === 'number'
				? { idUser: recipient }
				: { email: recipient },
		select: userSelect,
	})
	if (
		!user?.active ||
		!user.role?.active ||
		scopes.length === 0 ||
		(
			await effectiveCrmMcpScopes(
				user.role.code,
				user.canViewOthersCrm,
				user.idLevel,
				scopes
			)
		).length !== scopes.length
	) {
		throw new CrmMcpTokenRecipientError(
			'No hay un usuario activo con ese correo y los permisos solicitados'
		)
	}
	const token = tokenPrefix + generateRawToken()
	const grant = await prisma.crmMcpToken.create({
		data: {
			idUser: user.idUser,
			issuedBy: operator?.idUser,
			scopes: [...scopes],
			tokenHash: hashToken(token),
			expiresAt: new Date(Date.now() + 15 * 60_000),
		},
		select: { id: true, expiresAt: true },
	})
	await logAuditEvent({
		action: AuditAction.CRM_MCP_TOKEN_ISSUED,
		userId: operator?.idUser,
		email: operator?.email,
		details: `Credencial MCP ${grant.id} emitida para el usuario ${user.idUser} desde ${operator ? 'panel' : 'CLI'}`,
	})
	return { ...grant, token }
}

export async function revokeCrmMcpToken(id: string, operator?: TokenOperator) {
	const result = await prisma.crmMcpToken.updateMany({
		where: { id, revokedAt: null },
		data: { revokedAt: new Date() },
	})
	if (result.count !== 1) return false
	await logAuditEvent({
		action: AuditAction.CRM_MCP_TOKEN_REVOKED,
		userId: operator?.idUser,
		email: operator?.email,
		details: `Credencial MCP ${id} revocada desde ${operator ? 'panel' : 'CLI'}`,
	})
	return true
}

export async function authenticateCrmMcp(authorization: string | null) {
	const match = /^Bearer (fcrm_[A-Za-z0-9_-]{43})$/i.exec(authorization ?? '')
	if (!match) return null
	const grant = await prisma.crmMcpToken.findUnique({
		where: {
			tokenHash: hashToken(match[1]),
			expiresAt: { gt: new Date() },
			revokedAt: null,
			calls: { lt: CRM_MCP_MAX_CALLS },
		},
		select: { id: true, scopes: true, user: { select: userSelect } },
	})
	if (!grant?.user.active || !grant.user.role?.active) return null
	const roleCode = grant.user.role.code
	const scopes = await effectiveCrmMcpScopes(
		roleCode,
		grant.user.canViewOthersCrm,
		grant.user.idLevel,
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
			calls: { lt: CRM_MCP_MAX_CALLS },
			user: { active: true, role: { code: roleCode, active: true } },
		},
		data: { calls: { increment: 1 } },
	})
	return result.count === 1
}

export async function listCrmMcpTokens(page: number) {
	const pageSize = 25
	const rows = await prisma.crmMcpToken.findMany({
		orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
		skip: (page - 1) * pageSize,
		take: pageSize + 1,
		select: {
			id: true,
			user: {
				select: { name: true, lastName: true, email: true, active: true },
			},
			scopes: true,
			createdAt: true,
			issuer: { select: { email: true } },
			expiresAt: true,
			revokedAt: true,
			calls: true,
		},
	})
	return { tokens: rows.slice(0, pageSize), hasNext: rows.length > pageSize }
}
