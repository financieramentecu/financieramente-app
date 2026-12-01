import { NextResponse } from 'next/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { requireRole } from '@/lib/auth/require-role'
import { UserRole } from '@/features/auth/lib/roles'
import { importGhlPage } from '@/features/leads/ghl/ghl-import.service'
import { POST } from '../route'

vi.mock('@/lib/auth/require-role', () => ({ requireRole: vi.fn() }))
vi.mock('@/features/leads/ghl/ghl-import.service', () => ({
	importGhlPage: vi.fn(),
	GhlImportConflictError: class extends Error {},
}))

function request(body: unknown) {
	return new Request('http://localhost/api/leads/ghl-import', {
		method: 'POST',
		body: JSON.stringify(body),
	})
}

describe('POST /api/leads/ghl-import', () => {
	beforeEach(() => {
		vi.resetAllMocks()
		vi.stubEnv('GHL_IMPORT_ENABLED', 'true')
	})

	afterEach(() => vi.unstubAllEnvs())

	it('requires an administrator before contacting GHL', async () => {
		vi.mocked(requireRole).mockResolvedValue({
			ok: false,
			response: NextResponse.json({}, { status: 403 }),
		})
		const response = await POST(request({ mode: 'import' }))
		expect(response.status).toBe(403)
		expect(requireRole).toHaveBeenCalledWith([UserRole.ADMIN])
		expect(importGhlPage).not.toHaveBeenCalled()
	})

	it.each([undefined, 'false', 'TRUE', ' true '])(
		'blocks the import when GHL_IMPORT_ENABLED is %s',
		async (enabled) => {
			vi.stubEnv('GHL_IMPORT_ENABLED', enabled)
			vi.mocked(requireRole).mockResolvedValue({
				ok: true,
				session: { user: { email: 'admin@example.test' }, expires: '' },
			})
			const response = await POST(request({ mode: 'import' }))
			expect(response.status).toBe(503)
			expect(importGhlPage).not.toHaveBeenCalled()
		}
	)

	it('rejects user-supplied destination and passes only the typed pagination cursor', async () => {
		vi.mocked(requireRole).mockResolvedValue({
			ok: true,
			session: { user: { email: 'admin@example.test' }, expires: '' },
		})
		const rejected = await POST(
			request({ mode: 'preview', url: 'https://example.test' })
		)
		expect(rejected.status).toBe(400)
		expect(importGhlPage).not.toHaveBeenCalled()
		const response = await POST(
			request({ mode: 'preview', cursor: [42, 'next'] })
		)
		expect(response.status).toBe(200)
		expect(importGhlPage).toHaveBeenCalledWith({
			actorEmail: 'admin@example.test',
			preview: true,
			cursor: [42, 'next'],
		})
	})
})
