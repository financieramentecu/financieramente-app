'use client'

import { useActionState, useRef, useState } from 'react'
import { Button } from '@/features/shared/ui/button'
import { Input } from '@/features/shared/ui/input'
import { Label } from '@/features/shared/ui/label'
import { formatDateTimeBogota } from '@/features/shared/lib/format-date'
import {
	issueCrmMcpTokenAction,
	revokeCrmMcpTokenAction,
} from '../crm-mcp-token.actions'
import { crmMcpScope, crmMcpScopeLabels } from '../crm-mcp-token.schemas'

export function CreateCrmMcpTokenForm() {
	const [formVersion, setFormVersion] = useState(0)
	// Reset action state so the next submission does not send a previously issued secret.
	return (
		<IssueTokenForm
			key={formVersion}
			onHide={() => setFormVersion((version) => version + 1)}
		/>
	)
}

function IssueTokenForm({ onHide }: { onHide: () => void }) {
	const [state, submit, pending] = useActionState(issueCrmMcpTokenAction, {
		data: null,
	})
	const issued = state.data
	const tokenInput = useRef<HTMLInputElement>(null)
	const [copyFeedback, setCopyFeedback] = useState<{
		id: string
		message: string
	}>()

	async function copyToken() {
		if (!issued) return
		const input = tokenInput.current
		try {
			await navigator.clipboard.writeText(issued.token)
			setCopyFeedback({ id: issued.id, message: 'Token copiado.' })
		} catch {
			if (input?.isConnected) {
				input.focus()
				input.select()
			}
			setCopyFeedback({
				id: issued.id,
				message:
					'El navegador no pudo copiar el token. Usa ⌘+C o Ctrl+C para copiar el texto seleccionado.',
			})
		}
	}

	return (
		<div className="space-y-4">
			<form action={submit} className="space-y-4">
				<fieldset disabled={pending} className="space-y-4">
					<div className="max-w-md space-y-2">
						<Label htmlFor="mcp-recipient">Correo del usuario</Label>
						<Input
							id="mcp-recipient"
							name="email"
							type="email"
							autoComplete="off"
							required
							maxLength={150}
						/>
					</div>
					<fieldset className="space-y-2">
						<legend className="text-sm font-medium">Permisos</legend>
						<div className="flex flex-wrap gap-x-5 gap-y-2">
							{crmMcpScope.options.map((scope) => (
								<label key={scope} className="flex items-center gap-2 text-sm">
									<input
										type="checkbox"
										name="scope"
										value={scope}
										defaultChecked={scope === 'read'}
										className="size-4 accent-primary"
									/>
									{crmMcpScopeLabels[scope]}
								</label>
							))}
						</div>
					</fieldset>
					<Button type="submit" disabled={Boolean(issued)}>
						{pending ? 'Creando…' : 'Crear token'}
					</Button>
				</fieldset>
			</form>
			{state.error && (
				<p role="alert" className="text-sm text-destructive">
					{state.error}
				</p>
			)}
			{issued && (
				<div className="max-w-xl space-y-2 rounded-md border p-4">
					<Label htmlFor="mcp-issued-token">Token creado</Label>
					<p role="status" className="text-sm text-muted-foreground">
						Cópialo ahora. Solo se muestra al crearlo. Vence el{' '}
						{formatDateTimeBogota(issued.expiresAt)} (Bogotá).
					</p>
					<Input
						id="mcp-issued-token"
						ref={tokenInput}
						value={issued.token}
						readOnly
						autoComplete="off"
						spellCheck={false}
						className="font-mono"
						onFocus={(event) => event.currentTarget.select()}
					/>
					<div className="flex flex-wrap gap-2">
						<Button type="button" onClick={copyToken}>
							Copiar token
						</Button>
						<Button type="button" variant="outline" onClick={onHide}>
							Ocultar token
						</Button>
					</div>
					<p role="status" className="text-sm text-muted-foreground">
						{copyFeedback?.id === issued.id ? copyFeedback.message : ''}
					</p>
				</div>
			)}
		</div>
	)
}

export function RevokeCrmMcpTokenForm({ id }: { id: string }) {
	const [state, submit, pending] = useActionState(revokeCrmMcpTokenAction, {
		data: null,
	})

	return (
		<form
			action={submit}
			onSubmit={(event) => {
				if (
					!window.confirm(
						'¿Revocar este token? El acceso del cliente se bloqueará de inmediato.'
					)
				)
					event.preventDefault()
			}}
		>
			<input type="hidden" name="id" value={id} />
			<Button
				type="submit"
				variant="outline"
				size="sm"
				disabled={pending}
				aria-label={`Revocar token ${id}`}
			>
				{pending ? 'Revocando…' : 'Revocar'}
			</Button>
			{state.error && (
				<p role="alert" className="mt-2 text-sm text-destructive">
					{state.error}
				</p>
			)}
		</form>
	)
}
