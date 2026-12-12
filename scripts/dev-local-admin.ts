/**
 * Give a user a working password login on the LOCAL development database.
 *
 * Production backups can carry an admin account whose role was lowered or that
 * only allows SSO, so a restored local copy has nobody to log in as. This
 * script promotes the user to ADMIN, enables password login and sets the
 * password. It refuses to run against anything but the local Docker database.
 *
 * Usage:
 *   npm run db:dev:admin                              # admin@financieramentecu.com, password from SUPER_ADMIN_PASSWORD in .env.local
 *   npm run db:dev:admin -- <email> <password>
 */

import { existsSync, readFileSync } from 'node:fs'
import { parseEnv } from 'node:util'
import { PrismaClient } from '@prisma/client'
import { hashPassword } from '../src/features/auth/lib/password-utils'
import { UserRole } from '../src/features/auth/lib/roles'

const DEFAULT_EMAIL = 'admin@financieramentecu.com'
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]'])
const LOCAL_DATABASE = 'financieramente_dev'
const LOCAL_DATABASE_URL = `postgresql://financieramente:financieramente@localhost:5432/${LOCAL_DATABASE}`

// Only SUPER_ADMIN_PASSWORD is read from .env.local; its DATABASE_URL is ignored
// on purpose so this script can never follow it to a shared database.
function readLocalAdminPassword(): string | undefined {
	if (process.env.SUPER_ADMIN_PASSWORD) return process.env.SUPER_ADMIN_PASSWORD
	if (!existsSync('.env.local')) return undefined
	return parseEnv(readFileSync('.env.local', 'utf8')).SUPER_ADMIN_PASSWORD
}

function isLocalDevDatabaseUrl(rawUrl: string | undefined): boolean {
	if (!rawUrl) return false
	try {
		const url = new URL(rawUrl)
		return (
			LOCAL_HOSTS.has(url.hostname) &&
			url.pathname.replace(/^\//, '') === LOCAL_DATABASE
		)
	} catch {
		return false
	}
}

async function main(): Promise<void> {
	const email = process.argv[2] ?? DEFAULT_EMAIL
	const password = process.argv[3] ?? readLocalAdminPassword()
	process.env.DATABASE_URL ??= LOCAL_DATABASE_URL

	if (!isLocalDevDatabaseUrl(process.env.DATABASE_URL)) {
		console.error(
			`❌ DATABASE_URL no apunta a la base local (localhost/${LOCAL_DATABASE}). No se hizo ningún cambio.`
		)
		process.exit(1)
	}
	if (!password) {
		console.error(
			'❌ Falta la contraseña: pásala como segundo argumento o define SUPER_ADMIN_PASSWORD en .env.local.'
		)
		process.exit(1)
	}

	const prisma = new PrismaClient()
	try {
		const user = await prisma.user.findUnique({
			where: { email },
			include: { role: true },
		})
		if (!user) {
			console.error(`❌ Usuario no encontrado: ${email}`)
			process.exit(1)
		}

		await prisma.user.update({
			where: { idUser: user.idUser },
			data: {
				password: await hashPassword(password),
				ssoOnly: false,
				active: true,
				role: { connect: { code: UserRole.ADMIN } },
			},
		})

		console.log(`✅ Login local listo para ${email}`)
		console.log(`   Rol: ${user.role?.code ?? 'Sin rol'} → ${UserRole.ADMIN}`)
		console.log('   Login con contraseña habilitado (solo en la base local).')
	} finally {
		await prisma.$disconnect()
	}
}

main().catch((error) => {
	console.error('❌ Error al configurar el admin local:', error)
	process.exit(1)
})
