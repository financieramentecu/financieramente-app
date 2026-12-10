import 'server-only'
import { auth } from '@/lib/auth/nextauth'
import { isSystemAdminRole } from '@/features/auth/lib/roles'
import { getSessionUserState } from '@/features/auth/services/session-user.service'

export async function requireMcpTokenAdmin() {
	const session = await auth()
	if (!session?.user) return { ok: false, status: 401 } as const

	const { user } = session
	const idUser = Number(user.id)
	if (
		!user.email ||
		!Number.isSafeInteger(idUser) ||
		idUser <= 0 ||
		idUser > 2147483647 ||
		user.originalUserId != null ||
		!isSystemAdminRole(user.role)
	) {
		return { ok: false, status: 403 } as const
	}

	const current = await getSessionUserState(idUser)
	if (!current?.active || !isSystemAdminRole(current.roleCode)) {
		return { ok: false, status: 403 } as const
	}

	return { ok: true, idUser, email: user.email } as const
}
