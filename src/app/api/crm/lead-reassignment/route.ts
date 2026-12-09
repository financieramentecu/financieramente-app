import { NextResponse } from 'next/server'
import { Prisma } from '@prisma/client'
import { z } from 'zod'
import {
	crmErrorResponse,
	readJsonBody,
	requireCrmActor,
	toCrmRequestContext,
} from '@/lib/auth/require-crm-actor'
import {
	getReassignmentScope,
	LeadReassignmentError,
	listReassignmentAdvisors,
	listReassignmentLeads,
	reassignLeadPortfolio,
} from '@/features/leads/services/bulk-lead-reassignment.service'

const positiveInt = z.number().int().positive().max(2147483647)
const listQuery = z.object({
	sourceId: z.coerce.number().pipe(positiveInt),
	page: z.coerce.number().pipe(positiveInt).default(1),
})
const transferBody = z
	.object({
		sourceId: positiveInt,
		targetId: positiveInt,
		expectedTotal: positiveInt,
		selectedLeadIds: z.array(positiveInt).min(1).optional(),
	})
	.refine(
		({ sourceId, targetId, expectedTotal, selectedLeadIds }) =>
			sourceId !== targetId &&
			(!selectedLeadIds ||
				(new Set(selectedLeadIds).size === expectedTotal &&
					selectedLeadIds.length === expectedTotal))
	)

export async function GET(request: Request) {
	try {
		const guard = await requireCrmActor('crm_lead_table', { manage: true })
		if (!guard.ok) return guard.response
		const params = new URL(request.url).searchParams
		const scope = await getReassignmentScope(guard.actor)
		if (!params.has('sourceId')) {
			return NextResponse.json({ data: await listReassignmentAdvisors(scope) })
		}
		const query = listQuery.safeParse(Object.fromEntries(params))
		if (!query.success)
			return crmErrorResponse('Consulta de cartera inválida.', 400)
		const { sourceId, page } = query.data
		return NextResponse.json({
			data: await listReassignmentLeads(scope, sourceId, page),
		})
	} catch (cause) {
		console.error('Error listing CRM portfolios:', cause)
		return crmErrorResponse('No fue posible cargar la cartera.', 500)
	}
}

export async function POST(request: Request) {
	try {
		const guard = await requireCrmActor('crm_lead_table', { manage: true })
		if (!guard.ok) return guard.response
		const body = transferBody.safeParse(await readJsonBody(request))
		if (!body.success)
			return crmErrorResponse(
				'Selecciona dos Money Strategies diferentes y al menos un lead.',
				400
			)
		const { sourceId, targetId, expectedTotal, selectedLeadIds } = body.data
		const data = await reassignLeadPortfolio(
			guard.actor,
			sourceId,
			targetId,
			expectedTotal,
			toCrmRequestContext(guard.actor, request),
			selectedLeadIds
		)
		return NextResponse.json({ data })
	} catch (cause) {
		if (cause instanceof LeadReassignmentError)
			return crmErrorResponse(cause.message, cause.status)
		if (
			cause instanceof Prisma.PrismaClientKnownRequestError &&
			cause.code === 'P2034'
		) {
			return crmErrorResponse(
				'La cartera cambió. Recarga la lista antes de reasignar.',
				409
			)
		}
		console.error('Error reassigning CRM portfolio:', cause)
		return crmErrorResponse('No fue posible reasignar la cartera.', 500)
	}
}
