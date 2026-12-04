'use client'

import { useEffect, useRef, useState } from 'react'
import { Button } from '@/features/shared/ui/button'
import { ConfirmActionDialog } from '@/features/shared/ui/confirm-action-dialog'
import { Progress } from '@/features/shared/ui/progress'
import type { ApiResponse } from '@/features/shared/types/api-response.types'
import type { AsyncState } from '@/features/shared/types/async-state.types'
import {
	formatImportCount,
	importProgressPercent,
} from './ghl-import-progress'
import type {
	GhlImportJobSnapshot,
	GhlImportPageResult,
} from './ghl-import.types'

interface JobResponse {
	job: GhlImportJobSnapshot | null
}

async function readJson<T>(response: Response, fallback: string): Promise<T> {
	const body: ApiResponse<T> = await response.json()
	if (!response.ok || body.data === null || body.data === undefined) {
		throw new Error('error' in body ? body.error : fallback)
	}
	return body.data
}

async function requestPreview() {
	const response = await fetch('/api/leads/ghl-import', {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify({ mode: 'preview' }),
	})
	return readJson<GhlImportPageResult>(response, 'No fue posible consultar GHL')
}

async function startJob() {
	const response = await fetch('/api/leads/ghl-import/jobs', { method: 'POST' })
	const data = await readJson<JobResponse>(
		response,
		'No fue posible iniciar la importación'
	)
	if (!data.job) throw new Error('No fue posible iniciar la importación')
	return data.job
}

async function readJob(id?: number) {
	const url =
		id === undefined
			? '/api/leads/ghl-import/jobs'
			: `/api/leads/ghl-import/jobs?id=${id}`
	const response = await fetch(url)
	const data = await readJson<JobResponse>(
		response,
		'No fue posible consultar el avance'
	)
	return data.job
}

export function GhlImportButton({ onUpdated }: { onUpdated: () => void }) {
	const [previewState, setPreviewState] = useState<
		AsyncState<GhlImportPageResult>
	>({ status: 'idle', data: undefined, error: '' })
	const [job, setJob] = useState<GhlImportJobSnapshot | null>(null)
	const [hiddenId, setHiddenId] = useState<number | null>(null)
	const [pollError, setPollError] = useState('')
	const [generation, setGeneration] = useState(0)
	const onUpdatedRef = useRef(onUpdated)
	onUpdatedRef.current = onUpdated
	const running = job?.status === 'RUNNING'

	useEffect(() => {
		let stop = false
		let timer = 0
		const watch = async () => {
			try {
				const snapshot = await readJob(job?.id)
				if (stop) return
				setPollError('')
				if (!snapshot) return
				setJob(snapshot)
				if (snapshot.status === 'RUNNING') {
					timer = window.setTimeout(() => void watch(), 2000)
					return
				}
				onUpdatedRef.current()
			} catch (error) {
				if (stop) return
				setPollError(
					error instanceof Error
						? error.message
						: 'No fue posible consultar el avance'
				)
				if (job?.status === 'RUNNING') {
					timer = window.setTimeout(() => void watch(), 2000)
				}
			}
		}
		void watch()
		return () => {
			stop = true
			window.clearTimeout(timer)
		}
	}, [generation, job?.id])

	async function preview() {
		if (previewState.status === 'loading' || running) return
		setPreviewState({ status: 'loading', data: undefined, error: '' })
		try {
			const page = await requestPreview()
			setPreviewState({ status: 'success', data: page, error: '' })
		} catch (error) {
			setPreviewState({
				status: 'error',
				data: undefined,
				error:
					error instanceof Error
						? error.message
						: 'No fue posible consultar GHL',
			})
		}
	}

	async function confirmImport() {
		setPreviewState({ status: 'idle', data: undefined, error: '' })
		try {
			const started = await startJob()
			setHiddenId(null)
			setJob(started)
			setGeneration((value) => value + 1)
		} catch (error) {
			setPreviewState({
				status: 'error',
				data: undefined,
				error:
					error instanceof Error
						? error.message
						: 'No fue posible iniciar la importación',
			})
		}
	}

	const previewPage =
		previewState.status === 'success' ? previewState.data : null
	const visible = job !== null && job.id !== hiddenId
	const percent = job
		? importProgressPercent(job.status, job.processed, job.total)
		: 0

	return (
		<div className="flex w-full max-w-sm flex-col items-stretch gap-2">
			<Button
				type="button"
				variant="outline"
				size="sm"
				className="self-end"
				disabled={previewState.status === 'loading' || running}
				onClick={() => void preview()}
			>
				{previewState.status === 'loading'
					? 'Consultando GHL…'
					: running
						? 'Importando desde GHL…'
						: 'Actualizar desde GHL'}
			</Button>
			<ConfirmActionDialog
				open={previewPage !== null}
				title="Actualizar oportunidades abiertas desde GHL"
				description={
					previewPage
						? `Primera página: ${previewPage.created} nuevas, ${previewPage.updated} actualizaciones y ${previewPage.review.length} por revisar. Etapas sin mapeo: ${previewPage.unmappedStages}. Asesores sin mapeo: ${previewPage.unmappedOwners}. La confirmación procesa las oportunidades abiertas en segundo plano: puedes cerrar el Pipeline y el proceso sigue.`
						: ''
				}
				confirmLabel="Importar oportunidades"
				onConfirm={() => void confirmImport()}
				onCancel={() =>
					setPreviewState({ status: 'idle', data: undefined, error: '' })
				}
			/>
			{previewState.status === 'error' ? (
				<p className="text-sm text-destructive" role="alert">
					{previewState.error}
				</p>
			) : null}
			{visible && job ? (
				<div className="space-y-2 rounded-md border bg-card p-3 text-sm">
					<div className="flex items-start justify-between gap-2">
						<p className="font-medium">
							{job.status === 'RUNNING'
								? 'Importando oportunidades de GHL'
								: job.status === 'COMPLETED'
									? 'Importación de GHL terminada'
									: 'Importación de GHL interrumpida'}
						</p>
						<Button
							type="button"
							variant="ghost"
							size="sm"
							onClick={() => setHiddenId(job.id)}
						>
							Ocultar
						</Button>
					</div>
					<Progress
						value={percent}
						aria-label="Avance de la importación desde GHL"
					/>
					<p className="text-muted-foreground" role="status">
						{job.total > 0
							? `${formatImportCount(job.processed)} de ${formatImportCount(job.total)} oportunidades`
							: 'Preparando la importación…'}
					</p>
					{job.status === 'RUNNING' ? (
						<p className="text-muted-foreground">
							Puedes cerrar el Pipeline. La importación continúa y esta barra
							vuelve a aparecer al entrar.
						</p>
					) : (
						<p>
							{job.created} nuevas, {job.updated} actualizadas, {job.unchanged}{' '}
							sin cambios y {job.reviewCount} por revisar.
						</p>
					)}
					{job.error ? (
						<p className="text-destructive" role="alert">
							{job.error}
						</p>
					) : null}
					{pollError ? (
						<p className="text-destructive" role="alert">
							{pollError}
						</p>
					) : null}
				</div>
			) : null}
		</div>
	)
}
