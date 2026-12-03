'use client'

import { useRef, useState } from 'react'
import { Button } from '@/features/shared/ui/button'
import { ConfirmActionDialog } from '@/features/shared/ui/confirm-action-dialog'
import type { ApiResponse } from '@/features/shared/types/api-response.types'
import type { AsyncState } from '@/features/shared/types/async-state.types'
import type { GhlImportCursor, GhlImportPageResult } from './ghl-import.types'

const blankResult: GhlImportPageResult = {
	created: 0,
	updated: 0,
	unchanged: 0,
	review: [],
	unmappedStages: 0,
	unmappedOwners: 0,
	total: 0,
	nextCursor: null,
}

async function requestPage(
	mode: 'preview' | 'import',
	cursor?: GhlImportCursor
) {
	const response = await fetch('/api/leads/ghl-import', {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify({ mode, cursor }),
	})
	const body: ApiResponse<GhlImportPageResult> = await response.json()
	if (!response.ok || !body.data) {
		throw new Error(
			'error' in body ? body.error : 'No fue posible consultar GHL'
		)
	}
	return body.data
}

export function GhlImportButton({ onUpdated }: { onUpdated: () => void }) {
	const [state, setState] = useState<AsyncState<GhlImportPageResult>>({
		status: 'idle',
		data: undefined,
		error: '',
	})
	const [phase, setPhase] = useState<'preview' | 'import'>('preview')
	const inFlight = useRef(false)

	async function run(mode: 'preview' | 'import') {
		if (inFlight.current) return
		inFlight.current = true
		setPhase(mode)
		setState({ status: 'loading', data: undefined, error: '' })
		let progress = { ...blankResult }
		let importStarted = false
		try {
			let cursor: GhlImportCursor | undefined
			for (let pageNumber = 0; pageNumber < 500; pageNumber++) {
				if (mode === 'import') importStarted = true
				const page = await requestPage(mode, cursor)
				progress = {
					created: progress.created + page.created,
					updated: progress.updated + page.updated,
					unchanged: progress.unchanged + page.unchanged,
					review: [...progress.review, ...page.review],
					unmappedStages: progress.unmappedStages + page.unmappedStages,
					unmappedOwners: progress.unmappedOwners + page.unmappedOwners,
					total: page.total || progress.total,
					nextCursor: page.nextCursor,
				}
				if (mode === 'preview' || !page.nextCursor) break
				cursor = page.nextCursor
			}
			if (mode === 'import' && progress.nextCursor) {
				throw new Error(
					'La importación alcanzó el límite de páginas. Consulta al equipo de soporte.'
				)
			}
			setState({ status: 'success', data: progress, error: '' })
		} catch (error) {
			const message =
				error instanceof Error ? error.message : 'No fue posible consultar GHL'
			setState({
				status: 'error',
				data: undefined,
				error: importStarted
					? `${message} Lectura interrumpida después de ${progress.created} nuevas y ${progress.updated} actualizadas.`
					: message,
			})
		} finally {
			inFlight.current = false
			if (importStarted) onUpdated()
		}
	}

	const preview =
		phase === 'preview' && state.status === 'success' ? state.data : null
	const summary =
		phase === 'import' && state.status === 'success' ? state.data : null

	return (
		<div className="space-y-1">
			<Button
				type="button"
				variant="outline"
				size="sm"
				disabled={state.status === 'loading'}
				onClick={() => void run('preview')}
			>
				{state.status === 'loading'
					? phase === 'preview'
						? 'Consultando GHL…'
						: 'Importando desde GHL…'
					: 'Actualizar desde GHL'}
			</Button>
			<ConfirmActionDialog
				open={preview !== null}
				title="Actualizar oportunidades abiertas desde GHL"
				description={
					preview
						? `Primera página: ${preview.created} nuevas, ${preview.updated} actualizaciones y ${preview.review.length} por revisar. Etapas sin mapeo: ${preview.unmappedStages}. Asesores sin mapeo: ${preview.unmappedOwners}. La confirmación procesa las oportunidades abiertas de la subcuenta configurada.`
						: ''
				}
				confirmLabel="Importar oportunidades"
				onConfirm={() => void run('import')}
				onCancel={() =>
					setState({ status: 'idle', data: undefined, error: '' })
				}
			/>
			{state.status === 'error' ? (
				<p className="text-sm text-destructive" role="alert">
					{state.error}
				</p>
			) : null}
			{summary ? (
				<div className="text-sm text-muted-foreground" role="status">
					<p>
						{summary.created} nuevas, {summary.updated} actualizadas,{' '}
						{summary.unchanged} sin cambios y {summary.review.length} por
						revisar.
					</p>
					{summary.unmappedStages > 0 || summary.unmappedOwners > 0 ? (
						<p>
							{summary.unmappedStages} etapas y {summary.unmappedOwners}{' '}
							asesores sin mapeo.
						</p>
					) : null}
					{summary.review.length > 0 ? (
						<details>
							<summary>Ver oportunidades por revisar</summary>
							<ul className="max-h-48 list-disc overflow-auto pl-4">
								{summary.review.map((item, index) => (
									<li key={`${item.opportunityId}-${index}`}>
										{item.opportunityId} · {item.reason}
									</li>
								))}
							</ul>
						</details>
					) : null}
				</div>
			) : null}
		</div>
	)
}
