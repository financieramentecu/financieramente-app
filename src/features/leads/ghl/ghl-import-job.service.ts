import 'server-only'

import { randomUUID } from 'node:crypto'
import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { AuditAction, logAuditEvent } from '@/features/auth/lib/audit-logger'
import {
	addImportPage,
	GHL_IMPORT_MAX_PAGES,
	type GhlImportTotals,
} from './ghl-import-progress'
import { runGhlImportWorkflow } from './ghl-import-n8n'
import { ghlCursorSchema, GhlSourceError } from './ghl-source'
import type { GhlImportCursor, GhlImportJobSnapshot } from './ghl-import.types'

const STALE_AFTER_MS = 90_000
const LOCK_KEY = 48248

type JobRow = {
	id: number
	status: 'RUNNING' | 'COMPLETED' | 'FAILED'
	actorEmail: string
	cursor: Prisma.JsonValue | null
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
}

const runners = new Set<number>()

function readCursor(
	value: Prisma.JsonValue | null
): GhlImportCursor | undefined {
	const parsed = ghlCursorSchema.safeParse(value)
	return parsed.success ? parsed.data : undefined
}

function toSnapshot(job: JobRow): GhlImportJobSnapshot {
	return {
		id: job.id,
		status: job.status,
		created: job.createdCount,
		updated: job.updatedCount,
		unchanged: job.unchangedCount,
		reviewCount: job.reviewCount,
		unmappedStages: job.unmappedStages,
		unmappedOwners: job.unmappedOwners,
		processed: job.processed,
		total: job.total,
		pages: job.pages,
		error: job.error,
	}
}

function totalsFrom(job: JobRow): GhlImportTotals {
	return {
		created: job.createdCount,
		updated: job.updatedCount,
		unchanged: job.unchangedCount,
		reviewCount: job.reviewCount,
		unmappedStages: job.unmappedStages,
		unmappedOwners: job.unmappedOwners,
		processed: job.processed,
		total: job.total,
	}
}

function isStale(job: JobRow): boolean {
	return Date.now() - job.heartbeatAt.getTime() > STALE_AFTER_MS
}

function schedule(jobId: number) {
	if (runners.has(jobId)) return
	runners.add(jobId)
	void runGhlImportJob(jobId)
		.catch((error: unknown) => {
			console.error(error)
		})
		.finally(() => runners.delete(jobId))
}

async function claim(jobId: number, token: string): Promise<boolean> {
	const claimed = await prisma.ghlImportJob.updateMany({
		where: {
			id: jobId,
			status: 'RUNNING',
			OR: [
				{ runnerToken: null },
				{ heartbeatAt: { lt: new Date(Date.now() - STALE_AFTER_MS) } },
			],
		},
		data: { runnerToken: token, heartbeatAt: new Date() },
	})
	return claimed.count === 1
}

async function failJob(
	jobId: number,
	token: string,
	actorEmail: string,
	message: string
) {
	const saved = await prisma.ghlImportJob.updateMany({
		where: { id: jobId, runnerToken: token, status: 'RUNNING' },
		data: {
			status: 'FAILED',
			error: message.slice(0, 300),
			finishedAt: new Date(),
			heartbeatAt: new Date(),
			runnerToken: null,
		},
	})
	if (saved.count !== 1) return
	await logAuditEvent({
		action: AuditAction.LEAD_GHL_IMPORT_FAILED,
		email: actorEmail,
		details: message,
	})
}

/**
 * Walks every GHL page on the server. Closing the CRM does not stop it.
 * A crashed process leaves the row RUNNING; the next status read resumes it.
 */
