/**
 * CI check: every pending changeset must parse exactly as `release:version`
 * parses it, so a malformed body fails in its pull request instead of at
 * release time. Always runs when executed; there is no entrypoint guard that
 * could skip it.
 *
 * Usage:
 *   npm run release:check
 */
import path from 'node:path'
import { findChangesetErrors } from './validate-changesets'

const errors = findChangesetErrors(path.join(process.cwd(), '.changeset'))

if (errors.length > 0) {
	console.error(
		'\n✖ Invalid changesets (npm run release:version would fail):\n'
	)
	for (const error of errors) console.error(`  - ${error}`)
	console.error(
		'\nUse only "### Agregado", "### Mejorado", "### Corregido" or "### Técnico" headings with "- " bullets. See .changeset/README.md.\n'
	)
	process.exit(1)
}

console.log('✓ All pending changesets use the release format.')
