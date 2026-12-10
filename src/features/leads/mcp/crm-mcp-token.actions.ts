'use server'

import { revalidatePath } from 'next/cache'
import { requireMcpTokenAdmin } from '@/lib/auth/require-mcp-token-admin'
import { AuditAction, logAuditEvent } from '@/features/auth/lib/audit-logger'
import {
	CrmMcpTokenRecipientError,
	issueCrmMcpToken,
	revokeCrmMcpToken,
} from './crm-mcp-token.service'
import {
	crmMcpTokenAdminPath,
	crmMcpTokenIdSchema,
	crmMcpTokenIssueSchema,
} from './crm-mcp-token.schemas'

interface TokenActionState<T> {
	readonly data: T | null
	readonly error?: string
}

interface IssuedToken {
	readonly id: string
	readonly token: string
	readonly expiresAt: string
}

export async function issueCrmMcpTokenAction(
	_previous: TokenActionState<IssuedToken>,
	form: FormData
): Promise<TokenActionState<IssuedToken>> {
	try {
		const admin = await requireMcpTokenAdmin()
		if (!admin.ok)
			return {
				data: null,
				error: 'Solo los administradores pueden crear tokens.',
			}
		const parsed = crmMcpTokenIssueSchema.safeParse({
			email: form.get('email'),
			scopes: form.getAll('scope'),
		})
		if (!parsed.success)
			return {
				data: null,
				error: 'Ingresa un correo válido y selecciona al menos un permiso.',
			}

		const { id, token, expiresAt } = await issueCrmMcpToken(parsed.data.email, [
			...new Set(parsed.data.scopes),
		])
		await logAuditEvent({
			action: AuditAction.CRM_MCP_TOKEN_ISSUED,
			userId: admin.idUser,
			email: admin.email,
			details: `Credencial MCP ${id} emitida para ${parsed.data.email}`,
		})
		revalidatePath(crmMcpTokenAdminPath)
		return { data: { id, token, expiresAt: expiresAt.toISOString() } }
	} catch (error) {
		return {
			data: null,
			error:
				error instanceof CrmMcpTokenRecipientError
					? error.message
					: 'No fue posible crear el token.',
		}
	}
}

export async function revokeCrmMcpTokenAction(
	_previous: TokenActionState<boolean>,
	form: FormData
): Promise<TokenActionState<boolean>> {
	try {
		const admin = await requireMcpTokenAdmin()
		if (!admin.ok)
			return {
				data: null,
				error: 'Solo los administradores pueden revocar tokens.',
			}
		const id = crmMcpTokenIdSchema.safeParse(form.get('id'))
		if (!id.success)
			return { data: null, error: 'Identificador de token inválido.' }

		const revoked = await revokeCrmMcpToken(id.data)
		if (revoked) {
			await logAuditEvent({
				action: AuditAction.CRM_MCP_TOKEN_REVOKED,
				userId: admin.idUser,
				email: admin.email,
				details: `Credencial MCP ${id.data} revocada`,
			})
		}
		revalidatePath(crmMcpTokenAdminPath)
		return revoked
			? { data: true }
			: { data: null, error: 'El token ya está revocado o no existe.' }
	} catch {
		return { data: null, error: 'No fue posible revocar el token.' }
	}
}
