import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { issueCrmMcpTokenAction } from '../crm-mcp-token.actions'
import { CreateCrmMcpTokenForm } from '../components/crm-mcp-token-forms'

const token = 'fcrm_fixture'
vi.mock('../crm-mcp-token.actions', () => ({
	issueCrmMcpTokenAction: vi.fn(async () => ({
		data: {
			id: 'fixture',
			token: 'fcrm_fixture',
			expiresAt: '2026-12-10T15:00:00Z',
		},
	})),
	revokeCrmMcpTokenAction: vi.fn(),
}))

const originalClipboard = Object.getOwnPropertyDescriptor(
	navigator,
	'clipboard'
)
afterEach(() => {
	if (originalClipboard)
		Object.defineProperty(navigator, 'clipboard', originalClipboard)
	else Reflect.deleteProperty(navigator, 'clipboard')
})

async function openIssuedToken(writeText: (text: string) => Promise<void>) {
	Object.defineProperty(navigator, 'clipboard', {
		configurable: true,
		value: { writeText },
	})
	render(<CreateCrmMcpTokenForm />)
	expect(screen.queryByRole('button', { name: 'Copiar token' })).toBeNull()
	const submit = screen.getByRole('button', { name: 'Crear token' })
	fireEvent.submit(submit.closest('form')!)
	return screen.findByRole('button', { name: 'Copiar token' })
}

it('copies the issued secret on click and hides the action when the token is dismissed', async () => {
	const writeText = vi.fn().mockResolvedValue(undefined)
	const copy = await openIssuedToken(writeText)
	expect(writeText).not.toHaveBeenCalled()
	fireEvent.click(copy)
	expect(await screen.findByText('Token copiado.')).toBeVisible()
	expect(writeText).toHaveBeenCalledWith(token)
	fireEvent.click(screen.getByRole('button', { name: 'Ocultar token' }))
	expect(screen.queryByRole('button', { name: 'Copiar token' })).toBeNull()
})

it('does not carry an earlier secret into the next issuance', async () => {
	await openIssuedToken(vi.fn().mockResolvedValue(undefined))
	fireEvent.click(screen.getByRole('button', { name: 'Ocultar token' }))
	fireEvent.submit(
		screen.getByRole('button', { name: 'Crear token' }).closest('form')!
	)
	await screen.findByLabelText('Token creado')
	expect(vi.mocked(issueCrmMcpTokenAction).mock.lastCall?.[0]).toEqual({
		data: null,
	})
})

it('selects the secret for manual copying when clipboard access fails', async () => {
	const copy = await openIssuedToken(
		vi.fn().mockRejectedValue(new Error('Denied'))
	)
	fireEvent.click(copy)
	expect(await screen.findByText(/El navegador no pudo copiar/)).toBeVisible()
	const input = screen.getByLabelText<HTMLInputElement>('Token creado')
	expect(input).toHaveFocus()
	expect(input.selectionStart).toBe(0)
	expect(input.selectionEnd).toBe(token.length)
})
