import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { formatImportCount } from '../ghl-import-progress'
import { GhlImportButton } from '../ghl-import-button'

const preview = {
	created: 2,
	updated: 1,
	unchanged: 0,
	review: [],
	unmappedStages: 0,
	unmappedOwners: 0,
	total: 3000,
	nextCursor: [1, 'next'],
}

function job(overrides: Record<string, unknown>) {
	return {
		id: 4,
		status: 'RUNNING',
		created: 0,
		updated: 0,
		unchanged: 0,
		reviewCount: 0,
		unmappedStages: 0,
		unmappedOwners: 0,
		processed: 0,
		total: 3000,
		pages: 0,
		error: null,
		...overrides,
	}
}

describe('GhlImportButton', () => {
	afterEach(() => {
		cleanup()
		vi.unstubAllGlobals()
	})

	it('starts one background import and shows its progress after confirmation', async () => {
		const running = job({ processed: 1500, pages: 30 })
		const done = job({
			status: 'COMPLETED',
			created: 2800,
			updated: 200,
			processed: 3000,
			pages: 60,
		})
		const polls = [running, done]
		let started = false
		const api = vi.fn(async (url: string, options?: RequestInit) => {
			if (String(url).endsWith('/jobs') && options?.method === 'POST') {
				started = true
				return Response.json({ data: { job: job({ processed: 0 }) } })
			}
			if (String(url).startsWith('/api/leads/ghl-import/jobs')) {
				return Response.json({
					data: { job: started ? (polls.shift() ?? done) : null },
				})
			}
			return Response.json({ data: preview })
		})
		vi.stubGlobal('fetch', api)
		const refresh = vi.fn()
		const user = userEvent.setup()
		render(<GhlImportButton onUpdated={refresh} />)

		await user.click(screen.getByRole('button', { name: 'Actualizar desde GHL' }))
		expect(await screen.findByRole('alertdialog')).toBeInTheDocument()
		await user.click(
			screen.getByRole('button', { name: 'Importar oportunidades' })
		)

		expect(
			await screen.findByText(
				`${formatImportCount(1500)} de ${formatImportCount(3000)} oportunidades`
			)
		).toBeInTheDocument()
		await waitFor(
			() => {
				expect(screen.getByRole('status')).toHaveTextContent(
					`${formatImportCount(3000)} de ${formatImportCount(3000)} oportunidades`
				)
			},
			{ timeout: 4000 }
		)
		expect(screen.getByText(/2800 nuevas, 200 actualizadas/)).toBeInTheDocument()
		expect(refresh).toHaveBeenCalledOnce()
		expect(api.mock.calls.map(([url, options]) => [url, options?.method])).toEqual(
			expect.arrayContaining([
				['/api/leads/ghl-import', 'POST'],
				['/api/leads/ghl-import/jobs', 'POST'],
			])
		)
		expect(
			api.mock.calls.filter(([url]) => String(url).includes('cursor'))
		).toHaveLength(0)
	})

	it('shows an import that is already running when the page opens', async () => {
		vi.stubGlobal(
			'fetch',
			vi.fn(async () =>
				Response.json({
					data: { job: job({ processed: 500, total: 3000 }) },
				})
			)
		)
		render(<GhlImportButton onUpdated={vi.fn()} />)

		expect(
			await screen.findByText(
				`${formatImportCount(500)} de ${formatImportCount(3000)} oportunidades`
			)
		).toBeInTheDocument()
		expect(
			screen.getByRole('button', { name: 'Importando desde GHL…' })
		).toBeDisabled()
	})
})
