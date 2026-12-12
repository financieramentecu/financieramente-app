'use client'

import * as React from 'react'
import { useSearchParams } from 'next/navigation'
import { useSession } from 'next-auth/react'
import { usePermissions } from '@/features/shared/hooks/use-permissions'
import { LeadsBoard } from '@/features/leads/components/leads-board'
import { ActivitiesAgenda } from '@/features/leads/agenda/activities-agenda'
import { LeadsTable } from '@/features/leads/table/leads-table'
import { CrmReports } from '@/features/leads/reports/crm-reports'
import { CrmLeadDetailSheet } from '@/features/leads/components/crm-lead-detail-sheet'
import { useLeadDetailSheet } from '@/features/leads/hooks/use-lead-detail-sheet'
import {
	parseLeadParam,
	resolveCrmTabs,
	resolveInitialCrmTab,
	type CrmTabId,
} from '@/features/leads/lib/crm-tabs'
import { isFlagEnabled } from '@/features/shared/lib/feature-flag'
import type { FeatureFlag } from '@/features/shared/types/feature-flags.types'
import { CrmHierarchyShell } from '@/features/leads/components/crm-hierarchy-shell'
import type { ActivityFocus } from '@/features/leads/agenda/agenda.types'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/features/shared/ui/tabs'

export function CrmTabs({ ghlImportEnabled = false }: { ghlImportEnabled?: boolean }) {
	const searchParams = useSearchParams()
	const { data: session } = useSession()
	const tabs = resolveCrmTabs((flag: FeatureFlag) => isFlagEnabled(flag))
	const initialTab = resolveInitialCrmTab(searchParams.get('tab'), tabs)
	const [selectedTab, setSelectedTab] = React.useState<CrmTabId | null>(null)
	const [visitedTabs, setVisitedTabs] = React.useState<CrmTabId[]>([])
	const activeTab = selectedTab ?? initialTab
	if (!visitedTabs.includes(activeTab)) {
		setVisitedTabs((current) =>
			current.includes(activeTab) ? current : [...current, activeTab]
		)
	}
	const { can, scope } = usePermissions()
	const canManage = can('leads.gestionar')
	const companyReadOnly =
		session?.user?.canViewOthersCrm === true && scope('leads.gestionar') !== 'COMPANY'
	const canConfigure = can('leads.configurar_crm')
	const canExport = can('leads.exportar') && !companyReadOnly
	const sheet = useLeadDetailSheet()
	const [activityFocus, setActivityFocus] = React.useState<ActivityFocus | null>(null)
	const [activityRevision, setActivityRevision] = React.useState(0)
	const [ghlRevision, setGhlRevision] = React.useState(0)
	const deepLinkLead = parseLeadParam(searchParams.get('lead'))
	const { openLead } = sheet

	React.useEffect(() => {
		if (deepLinkLead) void openLead(deepLinkLead)
		// Only react to the URL value; openLead is recreated each render.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [deepLinkLead])

	return (
		<CrmHierarchyShell>
			<Tabs value={activeTab} onValueChange={(value) => setSelectedTab(value as CrmTabId)} className="flex min-h-0 flex-1 flex-col">
				<TabsList className="max-w-full shrink-0 overflow-x-auto">
					{tabs.map((tab) => (
						<TabsTrigger key={tab.id} value={tab.id} disabled={!tab.enabled}>
							{tab.label}
							{!tab.enabled && <span className="ml-1 text-xs text-muted-foreground">Próximamente</span>}
						</TabsTrigger>
					))}
				</TabsList>
				<TabsContent
					value="pipeline"
					forceMount
					hidden={activeTab !== 'pipeline'}
					className="min-h-0 flex-1"
				>
					{visitedTabs.includes('pipeline') && (
						<LeadsBoard
							canMove={canManage}
							canImportGhl={ghlImportEnabled && can('leads.importar_ghl')}
							onGhlImported={() => setGhlRevision((value) => value + 1)}
						/>
					)}
				</TabsContent>
				<TabsContent value="leads" forceMount hidden={activeTab !== 'leads'} className="min-h-0 flex-1 overflow-auto">
					{visitedTabs.includes('leads') && (
						<LeadsTable
							refreshKey={ghlRevision}
							onOpenLead={(idLead) => void openLead(idLead)}
							fieldsEnabled={isFlagEnabled('crm_lead_fields')}
							canConfigure={canConfigure}
							canReassign={canManage}
							canExport={canExport}
						/>
					)}
				</TabsContent>
				<TabsContent value="activities" forceMount hidden={activeTab !== 'activities'} className="min-h-0 flex-1 overflow-auto">
					{visitedTabs.includes('activities') && (
						<ActivitiesAgenda
							canMove={canManage}
							canConfigure={canConfigure}
							onOpenLead={(idLead, leadName) => {
								setActivityFocus(null)
								void openLead(idLead, leadName)
							}}
							onOpenActivity={(idLead, focus, leadName) => {
								setActivityFocus(focus)
								void openLead(idLead, leadName)
							}}
							refreshKey={activityRevision}
						/>
					)}
				</TabsContent>
				<TabsContent value="reports" forceMount hidden={activeTab !== 'reports'} className="min-h-0 flex-1 overflow-auto">
					{visitedTabs.includes('reports') && <CrmReports canExport={canExport} />}
				</TabsContent>
			</Tabs>
			<CrmLeadDetailSheet
				lead={sheet.lead}
				onSelectLead={(idLead) => {
					setActivityFocus(null)
					sheet.openLead(idLead)
				}}
				open={sheet.open}
				onOpenChange={(next) => {
					sheet.setOpen(next)
					if (!next) setActivityFocus(null)
				}}
				activityFocus={activityFocus}
				onActivityChanged={() => setActivityRevision((current) => current + 1)}
				onOwnerAssigned={(owner) => sheet.patchLead(owner)}
				previewName={sheet.previewName}
				loadError={sheet.loadError}
			/>
		</CrmHierarchyShell>
	)
}
