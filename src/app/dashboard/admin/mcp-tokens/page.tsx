import Link from 'next/link'
import { redirect } from 'next/navigation'
import { requireMcpTokenAdmin } from '@/lib/auth/require-mcp-token-admin'
import { DashboardLayout } from '@/features/shared/layout/DashboardLayout'
import { Badge } from '@/features/shared/ui/badge'
import { Button } from '@/features/shared/ui/button'
import {
	Card,
	CardContent,
	CardHeader,
	CardTitle,
} from '@/features/shared/ui/card'
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from '@/features/shared/ui/table'
import { formatDateTimeBogota } from '@/features/shared/lib/format-date'
import {
	CreateCrmMcpTokenForm,
	RevokeCrmMcpTokenForm,
} from '@/features/leads/mcp/components/crm-mcp-token-forms'
import {
	CRM_MCP_MAX_CALLS,
	listCrmMcpTokens,
} from '@/features/leads/mcp/crm-mcp-token.service'
import {
	crmMcpScope,
	crmMcpScopeLabels,
	crmMcpTokenAdminPath,
} from '@/features/leads/mcp/crm-mcp-token.schemas'

export const metadata = { title: 'Tokens del MCP' }

export default async function CrmMcpTokensPage({
	searchParams,
}: {
	searchParams: Promise<{ page?: string | string[] }>
}) {
	const admin = await requireMcpTokenAdmin()
	if (!admin.ok)
		redirect(
			admin.status === 401 ? '/login' : '/access-denied?reason=no_permissions'
		)

	const requestedPage = (await searchParams).page
	const parsedPage =
		typeof requestedPage === 'string' && /^\d{1,7}$/.test(requestedPage)
			? Number(requestedPage)
			: 1
	const page = Math.max(1, parsedPage)
	const { tokens, hasNext } = await listCrmMcpTokens(page)
	const now = new Date()

	return (
		<DashboardLayout currentPage="Tokens del MCP">
			<div className="space-y-6">
				<p className="text-sm text-muted-foreground">
					Cada token vence a los 15 minutos y solo permite operar sobre los
					leads asignados a su usuario.
				</p>
				<Card>
					<CardHeader>
						<CardTitle>Crear token</CardTitle>
					</CardHeader>
					<CardContent>
						<CreateCrmMcpTokenForm />
					</CardContent>
				</Card>
				<Card>
					<CardHeader>
						<CardTitle>Tokens emitidos</CardTitle>
					</CardHeader>
					<CardContent className="space-y-4">
						{tokens.length === 0 ? (
							<p className="text-sm text-muted-foreground">
								No hay tokens en esta página.
							</p>
						) : (
							<Table>
								<TableHeader>
									<TableRow>
										<TableHead>Usuario e ID</TableHead>
										<TableHead>Permisos</TableHead>
										<TableHead>Emisión (Bogotá)</TableHead>
										<TableHead>Vencimiento (Bogotá)</TableHead>
										<TableHead>Uso</TableHead>
										<TableHead>Estado</TableHead>
										<TableHead>
											<span className="sr-only">Acciones</span>
										</TableHead>
									</TableRow>
								</TableHeader>
								<TableBody>
									{tokens.map((token) => {
										const status = token.revokedAt
											? 'Revocado'
											: token.expiresAt <= now
												? 'Vencido'
												: !token.user.active
													? 'Cuenta inactiva'
													: token.calls >= CRM_MCP_MAX_CALLS
														? 'Agotado'
														: 'Vigente'
										const scopes = crmMcpScope.options.filter((scope) =>
											token.scopes.includes(scope)
										)
										return (
											<TableRow key={token.id}>
												<TableCell>
													<div className="font-medium">
														{token.user.name} {token.user.lastName}
													</div>
													<div className="text-sm text-muted-foreground">
														{token.user.email}
													</div>
													<code className="text-xs text-muted-foreground">
														{token.id}
													</code>
												</TableCell>
												<TableCell>
													{scopes
														.map((scope) => crmMcpScopeLabels[scope])
														.join(', ') || '—'}
												</TableCell>
												<TableCell>
													{formatDateTimeBogota(token.createdAt)}
													<div className="text-sm text-muted-foreground">
														{token.issuer?.email ?? 'Sin usuario emisor'}
													</div>
												</TableCell>
												<TableCell>
													{formatDateTimeBogota(token.expiresAt)}
												</TableCell>
												<TableCell>
													{token.calls} / {CRM_MCP_MAX_CALLS}
												</TableCell>
												<TableCell>
													<Badge
														variant={
															status === 'Vigente' ? 'default' : 'secondary'
														}
													>
														{status}
													</Badge>
												</TableCell>
												<TableCell>
													{!token.revokedAt && (
														<RevokeCrmMcpTokenForm id={token.id} />
													)}
												</TableCell>
											</TableRow>
										)
									})}
								</TableBody>
							</Table>
						)}
						{(page > 1 || hasNext) && (
							<nav
								className="flex items-center gap-3"
								aria-label="Páginas de tokens"
							>
								{page > 1 && (
									<Button asChild variant="outline" size="sm">
										<Link href={`${crmMcpTokenAdminPath}?page=${page - 1}`}>
											Anterior
										</Link>
									</Button>
								)}
								<span className="text-sm text-muted-foreground">
									Página {page}
								</span>
								{hasNext && (
									<Button asChild variant="outline" size="sm">
										<Link href={`${crmMcpTokenAdminPath}?page=${page + 1}`}>
											Siguiente
										</Link>
									</Button>
								)}
							</nav>
						)}
					</CardContent>
				</Card>
			</div>
		</DashboardLayout>
	)
}
