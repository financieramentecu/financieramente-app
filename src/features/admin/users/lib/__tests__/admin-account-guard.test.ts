import { afterEach, describe, expect, it, vi } from 'vitest'
import { isAdminAccountProtected, isInactiveCustomRole } from '../admin-account-guard'

afterEach(() => vi.unstubAllEnvs())

describe('isAdminAccountProtected', () => {
	it('protects an ADMIN account from any other role', () => {
		expect(isAdminAccountProtected('ASISTENTE', 'ADMIN')).toBe(true)
		expect(isAdminAccountProtected(undefined, 'ADMIN')).toBe(true)
	})

	it('lets an ADMIN act, and ignores non-ADMIN targets', () => {
		expect(isAdminAccountProtected('ADMIN', 'ADMIN')).toBe(false)
		expect(isAdminAccountProtected('ASISTENTE', 'AGENTE')).toBe(false)
	})
})

describe('isInactiveCustomRole', () => {
	it('blocks a custom role only while default grants are served', () => {
		vi.stubEnv('ACCESS_CONTROL_SOURCE', 'defaults')
		expect(isInactiveCustomRole({ code: 'LIDER_DE_COBRANZA' })).toBe(true)
		for (const code of ['ADMIN', 'AGENTE', 'CONSULTOR', 'ANALISTA_SOPORTE', 'ASISTENTE_GERENCIA_OPERATIVA', 'PARTNER', 'SIN_ROL']) {
			expect(isInactiveCustomRole({ code })).toBe(false)
		}
		vi.stubEnv('ACCESS_CONTROL_SOURCE', 'db')
		expect(isInactiveCustomRole({ code: 'LIDER_DE_COBRANZA' })).toBe(false)
	})
})
