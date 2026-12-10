import { z } from 'zod'

export const crmMcpScopeLabels = {
	read: 'Consultar',
	create: 'Crear',
	update: 'Actualizar',
	delete: 'Eliminar',
} as const

export const crmMcpScope = z.enum(['read', 'create', 'update', 'delete'])

export const crmMcpTokenIssueSchema = z.object({
	email: z.string().trim().max(150).pipe(z.email()),
	scopes: z.array(crmMcpScope).min(1).max(4),
})

export const crmMcpTokenIdSchema = z.uuid()
export const crmMcpTokenAdminPath = '/dashboard/admin/mcp-tokens'
