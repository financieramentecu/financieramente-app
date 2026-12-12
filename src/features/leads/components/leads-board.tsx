'use client'

import { useRef, useState } from 'react'
import { CreateLeadDialog } from '@/features/leads/components/create-lead-dialog'
import { ChevronDown, RefreshCw } from 'lucide-react'
import {
	DndContext,
	DragOverlay,
	MouseSensor,
	TouchSensor,
	closestCorners,
	pointerWithin,
	useSensor,
	useSensors,
	type CollisionDetection,
	type DragEndEvent,
	type DragStartEvent,
} from '@dnd-kit/core'
import { toast } from 'sonner'
import { useLeadsBoard } from '@/features/leads/hooks/use-leads-board'
import { LeadBoardColumn } from '@/features/leads/components/lead-board-column'
import { LeadFunnelColumnSkeleton } from '@/features/leads/components/lead-funnel-column-skeleton'
import { CrmLeadDetailSheet } from '@/features/leads/components/crm-lead-detail-sheet'
import { useLeadDetailSheet } from '@/features/leads/hooks/use-lead-detail-sheet'
import { CrmSummaryCards } from '@/features/leads/analytics/crm-summary-cards'
import { LeadsBoardFilters } from '@/features/leads/components/leads-board-filters'
import { useLeadOriginOptions } from '@/features/leads/hooks/use-lead-origin-options'
import { getDefaultLeadBoardFilters } from '@/features/leads/lib/lead-board-filters'
import { parsePrefixedId } from '@/features/leads/lib/parse-board-drag-id'
import {
	moveLeadOnBoard,
	restoreLeadIfStillInColumn,
} from '@/features/leads/lib/move-lead-on-board'
import {
	CRM_HIERARCHY_EMPTY_MESSAGE,
	useCrmHierarchyFilter,
} from '@/features/leads/components/crm-hierarchy-shell'
import { GhlImportButton } from '@/features/leads/ghl/ghl-import-button'
import { Button } from '@/features/shared/ui/button'
import { cn } from '@/lib/utils'
import { useFeatureFlag } from '@/features/shared/hooks/use-feature-flag'
import { LeadCard } from '@/features/leads/components/lead-card'
import type { LeadCard as LeadCardType } from '@/features/leads/types/lead.types'

/** Prefer the column under the pointer so a card can cross into the next stage. */
const kanbanCollision: CollisionDetection = (args) => {
	const hits = pointerWithin(args)
	return hits.length > 0 ? hits : closestCorners(args)
}

/**
 * Leads Kanban. Cards move between columns with drag and drop; the stage
 * change is stored as a manual action of the signed-in user.
 */
