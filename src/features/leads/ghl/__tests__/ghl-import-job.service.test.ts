import { Prisma } from '@prisma/client'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const db = vi.hoisted(() => ({
	$executeRaw: vi.fn(),
	$transaction: vi.fn(),
	ghlImportJob: {
		findFirst: vi.fn(),
		findUnique: vi.fn(),
		create: vi.fn(),
		updateMany: vi.fn(),
	},
}))

const workflow = vi.hoisted(() => vi.fn())
const audit = vi.hoisted(() => vi.fn())

vi.mock('@/lib/prisma', () => ({ prisma: db }))
vi.mock('@/features/auth/lib/audit-logger', () => ({
	AuditAction: {
		LEAD_GHL_IMPORT_REQUESTED: 'LEAD_GHL_IMPORT_REQUESTED',
		LEAD_GHL_IMPORT_COMPLETED: 'LEAD_GHL_IMPORT_COMPLETED',
		LEAD_GHL_IMPORT_FAILED: 'LEAD_GHL_IMPORT_FAILED',
	},
	logAuditEvent: audit,
}))
vi.mock('../ghl-import-n8n', () => ({ runGhlImportWorkflow: workflow }))

interface StoredJob {
	id: number
	status: 'RUNNING' | 'COMPLETED' | 'FAILED'
	actorEmail: string
	cursor: unknown
	createdCount: number
	updatedCount: number
	unchangedCount: number
	reviewCount: number
	unmappedStages: number
	unmappedOwners: number
	processed: number
	total: number
	pages: number
	error: string | null
	runnerToken: string | null
	heartbeatAt: Date
	finishedAt: Date | null
}

function blankJob(): StoredJob {
	return {
		id: 1,
		status: 'RUNNING',
		actorEmail: 'admin@example.test',
		cursor: null,
		createdCount: 0,
		updatedCount: 0,
		unchangedCount: 0,
		reviewCount: 0,
		unmappedStages: 0,
		unmappedOwners: 0,
		processed: 0,
		total: 0,
		pages: 0,
		error: null,
		runnerToken: null,
		heartbeatAt: new Date(),
		finishedAt: null,
	}
}

function page(created: number, nextCursor: unknown, total = 100) {
	return {
		created,
		updated: 0,
		unchanged: 0,
		review: [],
		unmappedStages: 0,
		unmappedOwners: 0,
		total,
		nextCursor,
	}
}

describe('ghl import job', () => {
	let current: StoredJob | null = null

	beforeEach(() => {
		vi.resetModules()
		vi.clearAllMocks()
		current = null
		db.$transaction.mockImplementation((callback: (tx: typeof db) => unknown) =>
			callback(db)
		)
		db.ghlImportJob.findFirst.mockImplementation(async () =>
			current?.status === 'RUNNING' ? current : null
		)
		db.ghlImportJob.findUnique.mockImplementation(async () => current)
		db.ghlImportJob.create.mockImplementation(async () => {
			current = blankJob()
			return current
		})
		db.ghlImportJob.updateMany.mockImplementation(
			async ({
				where,
				data,
			}: {
				where: { runnerToken?: string | null; OR?: unknown }
				data: Partial<StoredJob> & { cursor?: unknown }
			}) => {
				if (!current || current.status !== 'RUNNING') return { count: 0 }
				if (where.OR) {
					const stale = Date.now() - current.heartbeatAt.getTime() > 90_000
					if (current.runnerToken !== null && !stale) return { count: 0 }
					current.runnerToken = data.runnerToken ?? null
					current.heartbeatAt = data.heartbeatAt ?? current.heartbeatAt
					return { count: 1 }
				}
				if (where.runnerToken !== current.runnerToken) return { count: 0 }
				const cursor = data.cursor === Prisma.DbNull ? null : data.cursor
				Object.assign(current, data, {
					cursor: cursor === undefined ? current.cursor : cursor,
				})
				return { count: 1 }
			}
		)
	})

	it('keeps importing pages after the caller returns', async () => {
		workflow
			.mockResolvedValueOnce(page(50, [1, 'next'], 3000))
			.mockResolvedValueOnce(page(50, null, 3000))
		const { startGhlImportJob } = await import('../ghl-import-job.service')

		const started = await startGhlImportJob('admin@example.test')

		expect(started).toMatchObject({ id: 1, status: 'RUNNING', processed: 0 })
		await vi.waitFor(() => expect(current?.status).toBe('COMPLETED'))
		expect(current).toMatchObject({
			createdCount: 100,
			processed: 100,
			total: 3000,
			pages: 2,
			cursor: null,
		})
		expect(workflow).toHaveBeenCalledTimes(2)
		expect(audit).toHaveBeenCalledWith(
			expect.objectContaining({
				action: 'LEAD_GHL_IMPORT_COMPLETED',
				email: 'admin@example.test',
			})
		)
	})

	it('does not start a second import while one is running', async () => {
		let release: (value: unknown) => void = () => undefined
		workflow.mockReturnValueOnce(
			new Promise((resolve) => {
				release = resolve
			})
		)
		const { startGhlImportJob } = await import('../ghl-import-job.service')
		const first = startGhlImportJob('admin@example.test')
		await vi.waitFor(() => expect(workflow).toHaveBeenCalledOnce())
		await startGhlImportJob('other@example.test')

		expect(db.ghlImportJob.create).toHaveBeenCalledOnce()
		release(page(10, null, 10))
		await first
		await vi.waitFor(() => expect(current?.status).toBe('COMPLETED'))
		expect(workflow).toHaveBeenCalledOnce()
	})

	it('resumes a running import after the heartbeat goes stale', async () => {
		current = {
			...blankJob(),
			runnerToken: 'old-runner',
			heartbeatAt: new Date(Date.now() - 120_000),
			cursor: [1, 'next'],
			pages: 1,
			createdCount: 50,
			processed: 50,
		}
		workflow.mockResolvedValueOnce(page(10, null, 60))
		const { getGhlImportJob } = await import('../ghl-import-job.service')

		await getGhlImportJob(1)

		await vi.waitFor(() => expect(current?.status).toBe('COMPLETED'))
		expect(workflow).toHaveBeenCalledWith(
			expect.objectContaining({ mode: 'import', cursor: [1, 'next'] })
		)
	})

	it('keeps the saved pages when a later page fails', async () => {
		current = blankJob()
		const { GhlSourceError: SourceError } = await import('../ghl-source')
		workflow
			.mockResolvedValueOnce(page(50, [1, 'next'], 3000))
			.mockRejectedValueOnce(
				new SourceError(
					'No fue posible completar la página de GHL en n8n.',
					502
				)
			)
		const { runGhlImportJob } = await import('../ghl-import-job.service')

		await runGhlImportJob(1)

		expect(current).toMatchObject({
			status: 'FAILED',
			createdCount: 50,
			pages: 1,
			error: 'No fue posible completar la página de GHL en n8n.',
		})
		expect(audit).toHaveBeenCalledWith(
			expect.objectContaining({ action: 'LEAD_GHL_IMPORT_FAILED' })
		)
	})
})
