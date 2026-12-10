import { describe, expect, it, vi, beforeEach } from 'vitest'

vi.mock('@/lib/auth/nextauth', () => ({ auth: vi.fn() }))
vi.mock('@/auth', () => ({ auth: vi.fn() }))
vi.mock('@/lib/prisma', () => ({
	prisma: {
		clientOrigin: { findMany: vi.fn(async () => []), create: vi.fn() },
	},
}))

import { auth } from '@/lib/auth/nextauth'
import { prisma } from '@/lib/prisma'
import { GET, POST } from '../admin/client-origins/route'
import { GET as listAgents } from '../admin/agents/route'
import { POST as processBatch } from '../carga-archivos/process-batch/route'

const url = 'http://localhost/api/admin/client-origins'
const post = () =>
	new Request(url, { method: 'POST', body: JSON.stringify({ name: 'X' }) })

function signInAs(role: string | null) {
	vi.mocked(auth).mockResolvedValue(
		(role ? { user: { id: '1', role } } : null) as never
	)
}

beforeEach(() => vi.clearAllMocks())

describe('endpoints that only required a session', () => {
	it('refuses anonymous requests', async () => {
		signInAs(null)
		expect((await GET(new Request(url))).status).toBe(401)
	})

	it('refuses a user without a role', async () => {
		signInAs('SIN_ROL')
		expect((await GET(new Request(url))).status).toBe(403)
		expect((await POST(post())).status).toBe(403)
		expect((await listAgents()).status).toBe(403)
		expect(prisma.clientOrigin.create).not.toHaveBeenCalled()
	})

	it('lets a working role read catalogs but not change them or load files', async () => {
		signInAs('AGENTE')
		expect((await GET(new Request(url))).status).toBe(200)
		expect((await POST(post())).status).toBe(403)
		expect((await processBatch(post() as never)).status).toBe(403)
		expect(prisma.clientOrigin.create).not.toHaveBeenCalled()
	})
})
