import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * Guard for COM-69: a 500 response must carry a generic message only. The raw
 * exception (Prisma column/constraint names, stack details) is logged on the
 * server and never sent to the client.
 */

const API_ROOT = join(process.cwd(), 'src/app/api')

const RAW_ERROR_PATTERN =
	/\.message\b|String\(\s*(?:error|err|e)\s*\)|\$\{\s*(?:error|err|e)\b/

function listRouteFiles(dir: string): string[] {
	return readdirSync(dir).flatMap((entry) => {
		const path = join(dir, entry)
		if (statSync(path).isDirectory()) {
			return entry === '__tests__' ? [] : listRouteFiles(path)
		}
		return entry === 'route.ts' ? [path] : []
	})
}

/** Returns the source of every `*.json(...)` call, balanced on parentheses. */
function jsonCalls(source: string): { line: number; body: string }[] {
	const calls: { line: number; body: string }[] = []
	for (const match of source.matchAll(/(?:NextResponse|Response)\.json\(/g)) {
		const open = (match.index ?? 0) + match[0].length - 1
		let depth = 0
		let end = open
		for (; end < source.length; end++) {
			if (source[end] === '(') depth++
			else if (source[end] === ')' && --depth === 0) break
		}
		calls.push({
			line: source.slice(0, match.index).split('\n').length,
			body: source.slice(open, end + 1),
		})
	}
	return calls
}

function findRaw500Leaks(files: string[]): string[] {
	return files.flatMap((file) =>
		jsonCalls(readFileSync(file, 'utf8'))
			.filter(
				({ body }) =>
					/status:\s*500\b/.test(body) && RAW_ERROR_PATTERN.test(body)
			)
			.map(({ line }) => `${relative(API_ROOT, file)}:${line}`)
	)
}

describe('API 500 responses', () => {
	it('never return the raw error message to the client', () => {
		expect(findRaw500Leaks(listRouteFiles(API_ROOT))).toEqual([])
	})
})
