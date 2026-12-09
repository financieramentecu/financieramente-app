'use client'

import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/features/shared/ui/button'
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
	DialogTrigger,
} from '@/features/shared/ui/dialog'
import { SingleSelect } from '@/features/shared/ui/single-select'
import type { MultiSelectOption } from '@/features/shared/ui/multi-select'
import type { AsyncState } from '@/features/shared/types/async-state.types'
import type { HierarchyAdvisor } from '@/features/leads/types/hierarchy-advisor.types'
import { readApiData } from '@/features/leads/table/lead-table-api'
import type { listReassignmentLeads } from '@/features/leads/services/bulk-lead-reassignment.service'

const endpoint = '/api/crm/lead-reassignment'
type Portfolio = Awaited<ReturnType<typeof listReassignmentLeads>>

export function BulkLeadReassignment({
	onReassigned,
}: {
	onReassigned: () => void
}) {
	const [advisors, setAdvisors] = useState<AsyncState<HierarchyAdvisor[]>>({
		status: 'loading',
		data: undefined,
		error: '',
	})
	const [advisorRevision, setAdvisorRevision] = useState(0)
	const options = (advisors.data ?? []).map(({ idUser, name }) => ({
		value: String(idUser),
		label: name,
	}))
	const [open, setOpen] = useState(false)
	const [source, setSource] = useState('')
	const [transfer, setTransfer] = useState<AsyncState<{ count: number }>>({
		status: 'idle',
		data: undefined,
		error: '',
	})
	const busy = transfer.status === 'loading'

	useEffect(() => {
		const controller = new AbortController()
		fetch(endpoint, { signal: controller.signal })
			.then((response) => {
				if ([401, 403, 404].includes(response.status)) return []
				return readApiData<HierarchyAdvisor[]>(
					response,
					'No fue posible cargar los Money Strategies.'
				)
			})
			.then((data) => {
				if (!controller.signal.aborted)
					setAdvisors({ status: 'success', data, error: '' })
			})
			.catch(() => {
				if (!controller.signal.aborted) {
					setAdvisors({
						status: 'error',
						data: undefined,
						error: 'No fue posible cargar los Money Strategies.',
					})
				}
			})
		return () => controller.abort()
	}, [advisorRevision])

	function setDialogOpen(next: boolean) {
		if (busy) return
		setOpen(next)
		setSource('')
		setTransfer({ status: 'idle', data: undefined, error: '' })
	}

	async function transferPortfolio(
		target: string,
		expectedTotal: number,
		selectedLeadIds?: number[]
	) {
		setTransfer({ status: 'loading', data: undefined, error: '' })
		try {
			const result = await readApiData<{ count: number }>(
				await fetch(endpoint, {
					method: 'POST',
					headers: { 'Content-Type': 'application/json' },
					body: JSON.stringify({
						sourceId: Number(source),
						targetId: Number(target),
						expectedTotal,
						selectedLeadIds,
					}),
				}),
				'No fue posible reasignar la cartera.'
			)
			setTransfer({ status: 'success', data: result, error: '' })
			setOpen(false)
			setSource('')
			toast.success(
				`Leads reasignados: ${result.count.toLocaleString('es-CO')}`
			)
			onReassigned()
		} catch (error) {
			setTransfer({
				status: 'error',
				data: undefined,
				error:
					error instanceof Error
						? error.message
						: 'No fue posible reasignar la cartera.',
			})
		}
	}

	if (advisors.status === 'error') {
		return (
			<Button
				size="sm"
				variant="outline"
				title={advisors.error}
				onClick={() => {
					setAdvisors({ status: 'loading', data: undefined, error: '' })
					setAdvisorRevision((value) => value + 1)
				}}
			>
				Reintentar cargar carteras
			</Button>
		)
	}
	if (options.length === 0) return null

	return (
		<Dialog open={open} onOpenChange={setDialogOpen}>
			<DialogTrigger asChild>
				<Button size="sm" variant="outline">
					Reasignar cartera
				</Button>
			</DialogTrigger>
			<DialogContent className="sm:max-w-xl">
				<DialogHeader>
					<DialogTitle>Reasignar cartera de leads</DialogTitle>
					<DialogDescription>
						Selecciona leads activos de un Money Strategy para reasignarlos
						individualmente o en conjunto.
					</DialogDescription>
				</DialogHeader>
				<SingleSelect
					ariaLabel="Money Strategy de origen"
					searchLabel="Buscar Money Strategy de origen"
					placeholder="Seleccionar Money Strategy de origen"
					options={options}
					value={source}
					disabled={busy}
					onChange={(value) => {
						setSource(value)
						setTransfer({ status: 'idle', data: undefined, error: '' })
					}}
				/>
				{open && source && (
					<PortfolioPreview
						key={source}
						source={source}
						options={options.filter(({ value }) => value !== source)}
						busy={busy}
						error={transfer.error}
						onReload={() =>
							setTransfer({ status: 'idle', data: undefined, error: '' })
						}
						onTransfer={transferPortfolio}
					/>
				)}
			</DialogContent>
		</Dialog>
	)
}

