import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { GhlImportButton } from '../ghl-import-button'

const page = {
	created: 2,
	updated: 1,
	unchanged: 0,
	review: [],
	unmappedStages: 0,
	unmappedOwners: 0,
	total: 4,
}

describe('GhlImportButton', () => {
	afterEach(() => {
		cleanup()
		vi.unstubAllGlobals()
	})

	it('previews first and imports subsequent pages only after confirmation', async () => {
		const api = vi
			.fn()
			.mockResolvedValueOnce(
				Response.json({ data: { ...page, nextCursor: [1, 'next'] } })
			)
			.mockResolvedValueOnce(
				Response.json({ data: { ...page, nextCursor: [1, 'next'] } })
			)
			.mockResolvedValueOnce(
				Response.json({
					data: { ...page, created: 1, updated: 0, nextCursor: null },
				})
			)
		vi.stubGlobal('fetch', api)
		const refresh = vi.fn()
		const user = userEvent.setup()
		render(<GhlImportButton onUpdated={refresh} />)

		await user.click(screen.getByRole('button', { name: 'Actualizar desde GHL' }))
		expect(await screen.findByRole('alertdialog')).toBeInTheDocument()
		expect(api).toHaveBeenCalledOnce()
		expect(refresh).not.toHaveBeenCalled()
		await user.click(
			screen.getByRole('button', { name: 'Importar oportunidades' })
		)

		await waitFor(() => {
			expect(screen.getByRole('status')).toHaveTextContent(
				'3 nuevas, 1 actualizadas'
			)
		})
		expect(
			api.mock.calls.map(([url, options]) => [url, JSON.parse(options.body)])
		).toEqual([
			['/api/leads/ghl-import', { mode: 'preview' }],
			['/api/leads/ghl-import', { mode: 'import' }],
			['/api/leads/ghl-import', { mode: 'import', cursor: [1, 'next'] }],
		])
		expect(refresh).toHaveBeenCalledOnce()
	})
})
