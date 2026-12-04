import 'server-only'

import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { AuditAction, logAuditEvent } from '@/features/auth/lib/audit-logger'
import { normalizeFunnelStatusKey } from '@/features/leads/lib/normalize-funnel-status-key'
import { resolveOutcomeStatus } from '@/features/leads/lib/lead-outcome-status'
import { resolveOwner } from '@/features/leads/services/lead-sync.service'
import {
	collectPersonGroupIds,
	findPersonContactIds,
	LeadPersonGroupError,
	propagatePersonGroupOwner,
	resolvePersonGroupOwner,
} from '@/features/leads/services/lead-person-group.service'
import {
	getGhlImportConfig,
	ghlOpportunitySchema,
	type GhlOpportunity,
	type GhlImportIngest,
} from './ghl-source'
import type { GhlImportPageResult } from './ghl-import.types'

type ImportConfig = ReturnType<typeof getGhlImportConfig>
type Stage = { idLeadFunnelColumn: number; externalStatusKey: string }
export class GhlImportConflictError extends Error {
	constructor() {
		super(
			'La página coincidió con otra modificación del CRM. Vuelve a intentar.'
		)
	}
}

export async function importGhlPage(
	input: GhlImportIngest
): Promise<GhlImportPageResult> {
	const config = getGhlImportConfig()
	const activeStages = await prisma.leadFunnelColumn.findMany({
		where: { active: true },
		select: { idLeadFunnelColumn: true, externalStatusKey: true },
	})
	const stages = new Map(
		activeStages.map((stage) => [stage.externalStatusKey, stage])
	)
	const result: GhlImportPageResult = {
		created: 0,
		updated: 0,
		unchanged: 0,
		review: [],
		unmappedStages: 0,
		unmappedOwners: 0,
		total: input.total,
		nextCursor: input.nextCursor,
	}

	try {
		await prisma.$transaction(
			async (tx) => {
				for (const raw of input.opportunities) {
					const parsed = ghlOpportunitySchema.safeParse(raw)
					if (!parsed.success || parsed.data.locationId !== config.locationId) {
						result.review.push({
							opportunityId:
								typeof raw.id === 'string'
									? raw.id.slice(0, 150)
									: 'Desconocida',
							reason: 'Registro de GHL inválido o de otra subcuenta',
						})
						continue
					}
					if (parsed.data.status !== 'open') continue
					try {
						const visit = await importOpportunity(
							tx,
							config,
							stages,
							parsed.data,
							input.preview
						)
						if ('review' in visit) {
							result.review.push({
								opportunityId: parsed.data.id,
								reason: visit.review,
							})
						} else {
							result[visit.outcome]++
							if (visit.unmappedStage) result.unmappedStages++
							if (visit.unmappedOwner) result.unmappedOwners++
						}
					} catch (error) {
						if (!(error instanceof LeadPersonGroupError)) throw error
						result.review.push({
							opportunityId: parsed.data.id,
							reason: 'El grupo existente tiene asesores incompatibles',
						})
					}
				}
			},
			{
				isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
				timeout: 20_000,
			}
		)
	} catch (error) {
		if (
			error instanceof Prisma.PrismaClientKnownRequestError &&
			['P2002', 'P2034'].includes(error.code)
		)
			throw new GhlImportConflictError()
		throw error
	}
	if (!input.preview && result.created + result.updated > 0) {
		await logAuditEvent({
			action: AuditAction.LEAD_GHL_IMPORT_COMPLETED,
			email: input.actorEmail,
			details: `Página GHL: ${result.created} creadas, ${result.updated} actualizadas, ${result.review.length} por revisar`,
		})
	}
	return result
}

async function importOpportunity(
	tx: Prisma.TransactionClient,
	config: ImportConfig,
	stages: ReadonlyMap<string, Stage>,
	row: GhlOpportunity,
	preview: boolean
): Promise<
	| { review: string }
	| {
			outcome: 'created' | 'updated' | 'unchanged'
			unmappedStage?: boolean
			unmappedOwner?: boolean
	  }
