import { describe, expect, it, vi } from 'vitest'

// View the whole company, mark only your own, no edit permission.
vi.mock('@/features/access-control/services/role-permission-check', () => ({
	getRoleGrants: vi.fn(async () => ({
		'negocios.ver': { scope: 'COMPANY' },
		'novedades.marcar': { scope: 'OWN' },
	})),
}))
vi.mock('@/lib/prisma', () => ({ prisma: {} }))

import { assertBusinessAccess } from '../services/business-access.service'

describe('assertBusinessAccess with an operation permission', () => {
	it('narrows to that scope without requiring negocios.editar on read mode', async () => {
		const findFirst = vi.fn().mockResolvedValue({ idUser: 7 })
		const result = await assertBusinessAccess(
			{
				user: { idUser: 7, role: { code: 'CUSTOM' } },
				businessId: 1,
				mode: 'read',
				permission: 'novedades.marcar',
			},
			{ business: { findFirst }, user: {} } as never
		)

		expect(result.ok).toBe(true)
		expect(findFirst.mock.calls[0][0].where).toEqual({
			idBusiness: 1,
			idUser: { in: [7] },
		})
	})
})
