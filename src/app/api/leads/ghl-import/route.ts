import { NextResponse } from 'next/server'
import { z } from 'zod'
import { AuditAction, logAuditEvent } from '@/features/auth/lib/audit-logger'
import { UserRole } from '@/features/auth/lib/roles'
import { requireRole } from '@/lib/auth/require-role'
import type { ApiResponse } from '@/features/shared/types/api-response.types'
import {
	GHL_IMPORT_TOKEN_HEADER,
	type GhlImportPageResult,
} from '@/features/leads/ghl/ghl-import.types'
import {
	GhlImportConflictError,
	importGhlPage,
} from '@/features/leads/ghl/ghl-import.service'
import {
	ghlCursorSchema,
	ghlImportIngestSchema,
	GhlSourceError,
	isGhlImportEnabled,
} from '@/features/leads/ghl/ghl-source'
import {
	GhlImportBodyTooLargeError,
	isGhlImportWorkerToken,
	readGhlImportJson,
	runGhlImportWorkflow,
} from '@/features/leads/ghl/ghl-import-n8n'

const importPageSchema = z
	.object({
		mode: z.enum(['preview', 'import']),
		cursor: ghlCursorSchema.optional(),
	})
	.strict()

function failure(error: string, status: number) {
	return NextResponse.json({ data: null, error }, { status })
}

export async function POST(
	request: Request
): Promise<NextResponse<ApiResponse<GhlImportPageResult>>> {
	const workerToken = request.headers.get(GHL_IMPORT_TOKEN_HEADER)
	let actorEmail: string | undefined

	if (workerToken !== null) {
		if (!isGhlImportWorkerToken(workerToken))
			return failure('No autorizado', 401)
	} else {
		const guard = await requireRole([UserRole.ADMIN])
		if (!guard.ok) {
			const status = guard.response.status
			return failure(status === 401 ? 'No autorizado' : 'Sin permisos', status)
		}
		if (!guard.session.user?.email) return failure('No autorizado', 401)
		actorEmail = guard.session.user.email
	}

	if (!isGhlImportEnabled())
		return failure('La importación de GHL está deshabilitada', 503)

	let body: unknown
	try {
		body = await readGhlImportJson(request, actorEmail ? 16 * 1024 : undefined)
	} catch (error) {
		if (error instanceof GhlImportBodyTooLargeError)
			return failure('El lote de GHL supera el tamaño permitido', 413)
		return failure('Solicitud de importación inválida', 400)
	}

	try {
		if (actorEmail) {
			const parsed = importPageSchema.safeParse(body)
			if (!parsed.success)
				return failure('Solicitud de importación inválida', 400)
			if (parsed.data.mode === 'import') {
				await logAuditEvent({
					action: AuditAction.LEAD_GHL_IMPORT_REQUESTED,
					email: actorEmail,
					details:
						'Solicitó importar una página de oportunidades de GHL mediante n8n',
				})
			}
			const data = await runGhlImportWorkflow({ ...parsed.data, actorEmail })
			return NextResponse.json({ data })
		}

		const parsed = ghlImportIngestSchema.safeParse(body)
		if (!parsed.success)
			return failure('Lote de importación de GHL inválido', 400)
		const data = await importGhlPage(parsed.data)
		return NextResponse.json({ data })
	} catch (error) {
		if (
			error instanceof GhlSourceError ||
			error instanceof GhlImportConflictError
		) {
			return failure(
				error.message,
				error instanceof GhlSourceError ? error.status : 409
			)
		}
		return failure('Error al importar la página de GHL', 500)
	}
}
