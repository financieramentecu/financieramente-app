import { describe, expect, it } from 'vitest'
import { narrowestScope } from '../services/scope-resolver.service'
import { DEFAULT_ROLE_GRANTS } from '../catalog/default-role-grants'

describe('narrowestScope', () => {
	it('returns the more restrictive scope and fails closed', () => {
		expect(narrowestScope('COMPANY', 'OWN')).toBe('OWN')
		expect(narrowestScope('TEAM', 'COMPANY')).toBe('TEAM')
		expect(narrowestScope('COMPANY', undefined)).toBeUndefined()
	})

	it('leaves every default write scope equal to the view scope', () => {
		const writes = ['negocios.editar', 'comprobantes.subir', 'comprobantes.eliminar', 'novedades.marcar']
		for (const grants of Object.values(DEFAULT_ROLE_GRANTS)) {
			for (const code of writes) {
				if (!grants[code]) continue
				expect(grants[code].scope).toBe(grants['negocios.ver']?.scope)
			}
		}
	})
})
