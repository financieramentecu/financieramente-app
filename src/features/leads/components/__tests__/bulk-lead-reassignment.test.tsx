import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { BulkLeadReassignment } from '../bulk-lead-reassignment'

afterEach(() => vi.unstubAllGlobals())

it.each([
	{ mode: 'all', expectedTotal: 26, selectedLeadIds: undefined },
	{ mode: 'individual', expectedTotal: 2, selectedLeadIds: [11, 36] },
])(
	'searches an owner and transfers $mode leads across pages',
	async ({ mode, expectedTotal, selectedLeadIds }) => {
		const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
			if (init?.method === 'POST')
				return Response.json({ data: { count: expectedTotal } })
			if (url.includes('page=1'))
				return Response.json({
					data: {
						items: [{ idLead: 11, name: 'Lead inicial' }],
						total: 26,
						pageSize: 25,
					},
				})
			if (url.includes('page=2'))
				return Response.json({
					data: {
						items: [{ idLead: 36, name: 'Lead final' }],
						total: 26,
						pageSize: 25,
					},
				})
			return Response.json({
				data: [
					{ idUser: 2, name: 'Laura', active: false },
					{ idUser: 3, name: 'Ana', active: true },
				],
			})
		})
		vi.stubGlobal('fetch', fetchMock)
		const onReassigned = vi.fn()
		render(<BulkLeadReassignment onReassigned={onReassigned} />)
		expect(fetchMock).not.toHaveBeenCalled()

		fireEvent.click(
			await screen.findByRole('button', { name: 'Reasignar cartera' })
		)
		await waitFor(() => expect(screen.getByRole('combobox', { name: 'Money Strategy de origen' })).toBeEnabled())
		fireEvent.click(screen.getByRole('combobox', { name: 'Money Strategy de origen' }))
		fireEvent.change(
			screen.getByRole('textbox', { name: 'Buscar Money Strategy de origen' }),
			{ target: { value: 'Lau' } }
		)
		expect(screen.queryByRole('option', { name: 'Ana' })).toBeNull()
		fireEvent.click(screen.getByRole('option', { name: 'Laura (inactivo)' }))
		const initial = await screen.findByRole('checkbox', {
			name: 'Lead inicial',
		})
		if (mode === 'all') {
			fireEvent.click(
				screen.getByRole('checkbox', {
					name: 'Seleccionar todos los leads de la cartera',
				})
			)
			expect(initial).toBeChecked()
		} else {
			fireEvent.click(initial)
		}

		fireEvent.click(screen.getByRole('button', { name: 'Siguiente' }))
		const final = await screen.findByRole('checkbox', { name: 'Lead final' })
		if (mode === 'individual') fireEvent.click(final)
		expect(final).toBeChecked()
		expect(
			screen.getByText(`${expectedTotal} seleccionados`)
		).toBeInTheDocument()
		fireEvent.click(
			screen.getByRole('combobox', { name: 'Money Strategy de destino' })
		)
		expect(screen.queryByRole('option', { name: 'Laura (inactivo)' })).toBeNull()
		fireEvent.click(screen.getByRole('option', { name: 'Ana' }))
		fireEvent.click(
			screen.getByRole('button', { name: `Reasignar ${expectedTotal} leads` })
		)
		const confirmation = await screen.findByRole('alertdialog')
		expect(confirmation).toHaveTextContent(`${expectedTotal} leads de Laura (inactivo) a Ana`)
		expect(fetchMock.mock.calls.some(([, options]) => options?.method === 'POST')).toBe(false)
		fireEvent.click(screen.getByRole('button', { name: 'Confirmar reasignación' }))
		await waitFor(() => expect(onReassigned).toHaveBeenCalledOnce())
		expect(fetchMock).toHaveBeenLastCalledWith(
			'/api/crm/lead-reassignment',
			expect.objectContaining({
				method: 'POST',
				body: JSON.stringify({
					sourceId: 2,
					targetId: 3,
					expectedTotal,
					selectedLeadIds,
				}),
			})
		)
	}
)
