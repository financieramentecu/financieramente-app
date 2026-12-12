import React from 'react'
import {
	LayoutDashboard,
	Folder,
	List,
	Plus,
	FileText,
	BarChart3,
	Settings,
	Users,
	FileUp,
	Building2,
	Package,
	UserCircle,
	Tag,
	Sliders,
	Percent,
	PieChart,
	Receipt,
	Pyramid,
	Kanban,
	ShieldCheck,
	Handshake,
	IdCard,
	KeyRound,
} from 'lucide-react'

/**
 * Estructura de un item de menú
 */
export interface MenuItem {
	title: string
	url: string
	icon: React.ReactNode
	subItems?: MenuItem[]
	/** Stable report code for category-gated Reportes sub-items */
	reportCode?: string
	/** Visible only for the System Administrator role */
	adminOnly?: boolean
}

/** CRM entry, nested under Negocios / Mis Negocios */
export const CRM_MENU_ITEM: MenuItem = {
	title: 'CRM',
	url: '/dashboard/negocios/crm',
	icon: <Kanban className="h-4 w-4" />,
}

/**
 * Definición completa de todos los items de menú disponibles
 */
export const ALL_MENU_ITEMS: MenuItem[] = [
	{
		title: 'Dashboard',
		url: '/dashboard',
		icon: <LayoutDashboard className="h-4 w-4" />,
	},
	{
		title: 'Negocios',
		url: '/dashboard/negocios',
		icon: <Folder className="h-4 w-4" />,
		subItems: [
			{
				title: 'Ver Negocios',
				url: '/dashboard/negocios',
				icon: <List className="h-4 w-4" />,
			},
			CRM_MENU_ITEM,
		],
	},
	{
		title: 'Carga Archivos',
		url: '/dashboard/carga-archivos',
		icon: <FileUp className="h-4 w-4" />,
	},

	{
		title: 'Liquidaciones',
		url: '/dashboard/liquidaciones',
		icon: <FileText className="h-4 w-4" />,
		subItems: [
			{
				title: 'Preliquidación',
				url: '/dashboard/pre-liquidacion',
				icon: <FileText className="h-4 w-4" />,
			},
			{
				title: 'Liquidación',
				url: '/dashboard/liquidaciones',
				icon: <FileText className="h-4 w-4" />,
			},
		],
	},
	{
		title: 'Mis distribuciones',
		url: '/dashboard/mis-distribuciones',
		icon: <Receipt className="h-4 w-4" />,
	},
	{
		title: 'Calculadora',
		url: '/dashboard/calculadora',
		icon: <Sliders className="h-4 w-4" />,
	},
	{
		title: 'Reportes',
		url: '/dashboard/reportes',
		icon: <BarChart3 className="h-4 w-4" />,
		subItems: [
			{
				title: 'Producción Real',
				url: '/dashboard/reportes/produccion-real',
				icon: <BarChart3 className="h-4 w-4" />,
				reportCode: 'PRODUCCION_REAL',
			},
			{
				title: 'Analítica de Leads',
				url: '/dashboard/reportes/leads-analytics',
				icon: <Kanban className="h-4 w-4" />,
				reportCode: 'LEADS_ANALYTICS',
			},
			{
				title: 'ABA-MFUND',
				url: '/dashboard/reportes/aba-mfund',
				icon: <BarChart3 className="h-4 w-4" />,
				reportCode: 'ABA_MFUND',
			},
		],
	},
	{
		title: 'Usuarios',
		url: '/dashboard/admin/users',
		icon: <Users className="h-4 w-4" />,
	},
	{
		title: 'Partners',
		url: '/dashboard/admin/partners',
		icon: <Handshake className="h-4 w-4" />,
	},
	{
		title: 'Roles',
		url: '/dashboard/admin/roles',
		icon: <ShieldCheck className="h-4 w-4" />,
	},
	{
		title: 'Administración',
		url: '/dashboard/admin/companies',
		icon: <Settings className="h-4 w-4" />,
		subItems: [
			{
				title: 'Tokens del MCP',
				url: '/dashboard/admin/mcp-tokens',
				icon: <KeyRound className="h-4 w-4" />,
			},
			{
				title: 'Compañias',
				url: '/dashboard/admin/companies',
				icon: <Building2 className="h-4 w-4" />,
			},
			{
				title: 'Productos',
				url: '/dashboard/products',
				icon: <Package className="h-4 w-4" />,
			},
			{
				title: 'Niveles (Jerarquía)',
				url: '/dashboard/niveles',
				icon: <Pyramid className="h-4 w-4" />,
			},
			{
				title: 'Categorías',
				url: '/dashboard/categorias',
				icon: <Tag className="h-4 w-4" />,
			},
			{
				title: 'Tipo Categoría',
				url: '/dashboard/admin/category-types',
				icon: <Tag className="h-4 w-4" />,
			},
			{
				title: 'Origen Cliente',
				url: '/dashboard/origenes',
				icon: <UserCircle className="h-4 w-4" />,
			},
			{
				title: 'Config. Producto',
				url: '/dashboard/configuraciones-producto',
				icon: <Sliders className="h-4 w-4" />,
			},
			{
				title: 'Config. distribución de comisiones',
				url: '/dashboard/config-distribucion-comisiones',
				icon: <PieChart className="h-4 w-4" />,
			},
			{
				title: 'Distribución por defecto',
				url: '/dashboard/admin/default-distribution',
				icon: <Percent className="h-4 w-4" />,
			},
			{
				title: 'Descuentos',
				url: '/dashboard/admin/discounts',
				icon: <Percent className="h-4 w-4" />,
			},
			{
				title: 'Columnas del Funnel de Leads',
				url: '/dashboard/admin/lead-funnel-columns',
				icon: <Kanban className="h-4 w-4" />,
			},
			{
				title: 'Permisos de Reportes',
				url: '/dashboard/admin/report-permissions',
				icon: <ShieldCheck className="h-4 w-4" />,
			},
			{
				title: 'Tipos de Documento',
				url: '/dashboard/admin/document-types',
				icon: <IdCard className="h-4 w-4" />,
				adminOnly: true,
			},
		],
	},
]

/**
 * Items de menú específicos para Agente
 */
export const AGENTE_MENU_ITEMS: MenuItem[] = [
	// Dashboard: product sign-off granted — Production Dashboard
	{
		title: 'Dashboard',
		url: '/dashboard',
		icon: <LayoutDashboard className="h-4 w-4" />,
	},
	{
		title: 'Mis Negocios',
		url: '/dashboard/negocios',
		icon: <Folder className="h-4 w-4" />,
		subItems: [
			{
				title: 'Ver Mis Negocios',
				url: '/dashboard/negocios',
				icon: <List className="h-4 w-4" />,
			},
			{
				title: 'Crear Negocio',
				url: '/dashboard/negocios/crear',
				icon: <Plus className="h-4 w-4" />,
			},
			CRM_MENU_ITEM,
		],
	},
	{
		title: 'Calculadora',
		url: '/dashboard/calculadora',
		icon: <Sliders className="h-4 w-4" />,
	},
	/* 	{
			title: 'Mis Reportes',
			url: '/dashboard/reportes/personales',
			icon: <BarChart3 className="h-4 w-4" />,
		}, */
]

/**
 * Partner-specific menu items (NAV-01): only Dashboard and Mis Negocios.
 * Reuses the agent entries to keep labels and routes.
 */
export const PARTNER_MENU_ITEMS: MenuItem[] = AGENTE_MENU_ITEMS.filter(
	(item) => item.title === 'Dashboard' || item.title === 'Mis Negocios'
)