function PortfolioPreview({
	source,
	options,
	busy,
	error,
	onReload,
	onTransfer,
}: {
	source: string
	options: MultiSelectOption[]
	busy: boolean
	error: string
	onReload: () => void
	onTransfer: (
		target: string,
		total: number,
		selectedLeadIds?: number[]
	) => Promise<void>
}) {
	const [target, setTarget] = useState('')
	const [allSelected, setAllSelected] = useState(false)
	const [selectedLeadIds, setSelectedLeadIds] = useState<number[]>([])
	const [page, setPage] = useState(1)
	const [revision, setRevision] = useState(0)
	const [state, setState] = useState<AsyncState<Portfolio>>({
		status: 'loading',
		data: undefined,
		error: '',
	})

	useEffect(() => {
		const controller = new AbortController()
		fetch(`${endpoint}?sourceId=${source}&page=${page}`, {
			signal: controller.signal,
		})
			.then((response) =>
				readApiData<Portfolio>(response, 'No fue posible cargar los leads.')
			)
			.then((data) => {
				if (!controller.signal.aborted)
					setState({ status: 'success', data, error: '' })
			})
			.catch((cause: Error) => {
				if (!controller.signal.aborted)
					setState({ status: 'error', data: undefined, error: cause.message })
			})
		return () => controller.abort()
	}, [source, page, revision])

	function loadPage(next: number) {
		setState({ status: 'loading', data: undefined, error: '' })
		setPage(next)
		setRevision((value) => value + 1)
	}

	const portfolio = state.data
	const total = portfolio?.total ?? 0
	const selectedCount = allSelected ? total : selectedLeadIds.length

	return (
		<div className="space-y-4">
			{state.status === 'loading' && <p role="status">Cargando leads…</p>}
			{state.status === 'error' && <p role="alert">{state.error}</p>}
			{portfolio && (
				<>
					<p className="text-sm font-medium">
						{total.toLocaleString('es-CO')} leads activos
					</p>
					{total > 0 && (
						<div className="flex flex-wrap items-center justify-between gap-2 text-sm">
							<label className="flex items-center gap-2">
								<input
									type="checkbox"
									checked={allSelected}
									disabled={busy}
									onChange={(event) => {
										setAllSelected(event.target.checked)
										setSelectedLeadIds([])
									}}
								/>
								Seleccionar todos los leads de la cartera
							</label>
							<span role="status">
								{selectedCount.toLocaleString('es-CO')} seleccionados
							</span>
						</div>
					)}
					{portfolio.items.length > 0 && (
						<ul
							className="max-h-52 divide-y overflow-y-auto rounded-md border text-sm"
							aria-label="Leads asignados"
						>
							{portfolio.items.map((lead) => (
								<li key={lead.idLead}>
									<label className="flex items-start gap-3 px-3 py-2">
										<input
											type="checkbox"
											className="mt-0.5"
											checked={
												allSelected || selectedLeadIds.includes(lead.idLead)
											}
											disabled={busy || allSelected}
											onChange={(event) => {
												const checked = event.target.checked
												setSelectedLeadIds((ids) =>
													checked
														? [...ids, lead.idLead]
														: ids.filter((id) => id !== lead.idLead)
												)
											}}
										/>
										<span className="min-w-0">
											{[lead.name, lead.lastName].filter(Boolean).join(' ') ||
												`Lead #${lead.idLead}`}
											{lead.email && (
												<span className="block break-all text-muted-foreground">
													{lead.email}
												</span>
											)}
										</span>
									</label>
								</li>
							))}
						</ul>
					)}
					{(page > 1 || total > portfolio.pageSize) && (
						<div className="flex items-center justify-between gap-2 text-sm">
							<Button
								size="sm"
								variant="outline"
								disabled={busy || page === 1}
								onClick={() => loadPage(page - 1)}
							>
								Anterior
							</Button>
							<span>Página {page}</span>
							<Button
								size="sm"
								variant="outline"
								disabled={busy || page * portfolio.pageSize >= total}
								onClick={() => loadPage(page + 1)}
							>
								Siguiente
							</Button>
						</div>
					)}
				</>
			)}
			{total > 0 && (
				<SingleSelect
					ariaLabel="Money Strategy de destino"
					searchLabel="Buscar Money Strategy de destino"
					placeholder="Seleccionar Money Strategy de destino"
					options={options}
					value={target}
					onChange={setTarget}
					disabled={busy}
				/>
			)}
			{error && (
				<p className="text-sm text-destructive" role="alert">
					{error}
				</p>
			)}
			<DialogFooter>
				<Button
					variant="outline"
					disabled={busy}
					onClick={() => {
						onReload()
						setAllSelected(false)
						setSelectedLeadIds([])
						loadPage(1)
					}}
				>
					Recargar
				</Button>
				<Button
					disabled={busy || !target || !portfolio || selectedCount === 0}
					onClick={() =>
						void onTransfer(
							target,
							selectedCount,
							allSelected ? undefined : selectedLeadIds
						)
					}
				>
					{busy
						? 'Reasignando…'
						: `Reasignar ${selectedCount.toLocaleString('es-CO')} ${selectedCount === 1 ? 'lead' : 'leads'}`}
				</Button>
			</DialogFooter>
		</div>
	)
}