> {
	const incomingContactId = row.contactId ?? row.contact?.id ?? null
	const key = { ghlOpportunityId: row.id, ghlLocationId: row.locationId }
	const current = await tx.lead.findUnique({
		where: { ghlOpportunityId_ghlLocationId: key },
	})
	const legacy = !current
		? await tx.lead.findMany({
				where: {
					externalCrmId: {
						in: [
							row.id,
							`ghl-opportunity-${row.id}`,
							...(incomingContactId
								? [incomingContactId, `ghl-contact-${incomingContactId}`]
								: []),
						],
					},
				},
				take: 3,
			})
		: []
	const [legacyLead] = legacy
	let existing = current
	if (!existing && legacyLead) {
		const exactOpportunity = [row.id, `ghl-opportunity-${row.id}`].includes(
			legacyLead.externalCrmId ?? ''
		)
		const verifiedOpportunity = incomingContactId
			? config.legacyContacts.get(incomingContactId)
			: undefined
		if (legacy.length > 1 || (!exactOpportunity && !verifiedOpportunity)) {
			return {
				review: 'Identificador histórico por contacto o coincidencia ambigua',
			}
		}
		if (exactOpportunity || verifiedOpportunity === row.id) {
			if (legacyLead.ghlOpportunityId)
				return {
					review: 'El registro histórico ya pertenece a otra oportunidad',
				}
			existing = legacyLead
		} else if (
			legacyLead.ghlOpportunityId &&
			(legacyLead.ghlOpportunityId !== verifiedOpportunity ||
				legacyLead.ghlLocationId !== row.locationId)
		) {
			return {
				review:
					'El mapeo histórico no coincide con la oportunidad ya importada',
			}
		}
	}

	if (existing && !existing.active)
		return { review: 'La oportunidad está inactiva en Financieramente' }
	if (
		current?.ghlContactId &&
		incomingContactId &&
		current.ghlContactId !== incomingContactId
	) {
		return { review: 'Cambió el contacto de la oportunidad en GHL' }
	}
	const contactId = incomingContactId ?? existing?.ghlContactId ?? null
	const sourceInstant = row.updatedAt ?? row.createdAt
	const sourceUpdatedAt = sourceInstant ? new Date(sourceInstant) : null
	if (
		current &&
		(!sourceUpdatedAt ||
			(current.ghlSourceUpdatedAt &&
				current.ghlSourceUpdatedAt >= sourceUpdatedAt))
	) {
		return { outcome: 'unchanged' }
	}
	if (
		current?.ghlImportedAt &&
		(await hasManualEditAfterImport(tx, current.idLead, current.ghlImportedAt))
	) {
		return { review: 'La oportunidad tuvo cambios locales después de importar' }
	}

	const mappedStage = stages.get(
		normalizeFunnelStatusKey(
			config.stages.get(row.pipelineStageId) ?? row.pipelineStageId
		)
	)
	const selectedStage = mappedStage ?? stages.get('__unmapped__')
	if (!selectedStage && !existing)
		return { review: 'Falta configurar la etapa o la columna Sin mapear' }
	const outcome = existing ? 'updated' : 'created'

	const email = row.contact?.email?.slice(0, 150) ?? null
	const phone = row.contact?.phone?.slice(0, 30) ?? null
	const related = await resolveRelatedLead(tx, {
		locationId: row.locationId,
		opportunityId: row.id,
		contactId,
		email,
		phone,
		excludeId: existing?.idLead,
	})
	if (related && 'review' in related) return related
	const sibling = related
	const ownerEmail = row.assignedTo
		? config.owners.get(row.assignedTo)
		: undefined
	const mappedOwner = row.assignedTo
		? await resolveOwner(ownerEmail, tx)
		: undefined
	const relatedOwner = sibling
		? await resolvePersonGroupOwner(
				tx,
				await collectPersonGroupIds([sibling.idLead], tx),
				{ manageableUserIds: [] }
			)
		: null
	if (
		!existing &&
		sibling &&
		relatedOwner != null &&
		mappedOwner != null &&
		relatedOwner !== mappedOwner
	) {
		return { review: 'El asesor de GHL no coincide con el grupo importado' }
	}
	if (existing && !current) {
		// Claim a known legacy opportunity in place without rewriting its CRM history or fields.
		const importedAt = new Date()
		const links = await collectPersonGroupIds([existing.idLead], tx)
		const alreadyLinked = !!sibling && links.includes(sibling.idLead)
		const knownOwner = await resolvePersonGroupOwner(tx, links, {
			manageableUserIds: [],
		})
		if (
			sibling &&
			!alreadyLinked &&
			knownOwner != null &&
			knownOwner !== relatedOwner
		) {
			return {
				review: 'El asesor histórico no coincide con el grupo importado',
			}
		}
		if (!preview) {
			await tx.lead.update({
				where: { idLead: existing.idLead },
				data: {
					...key,
					ghlContactId: contactId,
					ghlSourceUpdatedAt: sourceUpdatedAt,
					ghlImportedAt: importedAt,
					updatedAt: importedAt,
				},
			})
			if (sibling && !alreadyLinked)
				await tx.leadLink.upsert({
					where: {
						idLead_idRelatedLead: {
							idLead: existing.idLead,
							idRelatedLead: sibling.idLead,
						},
					},
					create: {
						idLead: existing.idLead,
						idRelatedLead: sibling.idLead,
						source: 'AUTO',
						linkedAt: importedAt,
					},
					update: {},
				})
		}
		return { outcome }
	}

	const activeColumnIds = new Set(
		[...stages.values()].map((stage) => stage.idLeadFunnelColumn)
	)
	const keptColumn =
		existing?.idLeadFunnelColumn != null &&
		activeColumnIds.has(existing.idLeadFunnelColumn)
			? existing.idLeadFunnelColumn
			: undefined
	const targetStage =
		mappedStage?.idLeadFunnelColumn ??
		keptColumn ??
		selectedStage?.idLeadFunnelColumn
	if (!targetStage)
		return { review: 'No hay etapa disponible para la oportunidad' }

	if (!preview) {
		const importedAt = new Date()
		const outcomeStatus = resolveOutcomeStatus(
			row.status.toUpperCase(),
			existing?.outcomeStatus
		).value
		const name = (
			row.contact?.firstName ||
			row.contact?.name ||
			row.name
		)?.slice(0, 200)
		const lastName = row.contact?.lastName?.slice(0, 200)
		const data = {
			...key,
			ghlContactId: contactId,
			ghlSourceUpdatedAt: sourceUpdatedAt,
			ghlImportedAt: importedAt,
			updatedAt: importedAt,
			idLeadFunnelColumn: targetStage,
			outcomeStatus,
			...(email ? { email } : {}),
			...(phone ? { phone } : {}),
			...(name ? { name } : {}),
			...(lastName ? { lastName } : {}),
		}
		const lead = existing
			? await tx.lead.update({ where: { idLead: existing.idLead }, data })
			: await tx.lead.create({
					data: {
						...data,
						createdAt: row.createdAt ? new Date(row.createdAt) : importedAt,
						originTag: row.source?.slice(0, 120) || null,
						estimatedValue: row.monetaryValue,
						idUser: sibling
							? (relatedOwner ?? mappedOwner ?? null)
							: mappedOwner,
					},
				})
		if (!existing && sibling) {
			await tx.leadLink.create({
				data: {
					idLead: lead.idLead,
					idRelatedLead: sibling.idLead,
					source: 'AUTO',
					linkedAt: importedAt,
				},
			})
			if (relatedOwner == null && mappedOwner != null) {
				await propagatePersonGroupOwner(
					tx,
					await collectPersonGroupIds([lead.idLead, sibling.idLead], tx),
					mappedOwner,
					{ source: 'SYSTEM', actorLabel: 'ghl-import' },
					importedAt
				)
			}
		}
		if (!existing || existing.idLeadFunnelColumn !== targetStage) {
			await tx.leadStageHistory.create({
				data: {
					idLead: lead.idLead,
					fromIdLeadFunnelColumn: existing?.idLeadFunnelColumn,
					toIdLeadFunnelColumn: targetStage,
					source: 'GHL_IMPORT',
					changedAt: row.lastStageChangeAt
						? new Date(row.lastStageChangeAt)
						: (sourceUpdatedAt ?? importedAt),
				},
			})
		}
	}
	return {
		outcome,
		unmappedStage: !mappedStage,
		unmappedOwner: !!row.assignedTo && mappedOwner == null,
	}
}

