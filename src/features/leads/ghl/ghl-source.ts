import 'server-only'

import { z } from 'zod'
import type { GhlImportCursor } from './ghl-import.types'

export const GHL_IMPORT_PAGE_SIZE = 50

const id = z.string().trim().min(1).max(150)
const text = z.string().trim().nullish()
const date = z.iso.datetime({ offset: true }).nullish()

export const ghlCursorSchema = z
	.array(z.union([z.string().min(1).max(256), z.number().finite()]))
	.min(1)
	.max(10)

export const ghlOpportunitySchema = z.object({
	id,
	locationId: id,
	contactId: id.nullish(),
	pipelineStageId: id,
	assignedTo: id.nullish(),
	status: z.enum(['open', 'won', 'lost', 'abandoned']),
	name: text,
	source: text,
	monetaryValue: z
		.number()
		.finite()
		.nonnegative()
		.max(9_999_999_999_999.99)
		.nullish(),
	createdAt: date,
	updatedAt: date,
	lastStageChangeAt: date,
	contact: z
		.object({
			id: id.nullish(),
			name: text,
			firstName: text,
			lastName: text,
			email: text,
			phone: text,
		})
		.nullish(),
})

export type GhlOpportunity = z.infer<typeof ghlOpportunitySchema>

const ghlPageSchema = z.object({
	opportunities: z
		.array(z.record(z.string(), z.unknown()))
		.max(GHL_IMPORT_PAGE_SIZE),
	total: z.number().int().nonnegative().optional(),
	meta: z
		.object({ total: z.number().int().nonnegative().optional() })
		.optional(),
})

export class GhlSourceError extends Error {
	constructor(
		message: string,
		readonly status: 502 | 503
	) {
		super(message)
	}
}

const mapSchema = z.record(id, z.string().trim().min(1).max(150))

function parseMapping(value: string | undefined) {
	if (!value?.trim()) return new Map<string, string>()
	try {
		return new Map(Object.entries(mapSchema.parse(JSON.parse(value))))
	} catch {
		throw new GhlSourceError(
			'El mapeo de etapas o asesores de GHL no es válido',
			503
		)
	}
}

export function isGhlImportEnabled(): boolean {
	return process.env.GHL_IMPORT_ENABLED === 'true'
}

export function getGhlImportConfig() {
	const token = process.env.GHL_IMPORT_TOKEN?.trim()
	const locationId = id.safeParse(process.env.GHL_IMPORT_LOCATION_ID)
	if (!token || !locationId.success) {
		throw new GhlSourceError('La importación de GHL no está configurada', 503)
	}
	return {
		token,
		locationId: locationId.data,
		stages: parseMapping(process.env.GHL_IMPORT_STAGE_MAP),
		owners: parseMapping(process.env.GHL_IMPORT_OWNER_MAP),
		legacyContacts: parseMapping(process.env.GHL_IMPORT_LEGACY_CONTACT_MAP),
	}
}

export async function fetchGhlOpportunityPage(
	config: ReturnType<typeof getGhlImportConfig>,
	cursor?: GhlImportCursor
) {
	try {
		const response = await fetch(
			'https://services.leadconnectorhq.com/opportunities/search',
			{
				method: 'POST',
				headers: {
					Authorization: `Bearer ${config.token}`,
					Version: 'v3',
					'Content-Type': 'application/json',
				},
				body: JSON.stringify({
					locationId: config.locationId,
					limit: GHL_IMPORT_PAGE_SIZE,
					filters: [{ field: 'status', operator: 'eq', value: 'open' }],
					sort: [{ field: 'date_added', direction: 'asc' }],
					...(cursor ? { searchAfter: cursor } : {}),
				}),
				cache: 'no-store',
				redirect: 'error',
				signal: AbortSignal.timeout(15_000),
			}
		)
		if (!response.ok) throw new Error('HighLevel request was rejected')
		const page = ghlPageSchema.parse(await response.json())
		const last = page.opportunities.at(-1)
		const nextCursor =
			page.opportunities.length === GHL_IMPORT_PAGE_SIZE
				? ghlCursorSchema.parse(last?.sort)
				: null
		if (
			nextCursor &&
			cursor &&
			JSON.stringify(nextCursor) === JSON.stringify(cursor)
		) {
			throw new Error('HighLevel repeated the cursor')
		}
		return {
			rows: page.opportunities,
			total: page.total ?? page.meta?.total ?? 0,
			nextCursor,
		}
	} catch {
		throw new GhlSourceError(
			'No fue posible leer las oportunidades de GHL. Revisa la conexión y vuelve a intentar.',
			502
		)
	}
}
