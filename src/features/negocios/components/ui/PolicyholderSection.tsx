/**
 * Policyholder block for the business detail views (page and modal).
 * Read-only: it shows the policyholder stored on the business and never
 * changes it. When the client is the policyholder it says so instead of
 * repeating the client data.
 */

import { FileText, Mail, Phone } from 'lucide-react'
import { cn } from '@/lib/utils'
import { UserAvatar } from './UserAvatar'
import type { PolicyholderInfo } from '../../types/business-entity.types'

interface PolicyholderSectionProps {
	clientIsPolicyholder: boolean
	policyholder: PolicyholderInfo | null
	/** `page` matches the detail page headings; `modal` the view modal. */
	variant?: 'page' | 'modal'
}

export function PolicyholderSection({
	clientIsPolicyholder,
	policyholder,
	variant = 'page',
}: PolicyholderSectionProps) {
	const isPage = variant === 'page'

	return (
		<section className={isPage ? 'space-y-4' : 'space-y-3'}>
			<h3
				className={cn(
					'text-sm font-semibold text-muted-foreground uppercase tracking-wide',
					isPage && 'border-b pb-2'
				)}
			>
				Tomador
			</h3>
			<PolicyholderContent
				clientIsPolicyholder={clientIsPolicyholder}
				policyholder={policyholder}
				isPage={isPage}
			/>
		</section>
	)
}

function PolicyholderContent({
	clientIsPolicyholder,
	policyholder,
	isPage,
}: {
	clientIsPolicyholder: boolean
	policyholder: PolicyholderInfo | null
	isPage: boolean
}) {
	if (clientIsPolicyholder) {
		return (
			<p className="text-sm text-muted-foreground">
				El cliente es el mismo tomador.
			</p>
		)
	}

	if (!policyholder) {
		return (
			<p className="text-sm text-muted-foreground">
				No hay datos del tomador registrados.
			</p>
		)
	}

	const fullName = `${policyholder.name} ${policyholder.lastName}`.trim()
	const documentLabel =
		policyholder.documentTypeName ?? policyholder.typeIdentity

	return (
		<div className="flex items-start gap-4">
			<UserAvatar name={fullName} size="lg" />
			<div className={cn('flex-1', isPage ? 'space-y-2' : 'space-y-1')}>
				<p className="font-semibold text-lg">{fullName}</p>
				<p className="text-sm text-muted-foreground flex items-center gap-2">
					<FileText className="h-4 w-4" />
					{`${documentLabel} ${policyholder.identityNumber}`}
				</p>
				{policyholder.email && (
					<p className="text-sm flex items-center gap-2">
						<Mail className="h-4 w-4 text-muted-foreground" />
						{policyholder.email}
					</p>
				)}
				{policyholder.phone && (
					<p className="text-sm flex items-center gap-2">
						<Phone className="h-4 w-4 text-muted-foreground" />
						{policyholder.phone}
					</p>
				)}
			</div>
		</div>
	)
}
