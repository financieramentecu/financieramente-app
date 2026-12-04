import 'server-only'

import { createHash, timingSafeEqual } from 'node:crypto'
import { z } from 'zod'
import {
	GHL_IMPORT_TOKEN_HEADER,
	type GhlImportCursor,
} from './ghl-import.types'
import {
	GHL_IMPORT_PAGE_SIZE,
	ghlCursorSchema,
	GhlSourceError,
} from './ghl-source'

const N8N_ORIGIN = 'https://n8n.financieramentecu.co'
const CALLBACK_LIMIT = 256 * 1024

const pageCount = z.number().int().min(0).max(GHL_IMPORT_PAGE_SIZE)
const workflowResponseSchema = z.object({
	data: z.object({
		created: pageCount,
		updated: pageCount,
		unchanged: pageCount,
		review: z
			.array(
				z.object({
					opportunityId: z.string().max(150),
					reason: z.string().max(300),
				})
			)
			.max(GHL_IMPORT_PAGE_SIZE),
		unmappedStages: pageCount,
		unmappedOwners: pageCount,
		total: z.number().int().nonnegative(),
		nextCursor: ghlCursorSchema.nullable(),
	}),
})

export class GhlImportBodyTooLargeError extends Error {}

export function isAllowedGhlImportWebhookPath(
	pathname: string,
	appEnv = process.env.APP_ENV
) {
	const pattern =
		appEnv === 'qa'
			? /^\/webhook(?:-test)?\/[A-Za-z0-9_-]+$/
			: /^\/webhook\/[A-Za-z0-9_-]+$/
	return pattern.test(pathname)
}

export function isGhlImportWorkerToken(provided: string) {
	const configured = process.env.GHL_IMPORT_CALLBACK_TOKEN
	if (!configured || !provided) return false
	return timingSafeEqual(
		createHash('sha256').update(configured).digest(),
		createHash('sha256').update(provided).digest()
	)
}

export async function readGhlImportJson(
	message: Request | Response,
	limit = CALLBACK_LIMIT
): Promise<unknown> {
	const declaredSize = Number(message.headers.get('content-length'))
	if (declaredSize > limit) throw new GhlImportBodyTooLargeError()
	if (!message.body) throw new SyntaxError('Missing JSON body')

	const reader = message.body.getReader()
	const decoder = new TextDecoder()
	let body = ''
	let bytes = 0
	try {
		while (true) {
			const { done, value } = await reader.read()
			if (done) break
			bytes += value.byteLength
			if (bytes > limit) {
				void reader.cancel().catch(() => undefined)
				throw new GhlImportBodyTooLargeError()
			}
			body += decoder.decode(value, { stream: true })
		}
		return JSON.parse(body + decoder.decode())
	} finally {
		reader.releaseLock()
	}
}

function getWorkflowConfig() {
	const token = process.env.GHL_IMPORT_N8N_TOKEN
	const rawUrl = process.env.GHL_IMPORT_N8N_URL
	const url = rawUrl && URL.canParse(rawUrl) ? new URL(rawUrl) : null
	if (
		!token ||
		!url ||
		url.origin !== N8N_ORIGIN ||
		url.username ||
		url.password ||
		url.search ||
		url.hash ||
		!isAllowedGhlImportWebhookPath(url.pathname)
	) {
		throw new GhlSourceError(
			'La conexión de importación con n8n no está configurada',
			503
		)
	}
	return { url, token }
}

export async function runGhlImportWorkflow(input: {
	mode: 'preview' | 'import'
	cursor?: GhlImportCursor
	actorEmail: string
}) {
	const { url, token } = getWorkflowConfig()
	try {
		const response = await fetch(url, {
			method: 'POST',
			headers: {
				[GHL_IMPORT_TOKEN_HEADER]: token,
				'Content-Type': 'application/json',
			},
			body: JSON.stringify(input),
			cache: 'no-store',
			redirect: 'error',
			signal: AbortSignal.timeout(45_000),
		})
		if (response.status === 409) {
			throw new GhlSourceError(
				'La página coincidió con otra modificación del CRM. Vuelve a intentar.',
				409
			)
		}
		if (!response.ok) throw new Error('n8n rejected the request')
		const { data } = workflowResponseSchema.parse(
			await readGhlImportJson(response)
		)
		if (
			input.cursor &&
			JSON.stringify(data.nextCursor) === JSON.stringify(input.cursor)
		) {
			throw new Error('n8n repeated the cursor')
		}
		return data
	} catch (error) {
		if (error instanceof GhlSourceError) throw error
		throw new GhlSourceError(
			'No fue posible completar la página de GHL en n8n. Revisa la conexión y vuelve a intentar.',
			502
		)
	}
}
