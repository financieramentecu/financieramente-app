---
'financieramente-app': patch
---

### Mejorado

- La importación de oportunidades desde GoHighLevel queda controlada por el permiso «Importar oportunidades abiertas desde GoHighLevel», asignado por defecto solo al Administrador.

### Técnico

- New catalog permission `leads.importar_ghl` guards `/api/leads/ghl-import`, `/api/leads/ghl-import/jobs` and the CRM import button. Run `npm run prisma:seed:permissions` in each environment.
