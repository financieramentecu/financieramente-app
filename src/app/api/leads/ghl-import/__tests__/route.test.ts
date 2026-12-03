import { NextResponse } from 'next/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { requireRole } from '@/lib/auth/require-role'
import { AuditAction, logAuditEvent } from '@/features/auth/lib/audit-logger'
import { UserRole } from '@/features/auth/lib/roles'
import { importGhlPage } from '@/features/leads/ghl/ghl-import.service'
import { POST } from '../route'

vi.mock('@/features/auth/lib/audit-logger', () => ({
	AuditAction: { LEAD_GHL_IMPORT_REQUESTED: 'LEAD_GHL_IMPORT_REQUESTED' },
	logAuditEvent: vi.fn(),
}))
vi.mock('@/lib/auth/require-role', () => ({ requireRole: vi.fn() }))
vi.mock('@/features/leads/ghl/ghl-import.service', () => ({
	importGhlPage: vi.fn(),
	GhlImportConflictError: class extends Error {},
}))

const WORKFLOW_URL = 'https://n8n.financieramentecu.co/webhook/qa-ghl'
const OUTBOUND_TOKEN = 'outbound-n8n-token'
const CALLBACK_TOKEN = 'callback-worker-token'
const client = vi.fn()
const batch = {
	mode: 'ingest',
	actorEmail: 'admin@example.test',
	preview: true,
	opportunities: [{ id: 'opportunity' }],
	total: 1,
	nextCursor: [100, 'opportunity'],
}
const summary = {
	created: 1,
	updated: 0,
	unchanged: 0,
	review: [],
	unmappedStages: 0,
	unmappedOwners: 0,
	total: 1,
	nextCursor: batch.nextCursor,
}

function request(body: unknown, token?: string) {
	return new Request('http://localhost/api/leads/ghl-import', {
		method: 'POST',
		headers: token ? { 'x-ghl-import-token': token } : {},
		body: JSON.stringify(body),
	})
}

function mockAdmin() {
	vi.mocked(requireRole).mockResolvedValue({
		ok: true,
		session: { user: { email: 'admin@example.test' }, expires: '' },
	})
}

