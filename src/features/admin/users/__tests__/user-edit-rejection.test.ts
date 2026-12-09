import { describe, expect, it } from 'vitest'
import {
	ADMIN_ACCOUNT_ERROR,
	SELF_EDIT_ERROR,
	userEditRejection,
} from '../lib/admin-account-guard'

describe('userEditRejection', () => {
	const delegate = { id: '7', role: 'ASISTENTE_GERENCIA_OPERATIVA' }

	it('blocks a delegate editing an ADMIN account', () => {
		expect(userEditRejection(delegate, { idUser: 1, roleCode: 'ADMIN' })).toBe(
			ADMIN_ACCOUNT_ERROR
		)
	})

	it('blocks a delegate editing their own account', () => {
		expect(
			userEditRejection(delegate, { idUser: 7, roleCode: delegate.role })
		).toBe(SELF_EDIT_ERROR)
	})

	it('allows a delegate editing someone else, and an ADMIN editing anyone', () => {
		expect(userEditRejection(delegate, { idUser: 2, roleCode: 'AGENTE' })).toBeNull()
		const admin = { id: '1', role: 'ADMIN' }
		expect(userEditRejection(admin, { idUser: 1, roleCode: 'ADMIN' })).toBeNull()
	})
})
