import type { GhlImportPageResult } from './ghl-import.types'

export interface GhlImportTotals {
	created: number
	updated: number
	unchanged: number
	reviewCount: number
	unmappedStages: number
	unmappedOwners: number
	processed: number
	total: number
}

export const EMPTY_IMPORT_TOTALS: GhlImportTotals = {
	created: 0,
	updated: 0,
	unchanged: 0,
	reviewCount: 0,
	unmappedStages: 0,
	unmappedOwners: 0,
	processed: 0,
	total: 0,
}

/** 50 opportunities per page. 80 pages covers 4,000 open opportunities. */
export const GHL_IMPORT_MAX_PAGES = 80

export function addImportPage(
	current: GhlImportTotals,
	page: GhlImportPageResult
): GhlImportTotals {
	const created = current.created + page.created
	const updated = current.updated + page.updated
	const unchanged = current.unchanged + page.unchanged
	const reviewCount = current.reviewCount + page.review.length
	return {
		created,
		updated,
		unchanged,
		reviewCount,
		unmappedStages: current.unmappedStages + page.unmappedStages,
		unmappedOwners: current.unmappedOwners + page.unmappedOwners,
		processed: created + updated + unchanged + reviewCount,
		total: page.total || current.total,
	}
}

export function importProgressPercent(
	status: 'RUNNING' | 'COMPLETED' | 'FAILED',
	processed: number,
	total: number
): number {
	if (status === 'COMPLETED') return 100
	if (total <= 0) return 0
	const ratio = Math.round((processed / total) * 100)
	if (status === 'RUNNING') return Math.min(99, Math.max(0, ratio))
	return Math.min(100, Math.max(0, ratio))
}

export function formatImportCount(value: number): string {
	return new Intl.NumberFormat('es-CO').format(value)
}
