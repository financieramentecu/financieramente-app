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