export function LeadsBoard({
	canMove = true,
	canImportGhl = false,
	onGhlImported,
}: {
	canMove?: boolean
	canImportGhl?: boolean
	onGhlImported?: () => void
}) {
	const { enabled: reportsEnabled } = useFeatureFlag('crm_reports')
	const hierarchy = useCrmHierarchyFilter()
	const [filters, setFilters] = useState(getDefaultLeadBoardFilters())
	const [creationRevision, setCreationRevision] = useState(0)
	const [summaryRevision, setSummaryRevision] = useState(0)
	const origins = useLeadOriginOptions(creationRevision)
	const scopedFilters = {
		...filters,
		ownerIds: [],
		excludedOwnerIds: hierarchy.excludedOwnerIds,
	}
	const { state, refetch, updateColumns } = useLeadsBoard(
		scopedFilters,
		!hierarchy.ready || hierarchy.noneSelected
	)
	const isRefreshing = state.status === 'loading'
	const sheet = useLeadDetailSheet()
	const [draggingLead, setDraggingLead] = useState<LeadCardType | null>(null)
	const skipClick = useRef(false)
	const sensors = useSensors(
		useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
		useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 8 } })
	)

	function refreshPipeline() {
		refetch()
		setSummaryRevision((value) => value + 1)
	}

	function handleLeadDeleted() {
		sheet.setOpen(false)
		refreshPipeline()
	}

	function handleOwnerAssigned(owner: {
		idUser: number
		ownerName: string
		assignedLeadIds?: number[]
	}) {
		const idLead = sheet.lead?.idLead
		sheet.patchLead(owner)
		const ids = new Set(
			owner.assignedLeadIds ?? (idLead == null ? [] : [idLead])
		)
		if (ids.size === 0) return
		updateColumns((columns) =>
			columns.map((column) => ({
				...column,
				leads: column.leads.map((card) =>
					ids.has(card.idLead)
						? { ...card, idUser: owner.idUser, ownerName: owner.ownerName }
						: card
				),
			}))
		)
		refreshPipeline()
	}

	function handleDragStart(event: DragStartEvent) {
		skipClick.current = true
		const idLead = parsePrefixedId(event.active.id, 'lead:')
		if (!idLead || state.status !== 'success') return
		const lead = state.data
			.flatMap((column) => column.leads)
			.find((item) => item.idLead === idLead)
		setDraggingLead(lead ?? null)
	}

	function finishDrag() {
		setDraggingLead(null)
		window.setTimeout(() => {
			skipClick.current = false
		}, 0)
	}

	function openLead(idLead: number) {
		if (skipClick.current) return
		void sheet.openLead(idLead)
	}

	async function handleDragEnd(event: DragEndEvent) {
		finishDrag()
		const idLead = parsePrefixedId(event.active.id, 'lead:')
		const toColumn = parsePrefixedId(event.over?.id, 'column:')
		if (!idLead || !toColumn || state.status !== 'success') return
		const fromColumn = state.data.find((column) =>
			column.leads.some((lead) => lead.idLead === idLead)
		)
		const next = moveLeadOnBoard(state.data, idLead, toColumn)
		if (!fromColumn || !next) return
		const homeColumnId = fromColumn.idLeadFunnelColumn
		updateColumns(() => next)

		try {
			const response = await fetch(`/api/leads/${idLead}/stage`, {
				method: 'PATCH',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ idLeadFunnelColumn: toColumn }),
			})
			if (!response.ok) {
				const body = (await response.json()) as { error?: string }
				updateColumns((columns) =>
					restoreLeadIfStillInColumn(columns, idLead, toColumn, homeColumnId)
				)
				toast.error('No se guardó el cambio de etapa', {
					description: body.error ?? 'No fue posible mover el lead.',
				})
				return
			}
			toast.success('Etapa actualizada')
		} catch {
			updateColumns((columns) =>
				restoreLeadIfStillInColumn(columns, idLead, toColumn, homeColumnId)
			)
			toast.error('No se guardó el cambio de etapa', {
				description: 'No fue posible mover el lead.',
			})
		}
	}

	return (
		<div
			role="region"
			aria-label="Tablero del pipeline"
			tabIndex={0}
			className="flex h-full min-h-0 flex-col gap-3 overflow-auto rounded-lg focus-visible:outline-2 focus-visible:-outline-offset-2 [scrollbar-width:thin] [scrollbar-color:hsl(var(--muted-foreground))_hsl(var(--muted))] [&::-webkit-scrollbar]:size-3 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-muted-foreground/60 [&::-webkit-scrollbar-track]:bg-muted"
			onKeyDown={(event) => {
				if (event.target !== event.currentTarget) return
				if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
				const columns = event.currentTarget.querySelector('[data-pipeline-columns]')
				const first = columns?.firstElementChild
				const second = first?.nextElementSibling
				if (!first || !second) return
				const step = second.getBoundingClientRect().left - first.getBoundingClientRect().left
				event.preventDefault()
				event.currentTarget.scrollBy({
					left: event.key === 'ArrowLeft' ? -step : step,
				})
			}}
		>
			<div className="sticky left-0 w-full shrink-0 space-y-3">
				<div className="flex flex-wrap items-end justify-between gap-3">
					<LeadsBoardFilters
						value={scopedFilters}
						origins={origins}
						onChange={setFilters}
					/>
					<div className="ml-3 flex flex-wrap items-center gap-2">
						{canImportGhl ? (
							<GhlImportButton
								onUpdated={() => {
									setCreationRevision((value) => value + 1)
									refreshPipeline()
									onGhlImported?.()
								}}
							/>
						) : null}
						{canMove ? (
							<CreateLeadDialog
								onCreated={() => {
									setCreationRevision((value) => value + 1)
									refreshPipeline()
									toast.success('Lead creado')
								}}
							/>
						) : null}
						<Button
							variant="outline"
							size="sm"
							onClick={refreshPipeline}
							disabled={
								isRefreshing || !hierarchy.ready || hierarchy.noneSelected
							}
							aria-label="Actualizar tablero de leads"
						>
							<RefreshCw
								className={cn('size-4', isRefreshing && 'animate-spin')}
								aria-hidden
							/>
							Actualizar
						</Button>
					</div>
				</div>
				<details
					open
					hidden={!reportsEnabled || !hierarchy.ready || hierarchy.noneSelected}
					className="group"
				>
					<summary className="flex w-fit cursor-pointer list-none items-center gap-1 rounded-sm text-sm font-medium focus-visible:outline-2 [&::-webkit-details-marker]:hidden">
						<ChevronDown className="size-4 group-open:rotate-180" aria-hidden />
						Resumen CRM
					</summary>
					<div className="mt-2">
						<CrmSummaryCards
							enabled={reportsEnabled}
							paused={!hierarchy.ready || hierarchy.noneSelected}
							filters={scopedFilters}
							refreshKey={summaryRevision}
							onAssociatedOnlyChange={(associatedOnly) =>
								setFilters((current) => ({ ...current, associatedOnly }))
							}
						/>
					</div>
				</details>
			</div>
			{hierarchy.noneSelected ? (
				<p className="text-sm text-muted-foreground">
					{CRM_HIERARCHY_EMPTY_MESSAGE}
				</p>
			) : (
				<>
					{(state.status === 'loading' || state.status === 'idle') && (
						<div className="flex w-max shrink-0 gap-4">
							{Array.from({ length: 4 }).map((_, index) => (
								<LeadFunnelColumnSkeleton key={index} />
							))}
						</div>
					)}
					{state.status === 'error' && (
						<p className="rounded-md border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive">
							{state.error}
						</p>
					)}
					{state.status === 'success' && (
						<DndContext
							sensors={sensors}
							collisionDetection={kanbanCollision}
							onDragStart={handleDragStart}
							onDragCancel={finishDrag}
							onDragEnd={(event) => void handleDragEnd(event)}
						>
							<div data-pipeline-columns className="flex min-h-48 w-max grow shrink-0 gap-4">
								{state.data.map((column) => (
									<LeadBoardColumn
										key={column.idLeadFunnelColumn}
										column={column}
										onLeadClick={openLead}
										movable={canMove}
									/>
								))}
							</div>
							{canMove && (
								<DragOverlay dropAnimation={null}>
									{draggingLead ? (
										<div className="w-72 cursor-grabbing">
											<LeadCard lead={draggingLead} />
										</div>
									) : null}
								</DragOverlay>
							)}
						</DndContext>
					)}
				</>
			)}
			<CrmLeadDetailSheet
				lead={sheet.lead}
				onSelectLead={sheet.openLead}
				open={sheet.open}
				onOpenChange={sheet.setOpen}
				onDeleted={handleLeadDeleted}
				onOwnerAssigned={handleOwnerAssigned}
			/>
		</div>
	)
}
