import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { BusinessViewModal } from '../BusinessViewModal'
import {
	BUSINESS_STATUS,
	type BusinessEntity,
} from '../../../types/business-entity.types'

vi.mock('../../ui/NovedadActionButton', () => ({
	NovedadActionButton: () => null,
}))
vi.mock('../../ui/NovedadManageTrigger', () => ({
	NovedadManageTrigger: () => null,
}))
vi.mock('../../ui/BusinessNovedadBadge', () => ({
	BusinessNovedadBadge: () => null,
}))
vi.mock('../../ui/BusinessStatusBadge', () => ({
	BusinessStatusBadge: () => null,
}))

const business = {
	id: 749,
	status: BUSINESS_STATUS.FONDEADO,
	novedadStatus: null,
	novedadMarkedAt: null,
	createdAt: '2026-01-01T00:00:00.000Z',
	value: 1000,
	currency: { name: 'COP' },
	client: {
		fullName: 'Cliente Test',
		identityNumber: 'CC 123',
		email: null,
		phone: null,
	},
	agent: {
		fullName: 'Agente Test',
		roleName: null,
		email: 'agente@test.com',
		phone: null,
	},
	product: { name: 'Executive 15', companyName: 'Trinity' },
	term: null,
	periodicity: null,
	contract: '104839CA',
	clientOrigin: { id: 1, name: 'Origen' },
	dateIssued: null,
	numAportes: null,
	fundedAportes: null,
	clientIsPolicyholder: false,
	policyholder: {
		id: 3,
		name: 'Leidi Astrid',
		lastName: 'Barrios Martinez',
		typeIdentity: 'CC',
		identityNumber: '52838105',
		email: 'tomador@correo.com',
		phone: '3109876543',
		documentTypeName: 'Cédula de ciudadanía',
	},
} as unknown as BusinessEntity

describe('BusinessViewModal — policyholder (COM-258)', () => {
	it('shows the policyholder data apart from the client', () => {
		render(
			<BusinessViewModal open onOpenChange={vi.fn()} business={business} />
		)

		expect(screen.getByRole('heading', { name: 'Cliente' })).toBeInTheDocument()
		expect(screen.getByRole('heading', { name: 'Tomador' })).toBeInTheDocument()
		expect(
			screen.getByText('Leidi Astrid Barrios Martinez')
		).toBeInTheDocument()
		expect(
			screen.getByText('Cédula de ciudadanía 52838105')
		).toBeInTheDocument()
	})

	it('says the client is the policyholder when they are the same person', () => {
		render(
			<BusinessViewModal
				open
				onOpenChange={vi.fn()}
				business={{
					...business,
					clientIsPolicyholder: true,
					policyholder: null,
				}}
			/>
		)

		expect(
			screen.getByText('El cliente es el mismo tomador.')
		).toBeInTheDocument()
	})
})
