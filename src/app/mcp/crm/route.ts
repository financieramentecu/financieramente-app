import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js'
import { isFeatureEnabledServer } from '@/features/shared/lib/flagsmith-server'
import { authenticateCrmMcp } from '@/features/leads/mcp/crm-mcp-token.service'
import { createCrmMcpServer } from '@/features/leads/mcp/crm-mcp-server'

export const runtime = 'nodejs'

const headers = { 'Cache-Control': 'no-store' }
const maxRequestBodySize = 8 * 1024

export async function POST(request: Request) {
	const configured = process.env.CRM_MCP_URL ?? ''
	if (!URL.canParse(configured))
		return new Response(null, { status: 404, headers })
	const configuredUrl = new URL(configured)
	if (
		configuredUrl.pathname !== '/mcp/crm' ||
		configuredUrl.username ||
		configuredUrl.password ||
		configuredUrl.search ||
		configuredUrl.hash
	) {
		return new Response(null, { status: 404, headers })
	}
	const isLocal =
		configuredUrl.protocol === 'http:' && configuredUrl.hostname === 'localhost'
	if (configuredUrl.protocol !== 'https:' && !isLocal)
		return new Response(null, { status: 404, headers })

	const url = new URL(request.url)
	const origin = request.headers.get('origin')
	if (
		url.protocol !== configuredUrl.protocol ||
		url.pathname !== configuredUrl.pathname ||
		url.search ||
		request.headers.get('host') !== configuredUrl.host ||
		(origin !== null && origin !== configuredUrl.origin)
	) {
		return new Response(null, { status: 403, headers })
	}

	if (Number(request.headers.get('content-length')) > maxRequestBodySize) {
		return new Response(null, { status: 413, headers })
	}

	try {
		const grant = await authenticateCrmMcp(request.headers.get('authorization'))
		if (!grant)
			return new Response(null, {
				status: 401,
				headers: { ...headers, 'WWW-Authenticate': 'Bearer' },
			})
		if (!(await isFeatureEnabledServer('leads_module', grant.user.email))) {
			return new Response(null, { status: 403, headers })
		}

		const canEditFields =
			grant.scopes.includes('update') &&
			(await isFeatureEnabledServer('crm_lead_fields', grant.user.email))
		const server = createCrmMcpServer(grant, request, canEditFields)
		const transport = new WebStandardStreamableHTTPServerTransport({
			enableJsonResponse: true,
			maxRequestBodySize,
		})
		try {
			await server.connect(transport)
			const response = await transport.handleRequest(request)
			response.headers.set('Cache-Control', 'no-store')
			return response
		} finally {
			await server.close()
		}
	} catch {
		console.error('[crm-mcp] Error interno durante http')
		return new Response(null, { status: 500, headers })
	}
}
