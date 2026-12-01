import type { LeadCaptureOption } from '@/features/leads/captures/lead-capture.types'
import type { Lead, LeadFunnelColumn, LeadOutcomeStatus } from '@prisma/client'
import type { LeadFormSubmissionView } from '@/features/leads/types/form-submission.types'
import type { LeadTagChip } from '@/features/leads/table/lead-table.types'
import type { LeadRelationSummary } from '@/features/leads/types/lead-link.types'

/**
 * Domain types for the Leads feature.
 * `Lead` and `LeadFunnelColumn` are the Prisma models (re-exported for convenience).
 */
export type { Lead, LeadFunnelColumn, LeadOutcomeStatus }

/**
 * Fixed 4-value domain of `Lead.outcomeStatus` (D11). `WON` is terminal —
 * see `resolveOutcomeStatus()` in `lib/lead-outcome-status.ts`.
 */
export const LEAD_OUTCOME_STATUS_VALUES: readonly LeadOutcomeStatus[] = [
	'OPEN',
	'WON',
	'LOST',
	'ABANDONED',
]

/**
 * A single Kanban column with its leads, as returned by the board endpoint.
 */
export interface LeadBoardColumn {
	idLeadFunnelColumn: number
	name: string
	position: number
	isFallback: boolean
	leads: LeadCard[]
}

/**
 * Minimal projection of a `Lead` rendered on a Kanban card.
 */
export interface LeadCaptureRecord {
	idLead: number
	importedFromGhl?: boolean
	capture: LeadCaptureOption | null
	referrerName: string | null
	originTag: string | null
	idLeadFunnelColumn: number
	outcomeStatus: LeadOutcomeStatus
	createdAt: string
}
export interface LeadPersonFields {
	firstOriginTag?: string | null
	firstReferrerName?: string | null
	capture?: LeadCaptureOption | null
	referrerName?: string | null
	personKey?: number
	captures?: LeadCaptureRecord[]
}
export interface LeadCard extends LeadPersonFields {
	idLead: number
	importedFromGhl?: boolean
	name: string | null
	lastName: string | null
	email: string | null
	phone: string | null
	originTag: string | null
	idUser: number | null
	ownerName: string | null
	outcomeStatus: LeadOutcomeStatus
	idBusiness: number | null
	/** Idle days when the open lead passed `CRM_INACTIVITY_DAYS`, else null. */
	inactiveDays: number | null
	/** CRM-owned: active tags and expected value (decimal string). */
	tags: LeadTagChip[]
	estimatedValue: string | null
}

/**
 * Full detail projection of a `Lead`, including conversion state.
 */
export interface LeadDetail extends LeadPersonFields {
	idLead: number
	externalCrmId: string | null
	importedFromGhl?: boolean
	name: string | null
	lastName: string | null
	email: string | null
	phone: string | null
	identityNumber: string | null
	originTag: string | null
	externalUrl: string | null
	idUser: number | null
	ownerName: string | null
	idLeadFunnelColumn: number
	idBusiness: number | null
	outcomeStatus: LeadOutcomeStatus
	createdAt: Date
	updatedAt: Date
	/** Landing snapshots, newest first. Absent on callers that only need contact fields. */
	formSubmissions?: LeadFormSubmissionView[]
	/** Idle days when the open lead passed `CRM_INACTIVITY_DAYS`, else null. */
	inactiveDays: number | null
	/** CRM-owned data (never written by a landing form). */
	tags: LeadTagChip[]
	estimatedValue: string | null
	probability: number | null
	/** Other leads of the same person. Empty when this card is not linked. */
	relations: LeadRelationSummary[]
}

/**
 * Viewer context used for hierarchy-scoped visibility checks.
 */
export interface LeadViewer {
	idUser: number
	role?: { code: string } | null
}
