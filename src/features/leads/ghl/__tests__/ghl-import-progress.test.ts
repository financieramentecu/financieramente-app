import { describe, expect, it } from 'vitest'
import {
	addImportPage,
	EMPTY_IMPORT_TOTALS,
	importProgressPercent,
} from '../ghl-import-progress'

const page = {
	created: 40,
	updated: 5,
	unchanged: 3,
	review: [{ opportunityId: 'a', reason: 'Revisar' }],
	unmappedStages: 1,
	unmappedOwners: 0,
	total: 3000,
	nextCursor: [1, 'a'] as [number, string],
}

describe('ghl import progress', () => {
	it('adds a page without dropping the known total', () => {
		const next = addImportPage(EMPTY_IMPORT_TOTALS, page)
		expect(next).toMatchObject({
			created: 40,
			updated: 5,
			unchanged: 3,
			reviewCount: 1,
			processed: 49,
			total: 3000,
		})
		expect(addImportPage(next, { ...page, total: 0 }).total).toBe(3000)
	})

	it('keeps a running import under 100 percent until it finishes', () => {
		expect(importProgressPercent('RUNNING', 1500, 3000)).toBe(50)
		expect(importProgressPercent('RUNNING', 3000, 3000)).toBe(99)
		expect(importProgressPercent('COMPLETED', 3000, 3000)).toBe(100)
		expect(importProgressPercent('FAILED', 100, 3000)).toBe(3)
	})
})
