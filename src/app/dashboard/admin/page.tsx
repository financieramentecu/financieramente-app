'use client'

import { DashboardLayout } from '@/features/shared/layout/DashboardLayout'
import { AdminCard } from '@/features/admin/shared/AdminCard'
import { isSystemAdminRole } from '@/features/auth/lib/roles'
import { useAuthSession } from '@/features/shared/hooks/use-auth-session'
import { usePermissions } from '@/features/shared/hooks/use-permissions'
import {
	Building2,
	Package,
	DollarSign,
	Calendar,
	ArrowRightLeft,
	Users,
	Tag,
	Percent,
	ShieldCheck,
	Handshake,
	IdCard,
	KeyRound,
} from 'lucide-react'

export default function AdminDashboardPage() {
	const { can } = usePermissions()
	const { user } = useAuthSession()
	const isSystemAdmin = can('configuracion.tipos_documento')
	const canManageCaptures = can('leads.gestionar_capturas')

	const adminModules = [
		...(isSystemAdminRole(user?.role) && user?.originalUserId == null
			? [
					{
						title: 'Tokens del MCP',
						description:
							'Crear, consultar y revocar credenciales del MCP del CRM',
						href: '/dashboard/admin/mcp-tokens',
						icon: <KeyRound className="h-5 w-5 text-primary" />,
					},
				]
			: []),
		...(canManageCaptures
			? [
					{
						title: 'Capturas',
						description: 'Gestionar ofertas y niveles del CRM',
						href: '/dashboard/admin/lead-captures',
						icon: <Tag className="h-5 w-5 text-primary" />,
					},
				]
			: []),
		{
			title: 'Compañías',
			description: 'Gestionar compañías aseguradoras',
			href: '/dashboard/admin/companies',
			icon: <Building2 className="h-5 w-5 text-primary" />,
		},
		{
			title: 'Productos',
			description: 'Gestionar productos de seguros',
			href: '/dashboard/admin/products',
			icon: <Package className="h-5 w-5 text-primary" />,
		},
		{
			title: 'Monedas',
			description: 'Gestionar monedas del sistema',
			href: '/dashboard/admin/currencies',
			icon: <DollarSign className="h-5 w-5 text-primary" />,
		},
		{
			title: 'Periodicidades',
			description: 'Gestionar periodicidades de pago',
			href: '/dashboard/admin/periodicities',
			icon: <Calendar className="h-5 w-5 text-primary" />,
		},
		{
			title: 'Orígenes',
			description: 'Gestionar orígenes de productos y clientes',
			href: '/dashboard/admin/origins',
			icon: <ArrowRightLeft className="h-5 w-5 text-primary" />,
		},
		{
			title: 'Categorías',
			description: 'Gestionar categorías de usuarios',
			href: '/dashboard/admin/categories',
			icon: <Tag className="h-5 w-5 text-primary" />,
		},
		{
			title: 'Usuarios',
			description: 'Gestionar usuarios y agentes',
			href: '/dashboard/admin/users',
			icon: <Users className="h-5 w-5 text-primary" />,
		},
		{
			title: 'Partners',
			description: 'Gestionar partners externos y su activación',
			href: '/dashboard/admin/partners',
			icon: <Handshake className="h-5 w-5 text-primary" />,
		},
		{
			title: 'Descuentos',
			description: 'Gestionar descuentos de impuesto y clawback',
			href: '/dashboard/admin/discounts',
			icon: <Percent className="h-5 w-5 text-primary" />,
		},
		{
			title: 'Permisos de Reportes',
			description: 'Configurar qué categorías pueden ver cada reporte',
			href: '/dashboard/admin/report-permissions',
			icon: <ShieldCheck className="h-5 w-5 text-primary" />,
		},
		...(isSystemAdmin
			? [
					{
						title: 'Tipos de Documento',
						description:
							'Parametrizar los documentos de identidad del formulario de negocios',
						href: '/dashboard/admin/document-types',
						icon: <IdCard className="h-5 w-5 text-primary" />,
					},
				]
			: []),
	]

	return (
		<DashboardLayout currentPage="Administración">
			<div className="space-y-6">
				<div>
					<h1 className="text-3xl font-bold">Panel de Administración</h1>
					<p className="text-muted-foreground mt-2">
						Gestiona los catálogos base del sistema
					</p>
				</div>

				<div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
					{adminModules.map((module) => (
						<AdminCard
							key={module.href}
							title={module.title}
							description={module.description}
							href={module.href}
							icon={module.icon}
						/>
					))}
				</div>
			</div>
		</DashboardLayout>
	)
}
