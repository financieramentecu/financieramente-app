import type {
	DataScopeCode,
	RoleGrants,
	RolePermissionGrant,
} from '../types/access-control.types'
import { PERMISSION_CATALOG } from './permissions.catalog'

/**
 * Initial permissions per role, used to seed `role_permission`.
 *
 * Source: the comparison matrix of the design plus decisions S3-S6 of
 * odd/tasks/roles-permissions-management.md. Grants that the design does not
 * show (marked VERIFY) are a conservative reading of the current code and must
 * be confirmed module by module while migrating the role checks (T5).
 *
 * Column order of every row: ADMIN, ASISTENTE, ANALISTA, AGENTE, CONSULTOR, PARTNER.
 * Cell: `C` company, `E` team, `P` own (scope), `Y` granted without scope, `-` none.
 */
const COLUMNS = [
	'ADMIN',
	'ASISTENTE_GERENCIA_OPERATIVA',
	'ANALISTA_SOPORTE',
	'AGENTE',
	'CONSULTOR',
	'PARTNER',
] as const

type RoleColumn = (typeof COLUMNS)[number]

const SCOPE_BY_CELL: Record<string, DataScopeCode> = {
	C: 'COMPANY',
	E: 'TEAM',
	P: 'OWN',
}

const ROWS: Readonly<Record<string, string>> = {
	'dashboard.ver': 'C C C E C P',

	'negocios.ver': 'C C C E C P', // S3: Analista sees the company
	'negocios.crear': 'Y Y Y Y - Y',
	// Who the new business may be assigned to: C any user (form shows the picker),
	// E self + subordinates (API only; the form keeps it on self), P only self.
	'negocios.asignar_strategist': 'C C C E - P',
	'negocios.editar': 'C C C E - P',
	'negocios.cancelar': 'Y Y Y - - -',
	'negocios.editar_valor': 'Y Y Y - - -', // support, operations and admin only
	'negocios.exportar': 'C C C E C P',
	'negocios.editar_contrato_emitido': 'Y Y Y - - -',
	'negocios.editar_desde_lista': 'Y Y - - - -', // list UI shows Edit to these roles today
	'negocios.editar_fecha_emision': 'Y - Y - - -', // list UI: inline issue-date edit
	'clientes.editar': 'Y Y - - - -',

	'novedades.marcar': 'C C C E - P', // VERIFY
	'novedades.gestionar': 'Y - Y - - -',
	'novedades.desmarcar_ajenas': 'Y Y - - - -',

	'aportes.ver': 'C C - E - -', // S4: Analista funds but does not view
	'aportes.fondear': 'Y Y Y - - -',
	'aportes.eliminar_fondeado': 'Y Y Y - - -',
	'aportes.pago_anticipado': 'Y Y Y - - -', // legacy: same roles as canFundPayments
	'aportes.cartera': 'Y Y Y - - -', // legacy: same roles as canFundPayments

	'comprobantes.subir': 'C C C E - P', // VERIFY
	'comprobantes.eliminar': 'C C C E - P',
	'comentarios.crear': 'Y Y Y Y - Y', // VERIFY

	'leads.ver': 'C C C E C -', // CONSULTOR keeps company-wide read (legacy global visibility)
	// CRM access and writes (legacy "leads" menu right): C writes the whole company,
	// E only the viewer's branch. CONSULTOR never writes; PARTNER never opens the CRM.
	'leads.gestionar': 'C C C E - -',
	'leads.reasignar_estrategia': 'Y - - - - -', // legacy: only ADMIN reassigns any lead's Money Strategy
	'leads.importar_csv': 'Y Y - - - -',
	'leads.configurar_funnel': 'Y - - - - -',
	'leads.eliminar': 'Y - - - - -',
	'leads.configurar_avisos': 'Y - - - - -', // legacy: only ADMIN sets task notice days
	'leads.configurar_crm': 'Y Y Y Y - -', // legacy: every CRM manager configures fields, tags and activity columns
	'leads.exportar': 'Y Y Y Y - -', // legacy: every CRM manager exports; read-only grants never do
	'leads.importar_ghl': 'Y - - - - -', // legacy: only ADMIN imports GHL opportunities
	'leads.gestionar_capturas': 'Y - - - - -', // legacy: only ADMIN manages lead captures

	'carga.masiva': 'Y Y - - - -', // develop parity: ASISTENTE uploads files (menu and API)
	'carga.ver_todos': 'Y - - - - -', // file imports of every user (others see their own)
	'carga.historial': 'Y Y - - - -',

	'preliquidacion.ver': 'Y Y Y - - -',
	'preliquidacion.procesar': 'Y Y - - - -',
	'preliquidacion.rezagar': 'Y Y Y - - -',
	'liquidacion.ver': 'Y Y Y Y Y -', // every internal role; never PARTNER (SEC-03)
	'liquidacion.liquidar': 'Y Y Y - - -',
	'liquidacion.liquidar_archivo': 'Y Y - - - -',
	'liquidacion.notificar': 'Y Y - - - -', // VERIFY

	'distribuciones.ver': 'C C C E C -', // legacy global visibility (CONSULTOR too); only the menu hides it
	'calculadora.usar': 'Y Y Y Y Y -',

	'reportes.exportar': 'Y Y Y Y - -', // every writer role; CONSULTOR never exports
	'reportes.ver_todos': 'Y - - - Y -', // ADMIN and the read-only CONSULTOR skip the category filter

	'usuarios.ver': 'Y - - - - -',
	'usuarios.gestionar': 'Y - - - - -',
	'usuarios.activar': 'Y - - - - -',
	'usuarios.contrasena': 'Y - - - - -',
	'usuarios.ver_como': 'Y - - - - -',
	'partners.gestionar': 'Y - - - - -',

	// develop parity: ASISTENTE sees the whole Administración menu (read-only) and
	// writes only products and the origin catalogs; everything else stays ADMIN-only.
	'configuracion.ver': 'Y Y - - - -',
	'configuracion.catalogos': 'Y - - - - -', // companies, levels, categories, currencies, discounts
	'configuracion.catalogos_origen': 'Y Y - - - -',
	'configuracion.productos': 'Y Y - - - -',
	'configuracion.distribucion': 'Y - - - - -', // S6
	'configuracion.distribucion_defecto': 'Y Y - - - -',
	'configuracion.correo': 'Y - - - - -',
	'configuracion.tokens_mcp': 'Y - - - - -',
	'configuracion.tipos_documento': 'Y - - - - -',
	'reportes.permisos': 'Y - - - - -',

	'roles.ver': 'Y - - - - -',
	'roles.gestionar': 'Y - - - - -',
}

/** Minimum level per role for the permissions that support it (S9). */
const MIN_LEVEL: Readonly<
	Record<string, Partial<Record<RoleColumn, string>>>
> = {
	'negocios.exportar': { AGENTE: 'LEVEL_2' },
}

function buildGrants(column: RoleColumn): RoleGrants {
	const index = COLUMNS.indexOf(column)
	const grants: Record<string, RolePermissionGrant> = {}
	for (const permission of PERMISSION_CATALOG) {
		const cell = ROWS[permission.code]?.split(' ')[index]
		if (!cell || cell === '-') continue
		const scope = SCOPE_BY_CELL[cell]
		const minLevelCode = MIN_LEVEL[permission.code]?.[column]
		grants[permission.code] = {
			...(scope && permission.supportsScope ? { scope } : {}),
			...(minLevelCode ? { minLevelCode } : {}),
		}
	}
	return grants
}

export const DEFAULT_ROLE_GRANTS: Readonly<Record<string, RoleGrants>> = {
	...Object.fromEntries(COLUMNS.map((column) => [column, buildGrants(column)])),
	SIN_ROL: {},
}
