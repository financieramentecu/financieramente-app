/**
 * CI check: every pending changeset must parse exactly as `release:version`
 * parses it, so a malformed body fails in its pull request instead of at
 * release time.
 *
 * Usage:
 *   npm run release:check
 */
import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { isPendingChangesetFile, parseChangeset } from './changelog-entry'

const CHANGESET_DIR = path.join(process.cwd(), '.changeset')

export function findChangesetErrors(changesetDir: string): string[] {
	return readdirSync(changesetDir)
		.filter(isPendingChangesetFile)
		.sort()
		.flatMap((fileName) => {
			try {
				parseChangeset(
					fileName,
					readFileSync(path.join(changesetDir, fileName), 'utf8')
				)
				return []
			} catch (error) {
				return [error instanceof Error ? error.message : String(error)]
			}
		})
}

function main(): void {
	const errors = findChangesetErrors(CHANGESET_DIR)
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
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) main()
