import { render, screen } from '@testing-library/react'
import { FileText } from 'lucide-react'
import { describe, expect, it } from 'vitest'
import { CoachKpiCard } from '../../components/CoachKpiCard'

describe('CoachKpiCard', () => {
	it.each([
		[4725.76, 'US$ 4.725,76'],
		[4725, 'US$ 4.725,00'],
	])('formats %s USD and keeps COP rounded to whole pesos', (value, usd) => {
		render(
			<CoachKpiCard
				title="Ventas Efectuadas"
				icon={FileText}
				count={1}
				valueLocal={4725.76}
				valueForeign={value}
			/>
		)

		expect(screen.getByText(usd)).toBeInTheDocument()
		expect(screen.getByText('$ 4.726')).toBeInTheDocument()
	})
})