export async function runGhlImportJob(jobId: number): Promise<void> {
	const token = randomUUID()
	if (!(await claim(jobId, token))) return
	const job = await prisma.ghlImportJob.findUnique({ where: { id: jobId } })
	if (!job || job.status !== 'RUNNING') return

	let cursor = readCursor(job.cursor)
	let totals = totalsFrom(job)
	try {
		for (
			let pageIndex = job.pages;
			pageIndex < GHL_IMPORT_MAX_PAGES;
			pageIndex++
		) {
			const beat = await prisma.ghlImportJob.updateMany({
				where: { id: jobId, runnerToken: token, status: 'RUNNING' },
				data: { heartbeatAt: new Date() },
			})
			if (beat.count !== 1) return

			const page = await runGhlImportWorkflow({
				mode: 'import',
				cursor,
				actorEmail: job.actorEmail,
			})
			totals = addImportPage(totals, page)
			const finished = page.nextCursor === null
			const saved = await prisma.ghlImportJob.updateMany({
				where: { id: jobId, runnerToken: token, status: 'RUNNING' },
				data: {
					createdCount: totals.created,
					updatedCount: totals.updated,
					unchangedCount: totals.unchanged,
					reviewCount: totals.reviewCount,
					unmappedStages: totals.unmappedStages,
					unmappedOwners: totals.unmappedOwners,
					processed: totals.processed,
					total: totals.total,
					pages: pageIndex + 1,
					cursor: page.nextCursor ?? Prisma.DbNull,
					heartbeatAt: new Date(),
					...(finished
						? {
								status: 'COMPLETED',
								finishedAt: new Date(),
								runnerToken: null,
								error: null,
							}
						: {}),
				},
			})
			if (saved.count !== 1) return
			if (finished) {
				await logAuditEvent({
					action: AuditAction.LEAD_GHL_IMPORT_COMPLETED,
					email: job.actorEmail,
					details: `Importación GHL en segundo plano: ${totals.created} creadas, ${totals.updated} actualizadas, ${totals.reviewCount} por revisar`,
				})
				return
			}
			cursor = page.nextCursor ?? undefined
		}
		await failJob(
			jobId,
			token,
			job.actorEmail,
			'La importación superó el máximo de páginas. Las páginas ya guardadas se conservan.'
		)
	} catch (error) {
		const message =
			error instanceof GhlSourceError
				? error.message
				: 'No fue posible completar la importación de GHL. Las páginas ya guardadas se conservan.'
		await failJob(jobId, token, job.actorEmail, message)
	}
}

export async function startGhlImportJob(
	actorEmail: string
): Promise<GhlImportJobSnapshot> {
	const outcome = await prisma.$transaction(async (tx) => {
		await tx.$executeRaw`SELECT pg_advisory_xact_lock(${LOCK_KEY})`
		const running = await tx.ghlImportJob.findFirst({
			where: { status: 'RUNNING' },
			orderBy: { id: 'desc' },
		})
		if (running) return { job: running, created: false }
		const job = await tx.ghlImportJob.create({
			data: {
				actorEmail,
				status: 'RUNNING',
				heartbeatAt: new Date(),
			},
		})
		return { job, created: true }
	})

	if (outcome.created) {
		await logAuditEvent({
			action: AuditAction.LEAD_GHL_IMPORT_REQUESTED,
			email: actorEmail,
			details: 'Inició la importación de oportunidades de GHL en segundo plano',
		})
	}
	if (outcome.created || isStale(outcome.job) || !outcome.job.runnerToken) {
		schedule(outcome.job.id)
	}
	return toSnapshot(outcome.job)
}

export async function getGhlImportJob(
	id?: number
): Promise<GhlImportJobSnapshot | null> {
	if (id !== undefined) {
		const job = await prisma.ghlImportJob.findUnique({ where: { id } })
		if (job?.status === 'RUNNING' && (isStale(job) || !job.runnerToken)) {
			schedule(job.id)
		}
		return job ? toSnapshot(job) : null
	}

	const running = await prisma.ghlImportJob.findFirst({
		where: { status: 'RUNNING' },
		orderBy: { id: 'desc' },
	})
	if (!running) return null
	if (isStale(running) || !running.runnerToken) schedule(running.id)
	return toSnapshot(running)
}
