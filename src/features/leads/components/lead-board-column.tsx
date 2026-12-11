'use client'

import { useDraggable, useDroppable } from '@dnd-kit/core'
import { LeadCard } from '@/features/leads/components/lead-card'
import { LeadFunnelColumnView } from '@/features/leads/components/lead-funnel-column-view'
import type { LeadBoardColumn, LeadCard as LeadCardType } from '@/features/leads/types/lead.types'

function DraggableLeadCard({
	lead,
	onClick,
}: {
	lead: LeadCardType
	onClick?: (idLead: number) => void
}) {
	const { listeners, setNodeRef, isDragging } = useDraggable({
		id: `lead:${lead.idLead}`,
	})
	return (
		<div
			ref={setNodeRef}
			className={`select-none [-webkit-touch-callout:none] ${isDragging ? 'cursor-grabbing opacity-40' : 'cursor-grab'}`}
			{...listeners}
		>
			<LeadCard lead={lead} onClick={onClick} />
		</div>
	)
}

/** One pipeline column. Read-only viewers get static cards; managers can drag them. */
export function LeadBoardColumn({
	column,
	onLeadClick,
	movable = true,
}: {
	column: LeadBoardColumn
	onLeadClick: (idLead: number) => void
	movable?: boolean
}) {
	if (!movable) {
		return <LeadFunnelColumnView column={column} onLeadClick={onLeadClick} />
	}
	return <DroppableLeadColumn column={column} onLeadClick={onLeadClick} />
}

function DroppableLeadColumn({
	column,
	onLeadClick,
}: {
	column: LeadBoardColumn
	onLeadClick: (idLead: number) => void
}) {
	const { setNodeRef, isOver } = useDroppable({ id: `column:${column.idLeadFunnelColumn}` })
	return (
		<LeadFunnelColumnView
			column={column}
			dropRef={setNodeRef}
			isDropTarget={isOver}
			renderLead={(lead) => <DraggableLeadCard lead={lead} onClick={onLeadClick} />}
		/>
	)
}
