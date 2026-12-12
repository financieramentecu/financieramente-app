import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { findChangesetErrors } from './validate-changesets'

const VALID = `---
"financieramente-app": patch
---

### Corregido

- Fixes something.
`

describe('findChangesetErrors', () => {
	let dir: string

	beforeEach(() => {
		dir = mkdtempSync(path.join(tmpdir(), 'changesets-'))
		mkdirSync(dir, { recursive: true })
	})

	afterEach(() => {
		rmSync(dir, { recursive: true, force: true })
	})

	it('accepts changesets that use the allowed headings and ignores README.md', () => {
		writeFileSync(path.join(dir, 'valid.md'), VALID)
		writeFileSync(path.join(dir, 'README.md'), 'Free text is fine here.')
		writeFileSync(path.join(dir, 'config.json'), '{}')

		expect(findChangesetErrors(dir)).toEqual([])
	})

	it('reports a plain-text body that release:version would reject', () => {
		writeFileSync(
			path.join(dir, 'plain-text.md'),
			'---\n"financieramente-app": patch\n---\n\nPlain text without headings.\n'
		)

		const errors = findChangesetErrors(dir)

		expect(errors).toHaveLength(1)
		expect(errors[0]).toContain('plain-text.md')
		expect(errors[0]).toContain('unexpected content')
	})

	it('reports a bullet that is not under an allowed heading', () => {
		writeFileSync(path.join(dir, 'valid.md'), VALID)
		writeFileSync(
			path.join(dir, 'loose-bullet.md'),
			'---\n"financieramente-app": patch\n---\n\n- A bullet with no heading.\n'
		)

		const errors = findChangesetErrors(dir)

		expect(errors).toHaveLength(1)
		expect(errors[0]).toContain('loose-bullet.md')
		expect(errors[0]).toContain('not under an allowed ### heading')
	})
})
