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

/** Line numbers of the 500 responses in `source` that expose the raw error. */
function raw500LeakLines(source: string): number[] {
	return jsonCalls(source)
		.filter(
			({ body }) => /status:\s*500\b/.test(body) && RAW_ERROR_PATTERN.test(body)
		)
		.map(({ line }) => line)
}

function findRaw500Leaks(files: string[]): string[] {
	return files.flatMap((file) =>
		raw500LeakLines(readFileSync(file, 'utf8')).map(
			(line) => `${relative(API_ROOT, file)}:${line}`
		)
	)
}

describe('API 500 responses', () => {
	it('scans the API route handlers', () => {
		expect(listRouteFiles(API_ROOT).length).toBeGreaterThan(0)
	})

	it('detects a 500 response that exposes the raw error', () => {
		const leaking = `
			return NextResponse.json(
				{ error: 'Error', details: error instanceof Error ? error.message : undefined },
				{ status: 500 }
			)`
		const safe = `
			return NextResponse.json({ error: 'Error al crear producto' }, { status: 500 })`
		expect(raw500LeakLines(leaking)).toHaveLength(1)
		expect(raw500LeakLines(safe)).toEqual([])
	})

	it('never return the raw error message to the client', () => {
		expect(findRaw500Leaks(listRouteFiles(API_ROOT))).toEqual([])
	})
})
