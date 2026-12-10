/**
 * Permissions carved out of a broader one (new code -> original code). Roles
 * created from the editor that held the original keep the same access when the
 * split permission appears, so splitting never takes a feature away from them.
 * The built-in roles follow DEFAULT_ROLE_GRANTS instead.
 */
export const PERMISSION_SPLITS: Readonly<Record<string, string>> = {
	'liquidacion.liquidar_archivo': 'liquidacion.liquidar',
	'configuracion.distribucion_defecto': 'configuracion.distribucion',
	'configuracion.catalogos_origen': 'configuracion.catalogos',
}
