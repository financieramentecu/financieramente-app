import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { PolicyholderSection } from '../PolicyholderSection'
import type { PolicyholderInfo } from '../../../types/business-entity.types'

const policyholder: PolicyholderInfo = {
	id: 7,
	name: 'Carlos Andrés',
	lastName: 'Pérez Gómez',
	typeIdentity: 'CC',
	identityNumber: '1020304050',
	email: 'carlos.perez@correo.com',
	phone: '3001234567',
	documentTypeName: 'Cédula de ciudadanía',
}

describe('PolicyholderSection', () => {
	it('shows the registered policyholder data when the client is not the policyholder', () => {
		render(
			<PolicyholderSection
				clientIsPolicyholder={false}
				policyholder={policyholder}
			/>
		)

		expect(screen.getByRole('heading', { name: 'Tomador' })).toBeInTheDocument()
		expect(screen.getByText('Carlos Andrés Pérez Gómez')).toBeInTheDocument()
		expect(
			screen.getByText('Cédula de ciudadanía 1020304050')
		).toBeInTheDocument()
		expect(screen.getByText('carlos.perez@correo.com')).toBeInTheDocument()
		expect(screen.getByText('3001234567')).toBeInTheDocument()
	})

	it('falls back to the identity type code when the document type name is missing', () => {
		render(
			<PolicyholderSection
				clientIsPolicyholder={false}
				policyholder={{ ...policyholder, documentTypeName: undefined }}
			/>
		)

		expect(screen.getByText('CC 1020304050')).toBeInTheDocument()
	})

	it('states that the client is the policyholder without repeating the client data', () => {
		render(<PolicyholderSection clientIsPolicyholder policyholder={null} />)

		expect(screen.getByRole('heading', { name: 'Tomador' })).toBeInTheDocument()
		expect(
			screen.getByText('El cliente es el mismo tomador.')
		).toBeInTheDocument()
	})

	it('says no policyholder is registered when the business has a different policyholder but no record', () => {
		render(
			<PolicyholderSection clientIsPolicyholder={false} policyholder={null} />
		)

		expect(
			screen.getByText('No hay datos del tomador registrados.')
		).toBeInTheDocument()
	})
})
