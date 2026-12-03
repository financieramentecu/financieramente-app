export const GHL_IMPORT_TOKEN_HEADER = 'x-ghl-import-token'

export type GhlImportCursor = (string | number)[]

export interface GhlImportPageResult {
	created: number
	updated: number
	unchanged: number
	review: GhlImportReview[]
	unmappedStages: number
	unmappedOwners: number
	total: number
	nextCursor: GhlImportCursor | null
}

export interface GhlImportReview {
	opportunityId: string
	reason: string
}

export type GhlImportJobStatus = 'RUNNING' | 'COMPLETED' | 'FAILED'

/** Progress of a background import. Counts survive closing the CRM page. */
export interface GhlImportJobSnapshot {
	id: number
	status: GhlImportJobStatus
	created: number
	updated: number
	unchanged: number
	reviewCount: number
	unmappedStages: number
	unmappedOwners: number
	processed: number
	total: number
	pages: number
	error: string | null
}