describe('POST /api/leads/ghl-import', () => {
	beforeEach(() => {
		vi.resetAllMocks()
		vi.stubEnv('GHL_IMPORT_ENABLED', 'true')
		vi.stubEnv('GHL_IMPORT_N8N_URL', WORKFLOW_URL)
		vi.stubEnv('GHL_IMPORT_N8N_TOKEN', OUTBOUND_TOKEN)
		vi.stubEnv('GHL_IMPORT_CALLBACK_TOKEN', CALLBACK_TOKEN)
		vi.stubEnv('APP_ENV', 'qa')
		vi.stubGlobal('fetch', client)
	})

	afterEach(() => {
		vi.unstubAllEnvs()
		vi.unstubAllGlobals()
	})

	it('requires an administrator before invoking n8n', async () => {
		vi.mocked(requireRole).mockResolvedValue({
			ok: false,
			response: NextResponse.json({}, { status: 403 }),
		})
		const response = await POST(request({ mode: 'import' }))
		expect(response.status).toBe(403)
		expect(requireRole).toHaveBeenCalledWith([UserRole.ADMIN])
		expect(client).not.toHaveBeenCalled()
		expect(importGhlPage).not.toHaveBeenCalled()
	})

	it.each([undefined, 'false', 'TRUE', ' true '])(
		'blocks both paths when GHL_IMPORT_ENABLED is %s',
		async (enabled) => {
			vi.stubEnv('GHL_IMPORT_ENABLED', enabled)
			mockAdmin()
			expect((await POST(request({ mode: 'import' }))).status).toBe(503)
			expect((await POST(request(batch, CALLBACK_TOKEN))).status).toBe(503)
			expect(client).not.toHaveBeenCalled()
			expect(importGhlPage).not.toHaveBeenCalled()
		}
	)

	it('rejects caller-provided destination, opportunities and actor on the admin path', async () => {
		mockAdmin()
		for (const body of [
			{ mode: 'preview', url: 'https://example.test' },
			{ mode: 'import', actorEmail: 'other@example.test' },
			batch,
		]) {
			expect((await POST(request(body))).status).toBe(400)
		}
		expect(client).not.toHaveBeenCalled()
		expect(importGhlPage).not.toHaveBeenCalled()
	})

	it('delegates a preview to the trusted n8n origin and only returns the sanitized summary', async () => {
		mockAdmin()
		client.mockResolvedValueOnce(
			Response.json({ data: { ...summary, opportunities: ['private'] } })
		)
		const response = await POST(
			request({ mode: 'preview', cursor: [42, 'previous'] })
		)
		expect(response.status).toBe(200)
		expect(await response.json()).toEqual({ data: summary })
		expect(client).toHaveBeenCalledWith(
			new URL(WORKFLOW_URL),
			expect.objectContaining({
				method: 'POST',
				redirect: 'error',
				headers: expect.objectContaining({
					'x-ghl-import-token': OUTBOUND_TOKEN,
				}),
				body: JSON.stringify({
					mode: 'preview',
					cursor: [42, 'previous'],
					actorEmail: 'admin@example.test',
				}),
			})
		)
		expect(importGhlPage).not.toHaveBeenCalled()
	})

	it('does not send the shared token to another configured origin', async () => {
		mockAdmin()
		vi.stubEnv(
			'GHL_IMPORT_N8N_URL',
			'https://n8n.financieramentecu.co.example.test/webhook/qa'
		)
		expect((await POST(request({ mode: 'import' }))).status).toBe(503)
		expect(client).not.toHaveBeenCalled()
	})

	it('allows only the authorized worker to ingest a batch without a browser session', async () => {
		vi.mocked(importGhlPage).mockResolvedValueOnce(summary)
		const response = await POST(request(batch, CALLBACK_TOKEN))
		expect(response.status).toBe(200)
		expect(await response.json()).toEqual({ data: summary })
		expect(importGhlPage).toHaveBeenCalledWith(batch)
		expect(requireRole).not.toHaveBeenCalled()
		expect(client).not.toHaveBeenCalled()
	})

	it('rejects worker tokens that differ and prevents worker requests from relaying recursively', async () => {
		expect((await POST(request(batch, 'wrong-token'))).status).toBe(401)
		expect(
			(await POST(request({ mode: 'import' }, CALLBACK_TOKEN))).status
		).toBe(400)
		expect(requireRole).not.toHaveBeenCalled()
		expect(client).not.toHaveBeenCalled()
		expect(importGhlPage).not.toHaveBeenCalled()
	})

	it('rejects worker batches above the row or body cap before persisting', async () => {
		expect(
			(
				await POST(
					request(
						{ ...batch, opportunities: Array(51).fill({}) },
						CALLBACK_TOKEN
					)
				)
			).status
		).toBe(400)
		expect(
			(
				await POST(
					request(
						{ ...batch, opportunities: [{ name: 'x'.repeat(256 * 1024) }] },
						CALLBACK_TOKEN
					)
				)
			).status
		).toBe(413)
		expect(importGhlPage).not.toHaveBeenCalled()
	})

	it('audits the authenticated requester on the admin path and never trusts a worker-asserted audit identity', async () => {
		mockAdmin()
		client.mockResolvedValueOnce(Response.json({ data: summary }))
		expect((await POST(request({ mode: 'import' }))).status).toBe(200)
		expect(logAuditEvent).toHaveBeenCalledExactlyOnceWith(
			expect.objectContaining({
				action: AuditAction.LEAD_GHL_IMPORT_REQUESTED,
				email: 'admin@example.test',
			})
		)
	})

	it('rejects a workflow returning the same cursor instead of replaying the page', async () => {
		mockAdmin()
		client.mockResolvedValueOnce(Response.json({ data: summary }))
		expect(
			(await POST(request({ mode: 'import', cursor: summary.nextCursor })))
				.status
		).toBe(502)
	})
})
