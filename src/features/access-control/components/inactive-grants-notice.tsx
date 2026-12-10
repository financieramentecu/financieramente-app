import { TriangleAlert } from 'lucide-react'
import { Alert, AlertDescription } from '@/features/shared/ui/alert'

/** Shown while the environment serves the in-code default grants. */
export function InactiveGrantsNotice() {
	return (
		<Alert className="border-amber-300 bg-amber-50 py-2 text-amber-900 dark:border-amber-500/40 dark:bg-amber-950/40 dark:text-amber-100">
			<TriangleAlert className="h-4 w-4" />
			<AlertDescription className="text-sm">
				En este ambiente los cambios se guardan pero todavía no se aplican: rigen los
				permisos por defecto y no se pueden asignar roles personalizados.
			</AlertDescription>
		</Alert>
	)
}
