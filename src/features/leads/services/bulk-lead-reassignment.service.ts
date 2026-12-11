import type { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { getAccessibleUserIds } from '@/features/auth/lib/hierarchy'
import { AuditAction, logAuditEvent } from '@/features/auth/lib/audit-logger'
import type { CrmActor } from '@/lib/auth/require-crm-actor'
import type { CrmRequestContext } from '@/features/leads/crm/crm-request-context'
import { propagatePersonGroupOwner } from './lead-person-group.service'

const REASSIGNMENT_PAGE_SIZE = 25

type ReassignmentActor = Pick<CrmActor, 'idUser' | 'manageableUserIds' | 'canReassignAnyStrategy'>

export async function getReassignmentScope(
	actor: ReassignmentActor,
	db: Pick<typeof prisma, '$queryRaw'> = prisma
): Promise<Prisma.UserWhereInput> {
	if (actor.canReassignAnyStrategy) return {}
	const teamIds = actor.manageableUserIds.length
		? actor.manageableUserIds
		: await getAccessibleUserIds(actor.idUser, db)
	return { idUser: { in: teamIds.filter((id) => id !== actor.idUser) } }
}

export class LeadReassignmentError extends Error {
	constructor(
		message: string,
		readonly status: number
	) {
		super(message)
	}
}

export async function listReassignmentLeads(
	scope: Prisma.UserWhereInput,
	sourceId: number,
	page: number
) {
	const where = { active: true, idUser: sourceId, user: { is: scope } }
	const [items, total] = await prisma.$transaction(
		[
			prisma.lead.findMany({
				where,
				select: { idLead: true, name: true, lastName: true, email: true },
				orderBy: { idLead: 'asc' },
				skip: (page - 1) * REASSIGNMENT_PAGE_SIZE,
				take: REASSIGNMENT_PAGE_SIZE,
			}),
			prisma.lead.count({ where }),
		],
		{ isolationLevel: 'RepeatableRead' }
	)
	return { items, total, pageSize: REASSIGNMENT_PAGE_SIZE }
}

export async function listReassignmentAdvisors(scope: Prisma.UserWhereInput) {
	const users = await prisma.user.findMany({
		where: { ...scope, OR: [{ active: true }, { leads: { some: { active: true } } }] },
		select: { idUser: true, name: true, lastName: true, active: true },
		orderBy: [{ name: 'asc' }, { lastName: 'asc' }],
	})
	return users.map((user) => ({
		idUser: user.idUser,
		active: user.active,
		name: [user.name, user.lastName].filter(Boolean).join(' ') || 'Sin nombre',
	}))
}

export async function reassignLeadPortfolio(
	actor: ReassignmentActor,
	sourceId: number,
	targetId: number,
	expectedTotal: number,
	ctx: CrmRequestContext,
	selectedLeadIds?: number[]
) {
	const count = await prisma.$transaction(
		async (tx) => {
			const scope = await getReassignmentScope(actor, tx)
			const users = await tx.user.count({
				where: {
					AND: [scope, { OR: [{ idUser: sourceId }, { idUser: targetId, active: true }] }],
				},
			})
			if (users !== 2) {
				throw new LeadReassignmentError(
					'El origen debe estar en tu equipo y el destino debe estar activo y dentro de tu equipo.',
					403
				)
			}

			const where = {
				idUser: sourceId,
				active: true,
				...(selectedLeadIds && { idLead: { in: selectedLeadIds } }),
			}
			const total = await tx.lead.count({ where })
			if (total !== (selectedLeadIds?.length ?? expectedTotal)) {
				throw new LeadReassignmentError(
					'La cartera cambió. Recarga la lista antes de reasignar.',
					409
				)
			}

			// Preserve linked groups when moving the whole portfolio or a subset.
			const outsideSelection: Prisma.LeadWhereInput = {
				active: true,
				OR: [
					{ idUser: null },
					{ idUser: { not: sourceId } },
					...(selectedLeadIds ? [{ idLead: { notIn: selectedLeadIds } }] : []),
				],
			}
			const linkedOutside = await tx.leadLink.findFirst({
				where: {
					active: true,
					OR: [
						{ lead: where, relatedLead: outsideSelection },
						{ relatedLead: where, lead: outsideSelection },
					],
				},
				select: {
					lead: { select: { idLead: true, idUser: true } },
					relatedLead: { select: { idLead: true } },
				},
			})
			if (linkedOutside) {
				const inScopeLead = linkedOutside.lead.idUser === sourceId &&
					(!selectedLeadIds || selectedLeadIds.includes(linkedOutside.lead.idLead))
					? linkedOutside.lead
					: linkedOutside.relatedLead
				throw new LeadReassignmentError(
					selectedLeadIds
						? `La selección tiene fichas vinculadas (grupo del lead #${inScopeLead.idLead}). Selecciona también las fichas relacionadas y revisa sus asignaciones.`
						: `La cartera contiene fichas vinculadas fuera de ella (grupo del lead #${inScopeLead.idLead}). Revisa sus asignaciones antes de transferir.`,
					409
				)
			}

			const changedAt = new Date()
			for (let moved = 0; moved < total; ) {
				const batch = await tx.lead.findMany({
					where,
					select: { idLead: true },
					orderBy: { idLead: 'asc' },
					take: 1000,
				})
				if (batch.length === 0) {
					throw new LeadReassignmentError(
						'La cartera cambió. Recarga la lista antes de reasignar.',
						409
					)
				}
				await propagatePersonGroupOwner(
					tx,
					batch.map(({ idLead }) => idLead),
					targetId,
					{
						source: 'MANUAL',
						idActor: ctx.userId,
						actorLabel: ctx.email,
					},
					changedAt
				)
				moved += batch.length
			}
			await logAuditEvent({
				...ctx,
				action: AuditAction.LEAD_OWNER_ASSIGNED,
				details: `${total} leads reasignados de Money Strategy ${sourceId} a ${targetId} (${selectedLeadIds ? 'selección manual' : 'cartera completa'})`,
			}, tx)
			return total
		},
		{ isolationLevel: 'Serializable', timeout: 30_000 }
	)

	return { count }
}
