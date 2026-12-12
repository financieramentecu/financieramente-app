---
"financieramente-app": patch
---

### Corregido

- Cuando ocurre un error interno, la plataforma muestra un mensaje genérico en lugar de detalles técnicos del sistema.

### Técnico

- API routes no longer return the raw exception message in 500 responses (`details: error.message` or `error: error.message`); the error is logged server-side only (COM-69). Covers admin catalogs, users and roles, pre-liquidacion, carga-archivos, email, negocios/export and `auth/[...nextauth]`.
- New guard test `src/app/api/__tests__/no-raw-500-errors.test.ts` fails when any `route.ts` 500 response includes `.message`, `String(error)` or an interpolated error.
