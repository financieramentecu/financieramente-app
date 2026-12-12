import { z } from 'zod'
import { prisma } from '@/lib/prisma'
import {
	crmMcpScope,
	issueCrmMcpToken,
	revokeCrmMcpToken,
} from '@/features/leads/mcp/crm-mcp-token.service'

try {
	const [command, identifier, ...scopes] = process.argv.slice(2)
	if (command === 'issue') {
		const idUser = z.coerce
			.number()
			.int()
			.min(1)
			.max(2147483647)
			.parse(identifier)
		const permissions = z
			.array(crmMcpScope)
			.min(1)
			.parse([...new Set(scopes)])
		console.log(JSON.stringify(await issueCrmMcpToken(idUser, permissions)))
	} else if (command === 'revoke' && scopes.length === 0) {
		const revoked = await revokeCrmMcpToken(z.uuid().parse(identifier))
		console.log(revoked ? 'Token revocado' : 'Token inexistente o ya revocado')
	} else {
		throw new Error(
			'Uso: issue <idUser> <read|create|update|delete> [...] o revoke <id-del-token>'
		)
	}
} catch (error) {
	console.error(
		error instanceof z.ZodError
			? 'Argumentos inválidos'
			: 'No se pudo completar la operación del token'
	)
	process.exitCode = 1
} finally {
	await prisma.$disconnect()
}
