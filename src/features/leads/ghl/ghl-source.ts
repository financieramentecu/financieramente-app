import 'server-only'

import { z } from 'zod'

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

export const ghlImportIngestSchema = z
	.object({
		mode: z.literal('ingest'),
		preview: z.boolean(),
		actorEmail: z.email().max(254),
		opportunities: z
			.array(z.record(z.string(), z.unknown()))
			.max(GHL_IMPORT_PAGE_SIZE),
		total: z.number().int().nonnegative(),
		nextCursor: ghlCursorSchema.nullable(),
	})
	.strict()

export type GhlImportIngest = z.infer<typeof ghlImportIngestSchema>

export class GhlSourceError extends Error {
	constructor(
		message: string,
		readonly status: 409 | 502 | 503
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
	const locationId = id.safeParse(process.env.GHL_IMPORT_LOCATION_ID)
	if (!locationId.success) {
		throw new GhlSourceError('La importación de GHL no está configurada', 503)
	}
	return {
		locationId: locationId.data,
		stages: parseMapping(process.env.GHL_IMPORT_STAGE_MAP),
		owners: parseMapping(process.env.GHL_IMPORT_OWNER_MAP),
		legacyContacts: parseMapping(process.env.GHL_IMPORT_LEGACY_CONTACT_MAP),
	}
}
