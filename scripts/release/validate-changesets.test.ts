import { execFileSync } from 'node:child_process'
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

	it('reports a missing changeset directory instead of throwing', () => {
		expect(findChangesetErrors(path.join(dir, 'missing'))).toEqual([
			`the changeset directory does not exist: ${path.join(dir, 'missing')}`,
		])
	})
})

describe('release:check CLI', () => {
	const cli = path.resolve(__dirname, 'check-changesets.ts')
	const tsx = path.resolve(__dirname, '../../node_modules/.bin/tsx')
	let root: string

	beforeEach(() => {
		root = mkdtempSync(path.join(tmpdir(), 'release-check-'))
		mkdirSync(path.join(root, '.changeset'))
	})

	afterEach(() => {
		rmSync(root, { recursive: true, force: true })
	})

	function run(): { status: number; output: string } {
		try {
			const output = execFileSync(tsx, [cli], {
				cwd: root,
				encoding: 'utf8',
				stdio: 'pipe',
			})
			return { status: 0, output }
		} catch (error) {
			const failure = error as { status: number; stderr: string }
			return { status: failure.status, output: failure.stderr }
		}
	}

	it('exits 1 and names the file when a changeset is invalid', () => {
		writeFileSync(
			path.join(root, '.changeset', 'bad.md'),
			'---\n"financieramente-app": patch\n---\n\nPlain text.\n'
		)

		const result = run()

		expect(result.status).toBe(1)
		expect(result.output).toContain('bad.md')
	})

	it('exits 0 when every changeset is valid', () => {
		writeFileSync(path.join(root, '.changeset', 'good.md'), VALID)

		const result = run()

		expect(result.status).toBe(0)
		expect(result.output).toContain(
			'All pending changesets use the release format'
		)
	})
})
