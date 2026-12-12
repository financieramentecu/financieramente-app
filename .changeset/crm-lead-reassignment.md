---
'financieramente-app': minor
---

### Agregado

- Permite a administradores y líderes consultar y reasignar leads activos por Money Strategy, con selección individual o de cartera completa y validación de la jerarquía.

### Técnico

- Add `GET`/`POST /api/crm/lead-reassignment` backed by `bulk-lead-reassignment.service.ts`, running the reassignment in a Serializable transaction with the audit log inside it.
- `logAuditEvent` accepts an optional transaction client and `getAccessibleUserIds` accepts a database client.