async function hasManualEditAfterImport(
	tx: Prisma.TransactionClient,
	idLead: number,
	importedAt: Date
): Promise<boolean> {
	const stageEdit = await tx.leadStageHistory.findFirst({
		where: { idLead, source: 'MANUAL', changedAt: { gt: importedAt } },
		select: { idLeadStageHistory: true },
	})
	if (stageEdit) return true
	const fieldEdit = await tx.leadChangeHistory.findFirst({
		where: { idLead, source: 'MANUAL', changedAt: { gt: importedAt } },
		select: { idLeadChangeHistory: true },
	})
	return fieldEdit != null
}

/** One person group from the GHL contact or from email/phone. Several groups go to review. */
async function resolveRelatedLead(
	tx: Prisma.TransactionClient,
	input: {
		locationId: string
		opportunityId: string
		contactId: string | null
		email: string | null
		phone: string | null
		excludeId?: number
	}
): Promise<{ idLead: number } | { review: string } | null> {
	const ghlSibling = input.contactId
		? await tx.lead.findFirst({
				where: {
					active: true,
					ghlLocationId: input.locationId,
					ghlContactId: input.contactId,
					ghlOpportunityId: { not: input.opportunityId },
				},
				orderBy: { idLead: 'asc' },
				select: { idLead: true },
			})
		: null
	const personIds = await findPersonContactIds(
		tx,
		{ email: input.email, phone: input.phone },
		input.excludeId
	)
	const seeds = [
		...new Set([...(ghlSibling ? [ghlSibling.idLead] : []), ...personIds]),
	]
	if (seeds.length === 0) return null
	const group = await collectPersonGroupIds([seeds[0]], tx)
	if (seeds.some((id) => !group.includes(id))) {
		return {
			review: 'Hay varios grupos de persona para el mismo correo o teléfono',
		}
	}
	const idLead = group.find((id) => id !== input.excludeId)
	return idLead == null ? null : { idLead }
}
