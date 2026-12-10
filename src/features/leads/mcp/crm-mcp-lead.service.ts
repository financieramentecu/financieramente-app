import { prisma } from '@/lib/prisma'
import { AuditAction } from '@/features/auth/lib/audit-logger'
import { auditCrmEvent } from '../crm/audit-crm-event'
import type { CrmRequestContext } from '../crm/crm-request-context'
import type { LeadCrmFieldsPatch } from '../custom-fields/lead-crm-fields.service'

export async function readMcpLead(idLead: number, idUser: number) {
	const lead = await prisma.lead.findUnique({
		where: { idLead, idUser, active: true },
		select: {
			idLead: true,
			name: true,
			lastName: true,
			outcomeStatus: true,
			estimatedValue: true,
			probability: true,
		},
	})
	return (
		lead && { ...lead, estimatedValue: lead.estimatedValue?.toString() ?? null }
	)
}

export async function updateMcpLead(
	idLead: number,
	patch: Pick<LeadCrmFieldsPatch, 'estimatedValue' | 'probability'>,
	ctx: CrmRequestContext
) {
	const result = await prisma.lead.updateMany({
		where: { idLead, idUser: ctx.userId, active: true },
		data: patch,
	})
	if (result.count !== 1) return null
	await auditCrmEvent(
		ctx,
		AuditAction.LEAD_CRM_FIELDS_UPDATED,
		`Lead ${idLead}: campos CRM actualizados desde MCP`
	)
	return { idLead }
}
