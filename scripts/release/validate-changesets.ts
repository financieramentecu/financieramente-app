/**
 * Finds pending changesets that `release:version` would reject. The CLI lives
 * in check-changesets.ts so importing this module never runs anything.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { isPendingChangesetFile, parseChangeset } from './changelog-entry'

export function findChangesetErrors(changesetDir: string): string[] {
	if (!existsSync(changesetDir)) {
		return [`the changeset directory does not exist: ${changesetDir}`]
	}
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
