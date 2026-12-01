import 'server-only'

import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { AuditAction, logAuditEvent } from '@/features/auth/lib/audit-logger'
import { normalizeFunnelStatusKey } from '@/features/leads/lib/normalize-funnel-status-key'
import { resolveOutcomeStatus } from '@/features/leads/lib/lead-outcome-status'
import { resolveOwner } from '@/features/leads/services/lead-sync.service'
import {
	collectPersonGroupIds,
	LeadPersonGroupError,
	resolvePersonGroupOwner,
} from '@/features/leads/services/lead-person-group.service'
import {
	fetchGhlOpportunityPage,
	getGhlImportConfig,
	ghlOpportunitySchema,
	type GhlOpportunity,
} from './ghl-source'
import type { GhlImportCursor, GhlImportPageResult } from './ghl-import.types'

type ImportConfig = ReturnType<typeof getGhlImportConfig>
type Stage = { idLeadFunnelColumn: number; externalStatusKey: string }
interface ImportPageInput {
	preview: boolean
	cursor?: GhlImportCursor
	actorEmail: string
}

export class GhlImportConflictError extends Error {
	constructor() {
		super(
			'La página coincidió con otra modificación del CRM. Vuelve a intentar.'
		)
	}
}

export async function importGhlPage(
	input: ImportPageInput
): Promise<GhlImportPageResult> {
	const config = getGhlImportConfig()
	const [page, activeStages] = await Promise.all([
		fetchGhlOpportunityPage(config, input.cursor),
		prisma.leadFunnelColumn.findMany({
			where: { active: true },
			select: { idLeadFunnelColumn: true, externalStatusKey: true },
		}),
	])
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
		total: page.total,
		nextCursor: page.nextCursor,
	}

	try {
		await prisma.$transaction(
			async (tx) => {
				for (const raw of page.rows) {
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
	if (current?.ghlImportedAt && current.updatedAt > current.ghlImportedAt) {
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

	const sibling = contactId
		? await tx.lead.findFirst({
				where: {
					active: true,
					ghlLocationId: row.locationId,
					ghlContactId: contactId,
					ghlOpportunityId: { not: row.id },
				},
				orderBy: { idLead: 'asc' },
				select: { idLead: true },
			})
		: null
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

	const targetStage =
		mappedStage?.idLeadFunnelColumn ??
		existing?.idLeadFunnelColumn ??
		selectedStage?.idLeadFunnelColumn
	if (!targetStage)
		return { review: 'No hay etapa disponible para la oportunidad' }

	if (!preview) {
		const importedAt = new Date()
		const outcomeStatus = resolveOutcomeStatus(
			row.status.toUpperCase(),
			existing?.outcomeStatus
		).value
		const email = row.contact?.email?.slice(0, 150)
		const phone = row.contact?.phone?.slice(0, 30)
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
						idUser: sibling ? relatedOwner : mappedOwner,
					},
				})
		if (!existing && sibling)
			await tx.leadLink.create({
				data: {
					idLead: lead.idLead,
					idRelatedLead: sibling.idLead,
					source: 'AUTO',
					linkedAt: importedAt,
				},
			})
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
