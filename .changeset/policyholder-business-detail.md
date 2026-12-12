---
"financieramente-app": patch
---

### Mejorado

- El detalle del negocio muestra los datos del tomador (nombre, documento, correo y teléfono) en una sección propia cuando es diferente del cliente; si es la misma persona, lo indica sin repetir los datos.

### Técnico

- New `PolicyholderSection` (`src/features/negocios/components/ui/PolicyholderSection.tsx`) rendered in `/dashboard/negocios/[id]` and in `BusinessViewModal` (COM-258). Read-only; it uses the `policyholder` already loaded by `businessWithRelations`, with no API or schema change.
