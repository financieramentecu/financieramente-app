'use client'

import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { PanelLeftOpen } from 'lucide-react'
import { HierarchySelectionProvider, useHierarchySelection } from '@/features/production-dashboard/components/HierarchySelectionContext'
import { HierarchyTreePanel } from '@/features/production-dashboard/components/HierarchyTreePanel'
import type { HierarchyNode } from '@/features/production-dashboard/types/hierarchy.types'
import { resolveCrmOwnerIds, type CrmHierarchyFilter } from '@/features/leads/lib/resolve-crm-owner-ids'

const STANDALONE_FILTER: CrmHierarchyFilter = { ready: true, noneSelected: false, ownerIds: [], excludedOwnerIds: [] }

function collectTreeUserIds(nodes: readonly HierarchyNode[]): number[] {
	const ids: number[] = []
	const walk = (list: readonly HierarchyNode[]) => {
		for (const node of list) {
			ids.push(node.userId)
			walk(node.children)
		}
	}
	walk(nodes)
	return ids
}

function sameFilter(left: CrmHierarchyFilter, right: CrmHierarchyFilter): boolean {
	return (
		left.ready === right.ready &&
		left.noneSelected === right.noneSelected &&
		left.ownerIds.length === right.ownerIds.length &&
		left.ownerIds.every((id, index) => id === right.ownerIds[index]) &&
		left.excludedOwnerIds.length === right.excludedOwnerIds.length &&
		left.excludedOwnerIds.every((id, index) => id === right.excludedOwnerIds[index])
	)
}

const CrmHierarchyFilterContext = createContext<CrmHierarchyFilter>(STANDALONE_FILTER)

export const CRM_HIERARCHY_EMPTY_MESSAGE =
	'Selecciona al menos una persona de la jerarquía para ver su información.'

/** Owner filter derived from the CRM hierarchy tree. Outside the shell, nothing is narrowed. */
export function useCrmHierarchyFilter(): CrmHierarchyFilter {
	return useContext(CrmHierarchyFilterContext)
}

/**
 * Hierarchy for the CRM. Write-bypass roles and people with the granted
 * read-only view see the whole company. An advisor without that grant sees
 * only their branch.
 */
export function CrmHierarchyShell({ children }: { children: ReactNode }) {
	return (
		<HierarchySelectionProvider>
			<CrmHierarchyLayout>{children}</CrmHierarchyLayout>
		</HierarchySelectionProvider>
	)
}

function CrmHierarchyLayout({ children }: { children: ReactNode }) {
	const { nodes, selectedUserIds } = useHierarchySelection()
	const [collapsed, setCollapsed] = useState(false)
	const [hidePanel, setHidePanel] = useState(false)
	const [loaded, setLoaded] = useState(false)
	const [treeNodeCount, setTreeNodeCount] = useState(0)
	const treeUserIds = collectTreeUserIds(nodes)
	const resolved = resolveCrmOwnerIds({
		loaded,
		selectionNodeCount: nodes.length,
		treeNodeCount,
		selectedUserIds,
		treeUserIds,
	})
	const filterKey = `${resolved.ready}:${resolved.noneSelected}:${resolved.ownerIds.join(',')}:${resolved.excludedOwnerIds.join(',')}`
	// Start on the server's own scope so Pipeline, tasks and cases do not wait
	// for the tree. The first paint already shows everyone the viewer may see.
	const [filter, setFilter] = useState<CrmHierarchyFilter>(STANDALONE_FILTER)

	useEffect(() => {
		if (!resolved.ready) return
		setFilter((current) => (sameFilter(current, resolved) ? current : resolved))
		// filterKey is the identity of the resolved filter.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [filterKey])

	return (
		<CrmHierarchyFilterContext.Provider value={filter}>
			<div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-lg border border-border md:flex-row">
				{!hidePanel && (
					<aside
						className={collapsed ? 'hidden' : 'max-h-[25dvh] shrink-0 overflow-y-auto border-b border-border md:max-h-none md:w-64 md:border-r md:border-b-0 xl:w-96'}
						aria-label="Jerarquía"
					>
						<HierarchyTreePanel
							endpoint="/api/crm/hierarchy-tree"
							wrapNames
							onCollapse={() => setCollapsed(true)}
							onEmptyChange={setHidePanel}
							onLoaded={(nodeCount) => {
								setTreeNodeCount(nodeCount)
								setLoaded(true)
							}}
						/>
					</aside>
				)}
				<div className="flex min-h-0 min-w-0 flex-1 flex-col gap-2">
					{collapsed && !hidePanel && (
						<button
							type="button"
							aria-label="Mostrar jerarquía"
							onClick={() => setCollapsed(false)}
							className="flex shrink-0 items-center self-start gap-1.5 rounded-md border border-border px-2 py-1 text-xs font-medium text-muted-foreground hover:bg-muted/50 hover:text-foreground"
						>
							<PanelLeftOpen className="size-3.5" />
							Jerarquía
						</button>
					)}
					{children}
				</div>
			</div>
		</CrmHierarchyFilterContext.Provider>
	)
}
