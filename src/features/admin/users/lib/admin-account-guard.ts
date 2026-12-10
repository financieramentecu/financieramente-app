import {
	ADMIN_ROLE_CODE,
	SIN_ROL_ROLE_CODE,
} from '@/features/access-control/lib/system-roles'
import { DEFAULT_ROLE_GRANTS } from '@/features/access-control/catalog/default-role-grants'
import { roleCan } from '@/features/access-control/services/role-permission-check'
import { isDatabaseGrantsEnabled } from '@/features/access-control/services/role-grants.service'

export const ADMIN_ACCOUNT_ERROR = 'Solo un administrador puede modificar una cuenta Administrador'

/**
 * Structural rule: a delegated user permission never reaches an ADMIN account,
 * otherwise it would be enough to take over or lock out the administration.
 */
export function isAdminAccountProtected(
	actorRoleCode: string | null | undefined,
	targetRoleCode: string | null | undefined
): boolean {
	return targetRoleCode === ADMIN_ROLE_CODE && actorRoleCode !== ADMIN_ROLE_CODE
}

export const SELF_EDIT_ERROR = 'No puede editar su propia cuenta'
export const INACTIVE_ROLE_ERROR = 'El rol está inactivo'

/**
 * A delegate editing themselves could grant leadership or CRM visibility over
 * anyone, so only an ADMIN may edit their own account here.
 */
export function userEditRejection(
	actor: { id?: string | null; role?: string | null },
	target: { idUser: number; roleCode: string | null | undefined }
): string | null {
	if (isAdminAccountProtected(actor.role, target.roleCode)) return ADMIN_ACCOUNT_ERROR
	if (actor.role !== ADMIN_ROLE_CODE && Number(actor.id) === target.idUser) {
		return SELF_EDIT_ERROR
	}
	return null
}

/**
 * Changing a user's role is role management, not user editing: it needs
 * `roles.gestionar`, and only an ADMIN may grant or remove the ADMIN role.
 */
export async function roleChangeRejection(
	actorRoleCode: string | null | undefined,
	currentRoleCode: string | null | undefined,
	nextRoleCode: string | null
): Promise<string | null> {
	if (!(await roleCan(actorRoleCode, 'roles.gestionar'))) {
		return 'Sin permisos para asignar roles'
	}
	const touchesAdmin = currentRoleCode === ADMIN_ROLE_CODE || nextRoleCode === ADMIN_ROLE_CODE
	if (touchesAdmin && actorRoleCode !== ADMIN_ROLE_CODE) {
		return 'Solo un administrador puede asignar o quitar el rol Administrador'
	}
	return null
}

export const CUSTOM_ROLE_INACTIVE_ERROR =
	'Los roles personalizados todavía no tienen efecto en este ambiente'

/**
 * With the in-code default grants a custom role resolves to no permission at
 * all, so assigning it would silently remove every access from the user.
 */
export function isInactiveCustomRole(role: { code: string }): boolean {
	// `isSystem` is not usable here: built-in roles such as AGENTE carry false.
	return (
		!isDatabaseGrantsEnabled() &&
		role.code !== SIN_ROL_ROLE_CODE &&
		!(role.code in DEFAULT_ROLE_GRANTS)
	)
}
