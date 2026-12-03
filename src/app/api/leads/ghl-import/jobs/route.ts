import { NextResponse } from 'next/server'
import { z } from 'zod'
import { UserRole } from '@/features/auth/lib/roles'
import { requireRole } from '@/lib/auth/require-role'
import type { ApiResponse } from '@/features/shared/types/api-response.types'
import {
	getGhlImportJob,
	startGhlImportJob,
} from '@/features/leads/ghl/ghl-import-job.service'
import type { GhlImportJobSnapshot } from '@/features/leads/ghl/ghl-import.types'
import { isGhlImportEnabled } from '@/features/leads/ghl/ghl-source'

interface GhlImportJobResponse {
	job: GhlImportJobSnapshot | null
}

function failure(error: string, status: number) {
	return NextResponse.json({ data: null, error }, { status })
}

async function authorize() {
	const guard = await requireRole([UserRole.ADMIN])
	if (!guard.ok) {
		const status = guard.response.status
		return failure(status === 401 ? 'No autorizado' : 'Sin permisos', status)
	}
	if (!guard.session.user?.email) return failure('No autorizado', 401)
	if (!isGhlImportEnabled())
		return failure('La importación de GHL está deshabilitada', 503)
	if (!process.env.GHL_IMPORT_CALLBACK_TOKEN)
		return failure(
			'La conexión de importación con n8n no está configurada',
			503
		)
	return guard.session.user.email
}

export async function GET(
	request: Request
): Promise<NextResponse<ApiResponse<GhlImportJobResponse>>> {
	const email = await authorize()
	if (typeof email !== 'string') return email

	const rawId = new URL(request.url).searchParams.get('id')
	let id: number | undefined
	if (rawId !== null) {
		const parsed = z.coerce.number().int().positive().safeParse(rawId)
		if (!parsed.success)
			return failure('Solicitud de importación inválida', 400)
		id = parsed.data
	}

	const job = await getGhlImportJob(id)
	return NextResponse.json({ data: { job } })
}

export async function POST(): Promise<
	NextResponse<ApiResponse<GhlImportJobResponse>>
> {
	const email = await authorize()
	if (typeof email !== 'string') return email
	const job = await startGhlImportJob(email)
	return NextResponse.json({ data: { job } })
}
