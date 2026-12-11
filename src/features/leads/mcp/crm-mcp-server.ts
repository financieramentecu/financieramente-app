import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js'
import { z } from 'zod'
import { getClientIp } from '@/features/auth/lib/audit-logger'
import type { CrmRequestContext } from '../crm/crm-request-context'
import { createLeadSchema } from '../lib/create-lead.schema'
import { createLead } from '../services/create-lead.service'
import { deleteLead } from '../services/lead-admin.service'
import { leadCrmFieldsPatchSchema } from '../custom-fields/custom-field.schema'
import { readMcpLead, updateMcpLead } from './crm-mcp-lead.service'
import { authenticateCrmMcp, consumeCrmMcpCall } from './crm-mcp-token.service'

const idLead = z.number().int().min(1).max(2147483647)
const createInput = z
	.strictObject({
		name: createLeadSchema.shape.name,
		lastName: createLeadSchema.shape.lastName,
		email: createLeadSchema.shape.email,
		phone: createLeadSchema.shape.phone,
	})
	.refine(
		(input) => Boolean(input.email || input.phone),
		'Ingresa correo o teléfono'
	)
const updateInput = z
	.strictObject({
		idLead,
		estimatedValue: leadCrmFieldsPatchSchema.shape.estimatedValue,
		probability: leadCrmFieldsPatchSchema.shape.probability,
	})
	.refine(
		(input) =>
			input.estimatedValue !== undefined || input.probability !== undefined,
		'Nada que actualizar'
	)

function result(value: object): CallToolResult {
	return { content: [{ type: 'text', text: JSON.stringify(value) }] }
}

function failure(message: string): CallToolResult {
	return { isError: true, content: [{ type: 'text', text: message }] }
}

export function createCrmMcpServer(
	grant: NonNullable<Awaited<ReturnType<typeof authenticateCrmMcp>>>,
	request: Request,
	canEditFields: boolean
) {
	const server = new McpServer({
		name: 'financieramente-crm',
		version: '1.0.0',
	})
	const ctx: CrmRequestContext = {
		userId: grant.user.idUser,
		email: grant.user.email,
		ipAddress: getClientIp(request.headers),
		userAgent: `crm-mcp/${grant.id}`,
	}

	async function call(
		action: () => Promise<CallToolResult>
	): Promise<CallToolResult> {
		try {
			if (!(await consumeCrmMcpCall(grant.id, grant.roleCode)))
				return failure('Token expirado, revocado o sin saldo de llamadas')
			return await action()
		} catch {
			console.error('[crm-mcp] Error interno durante tool')
			return failure('No fue posible completar la operación')
		}
	}

	if (grant.scopes.includes('read')) {
		server.registerTool(
			'lead_get',
			{
				description:
					'Consultar un lead activo asignado al usuario del token. Devuelve datos básicos y comerciales.',
				inputSchema: z.strictObject({ idLead }),
				annotations: { readOnlyHint: true, openWorldHint: false },
			},
			(input) =>
				call(async () => {
					const lead = await readMcpLead(input.idLead, ctx.userId)
					return lead ? result(lead) : failure('Lead no encontrado')
				})
		)
	}
	if (grant.scopes.includes('create')) {
		server.registerTool(
			'lead_create',
			{
				description:
					'Crear un lead asignado al usuario del token. Puede vincular registros propios de la misma persona.',
				inputSchema: createInput,
				annotations: {
					destructiveHint: false,
					idempotentHint: false,
					openWorldHint: false,
				},
			},
			(input) =>
				call(async () => {
					const created = await createLead(input, ctx.userId, ctx, [ctx.userId])
					return created.ok
						? result(created.lead)
						: failure('No fue posible crear el lead')
				})
		)
	}
	if (canEditFields && grant.scopes.includes('update')) {
		server.registerTool(
			'lead_update',
			{
				description:
					'Actualizar el valor estimado o la probabilidad de un lead activo propio. Usa null para limpiar un campo.',
				inputSchema: updateInput,
				annotations: { openWorldHint: false },
			},
			({ idLead: id, ...patch }) =>
				call(async () => {
					const updated = await updateMcpLead(id, patch, ctx)
					return updated ? result(updated) : failure('Lead no encontrado')
				})
		)
	}
	if (grant.scopes.includes('delete')) {
		server.registerTool(
			'lead_delete',
			{
				description:
					'Desactivar un lead propio abierto y sin negocio asociado. El cliente debe pedir aprobación humana antes de enviar confirm: true.',
				inputSchema: z.strictObject({ idLead, confirm: z.literal(true) }),
				annotations: { destructiveHint: true, openWorldHint: false },
			},
			(input) =>
				call(async () => {
					const deleted = await deleteLead(input.idLead, ctx, ctx.userId)
					return deleted.data
						? result(deleted.data)
						: failure('Lead no encontrado o no elegible para eliminación')
				})
		)
	}
	return server
}
