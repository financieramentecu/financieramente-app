import { NextResponse } from 'next/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { requireRole } from '@/lib/auth/require-role'
import { UserRole } from '@/features/auth/lib/roles'
import {
	getGhlImportJob,
	startGhlImportJob,
} from '@/features/leads/ghl/ghl-import-job.service'
import { GET, POST } from '../route'

vi.mock('@/lib/auth/require-role', () => ({ requireRole: vi.fn() }))
vi.mock('@/features/leads/ghl/ghl-import-job.service', () => ({
	startGhlImportJob: vi.fn(),
	getGhlImportJob: vi.fn(),
}))

function mockAdmin() {
	vi.mocked(requireRole).mockResolvedValue({
		ok: true,
		session: { user: { email: 'admin@example.test' }, expires: '' },
	})
}

describe('GHL import jobs', () => {
	beforeEach(() => {
		vi.resetAllMocks()
		vi.stubEnv('GHL_IMPORT_ENABLED', 'true')
		vi.stubEnv('GHL_IMPORT_CALLBACK_TOKEN', 'callback-worker-token')
	})

	it('starts the background import for an administrator and returns at once', async () => {
		mockAdmin()
		vi.mocked(startGhlImportJob).mockResolvedValue({
			id: 4,
			status: 'RUNNING',
			created: 0,
			updated: 0,
			unchanged: 0,
			reviewCount: 0,
			unmappedStages: 0,
			unmappedOwners: 0,
			processed: 0,
			total: 0,
			pages: 0,
			error: null,
		})

		const response = await POST()
		await expect(response.json()).resolves.toMatchObject({
			data: { job: { id: 4, status: 'RUNNING' } },
		})
		expect(requireRole).toHaveBeenCalledWith([UserRole.ADMIN])
		expect(startGhlImportJob).toHaveBeenCalledWith('admin@example.test')
	})

	it('rejects a viewer before starting the import', async () => {
		vi.mocked(requireRole).mockResolvedValue({
			ok: false,
			response: NextResponse.json({}, { status: 403 }),
		})

		const response = await POST()
		expect(response.status).toBe(403)
		expect(startGhlImportJob).not.toHaveBeenCalled()
	})

	it('refuses to start when the callback token is missing', async () => {
		mockAdmin()
		vi.stubEnv('GHL_IMPORT_CALLBACK_TOKEN', '')

		const response = await POST()
		expect(response.status).toBe(503)
		expect(startGhlImportJob).not.toHaveBeenCalled()
	})

	it('rejects a viewer before reading a job', async () => {
		vi.mocked(requireRole).mockResolvedValue({
			ok: false,
			response: NextResponse.json({}, { status: 403 }),
		})

		const response = await GET(
			new Request('http://localhost/api/leads/ghl-import/jobs')
		)
		expect(response.status).toBe(403)
		expect(getGhlImportJob).not.toHaveBeenCalled()
	})

	it('reads one job by id', async () => {
		mockAdmin()
		vi.mocked(getGhlImportJob).mockResolvedValue(null)

		const response = await GET(
			new Request('http://localhost/api/leads/ghl-import/jobs?id=4')
		)
		expect(response.status).toBe(200)
		expect(getGhlImportJob).toHaveBeenCalledWith(4)
	})
})
