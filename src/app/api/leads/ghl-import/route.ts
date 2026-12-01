import { NextResponse } from 'next/server'
import { z } from 'zod'
import { UserRole } from '@/features/auth/lib/roles'
import { requireRole } from '@/lib/auth/require-role'
import type { ApiResponse } from '@/features/shared/types/api-response.types'
import type { GhlImportPageResult } from '@/features/leads/ghl/ghl-import.types'
import {
	GhlImportConflictError,
	importGhlPage,
} from '@/features/leads/ghl/ghl-import.service'
import {
	ghlCursorSchema,
	GhlSourceError,
	isGhlImportEnabled,
} from '@/features/leads/ghl/ghl-source'

const importPageSchema = z
	.object({
		mode: z.enum(['preview', 'import']),
		cursor: ghlCursorSchema.optional(),
	})
	.strict()

export async function POST(
	request: Request
): Promise<NextResponse<ApiResponse<GhlImportPageResult>>> {
	const guard = await requireRole([UserRole.ADMIN])
	if (!guard.ok) {
		const status = guard.response.status
		return NextResponse.json(
			{ data: null, error: status === 401 ? 'No autorizado' : 'Sin permisos' },
			{ status }
		)
	}

	const actorEmail = guard.session.user?.email
	if (!actorEmail) {
		return NextResponse.json(
			{ data: null, error: 'No autorizado' },
			{ status: 401 }
		)
	}
	if (!isGhlImportEnabled()) {
		return NextResponse.json(
			{ data: null, error: 'La importación de GHL está deshabilitada' },
			{ status: 503 }
		)
	}
	const parsed = importPageSchema.safeParse(
		await request.json().catch(() => null)
	)
	if (!parsed.success) {
		return NextResponse.json(
			{ data: null, error: 'Solicitud de importación inválida' },
			{ status: 400 }
		)
	}

	try {
		const data = await importGhlPage({
			actorEmail,
			preview: parsed.data.mode === 'preview',
			cursor: parsed.data.cursor,
		})
		return NextResponse.json({ data })
	} catch (error) {
		if (
			error instanceof GhlSourceError ||
			error instanceof GhlImportConflictError
		) {
			return NextResponse.json(
				{ data: null, error: error.message },
				{ status: error instanceof GhlSourceError ? error.status : 409 }
			)
		}
		return NextResponse.json(
			{ data: null, error: 'Error al importar la página de GHL' },
			{ status: 500 }
		)
	}
}
