import { requireGrant } from '@/lib/auth/require-role'
import { NextRequest, NextResponse } from 'next/server'
import { auth } from '@/lib/auth/nextauth'
import { prisma } from '@/lib/prisma'

import { deleteFileImport } from '@/features/load-file/services/delete-file-import.service'
import { getFileImportSummary } from '@/features/load-file/services/file-import-records.service'
import type { ApiResponse } from '@/features/shared/types/api-response.types'
import type { FileImport } from '@prisma/client'
import {
	logAuditEvent,
	AuditAction,
	getClientIp,
	getUserAgent,
} from '@/features/auth/lib/audit-logger'
import { FILE_IMPORT_STATUS_DELETED } from '@/features/load-file/lib/file-import-status'

export async function GET(
	request: NextRequest,
	{ params }: { params: Promise<{ id: string }> }
) {
	const access = await requireGrant('carga.masiva', 'carga.historial')
	if (!access.ok) return access.response

	try {
		const session = await auth()
		if (!session?.user?.id) {
			return NextResponse.json(
				{ data: null, error: 'No autorizado' } satisfies ApiResponse<null>,
				{ status: 401 }
			)
		}

		const { id } = await params
		const fileImportId = parseInt(id, 10)

		if (isNaN(fileImportId)) {
			return NextResponse.json(
				{ data: null, error: 'ID inválido' } satisfies ApiResponse<null>,
				{ status: 400 }
			)
		}

		const searchParams = request.nextUrl.searchParams
		const loadNumberStr = searchParams.get('loadNumber')
		const loadNumber = loadNumberStr ? parseInt(loadNumberStr, 10) : undefined

		if (loadNumber !== undefined && isNaN(loadNumber)) {
			return NextResponse.json(
				{
					data: null,
					error: 'loadNumber inválido',
				} satisfies ApiResponse<null>,
				{ status: 400 }
			)
		}

		if (loadNumber !== undefined) {
			const summary = await getFileImportSummary(
				fileImportId,
				Number(session.user.id),
				loadNumber
			)
			if (!summary) {
				return NextResponse.json(
					{ data: null, error: 'No encontrado' } satisfies ApiResponse<null>,
					{ status: 404 }
				)
			}
			return NextResponse.json(
				{ data: summary } satisfies ApiResponse<Record<string, number>>,
				{ status: 200 }
			)
		}

		// Fallback to original behavior: full FileImport object
		const fileImport = await prisma.fileImport.findFirst({
			where: {
				idFileImport: fileImportId,
				idUser: Number(session.user.id),
				status: { not: FILE_IMPORT_STATUS_DELETED },
			},
		})

		if (!fileImport) {
			return NextResponse.json(
				{
					data: null,
					error: 'FileImport no encontrado o no autorizado',
				} satisfies ApiResponse<null>,
				{ status: 404 }
			)
		}

		return NextResponse.json(
			{ data: fileImport } satisfies ApiResponse<FileImport>,
			{ status: 200 }
		)
	} catch (error) {
		console.error('Error al obtener FileImport:', error)
		return NextResponse.json(
			{
				data: null,
				error:
					error instanceof Error
						? error.message
						: 'Error desconocido al obtener FileImport',
			} satisfies ApiResponse<null>,
			{ status: 500 }
		)
	}
}

export async function DELETE(
	request: NextRequest,
	{ params }: { params: Promise<{ id: string }> }
) {
	const access = await requireGrant('carga.masiva')
	if (!access.ok) return access.response

	try {
		const session = await auth()
		if (!session?.user?.id) {
			return NextResponse.json(
				{ data: null, error: 'No autorizado' } satisfies ApiResponse<null>,
				{ status: 401 }
			)
		}

		const { id } = await params
		const fileImportId = parseInt(id, 10)

		if (isNaN(fileImportId)) {
			return NextResponse.json(
				{ data: null, error: 'ID inválido' } satisfies ApiResponse<null>,
				{ status: 400 }
			)
		}

		const result = await deleteFileImport(fileImportId, Number(session.user.id))

		if (result.ok) {
			await logAuditEvent({
				userId: Number(session.user.id),
				action: AuditAction.FILE_IMPORT_DELETED,
				email: session.user.email ?? undefined,
				ipAddress: getClientIp(request.headers),
				userAgent: getUserAgent(request.headers),
				details: `FileImport ${fileImportId} eliminado lógicamente (estado ${FILE_IMPORT_STATUS_DELETED})`,
			})
			return NextResponse.json(
				{ data: { success: true } } satisfies ApiResponse<{ success: boolean }>,
				{ status: 200 }
			)
		}

		if (result.code === 'NOT_FOUND') {
			return NextResponse.json(
				{ data: null, error: result.message } satisfies ApiResponse<null>,
				{ status: 404 }
			)
		}

		return NextResponse.json(
			{ data: null, error: result.message } satisfies ApiResponse<null>,
			{ status: 409 }
		)
	} catch (error) {
		console.error('Error al eliminar FileImport:', error)
		if (error instanceof Error && error.message === 'NOT_FOUND') {
			return NextResponse.json(
				{
					data: null,
					error: 'FileImport no encontrado o no autorizado',
				} satisfies ApiResponse<null>,
				{ status: 404 }
			)
		}
		return NextResponse.json(
			{
				data: null,
				error:
					error instanceof Error
						? error.message
						: 'Error desconocido al eliminar FileImport',
			} satisfies ApiResponse<null>,
			{ status: 500 }
		)
	}
}
