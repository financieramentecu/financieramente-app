import 'server-only'
import { roleCan } from '@/features/access-control/services/role-permission-check'
import { auth } from '@/lib/auth/nextauth'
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
		user.originalUserId != null
	) {
		return { ok: false, status: 403 } as const
	}

	const current = await getSessionUserState(idUser)
	if (
		!current?.active ||
		!(await roleCan(current.roleCode, 'configuracion.tokens_mcp'))
	) {
		return { ok: false, status: 403 } as const
	}

	return { ok: true, idUser, email: user.email } as const
}
