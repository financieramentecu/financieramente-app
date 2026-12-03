---
'financieramente-app': minor
---

### Agregado

- Actualización de oportunidades abiertas desde GoHighLevel en el CRM para administradores, con revisión previa, resumen de la importación y una etiqueta en las tarjetas de Pipeline.
- La importación corre en segundo plano: se puede cerrar el Pipeline y una barra temporal muestra el avance del lote.

### Corregido

- La importación enlaza el lead de una landing cuando el correo o el teléfono ya existen, en lugar de abrir una segunda tarjeta.
- Si la columna actual está inactiva, la reimportación deja la oportunidad en Sin mapear.
- Una reimportación solo queda en revisión cuando alguien editó la oportunidad en el CRM.
- Una landing sin asesor ya no queda en revisión: la importación le asigna el asesor de GHL.
- La vista previa ya no puede lanzar la carga completa. Esa carga solo corre en el proceso de segundo plano.

### Técnico

- Endpoint dedicado y paginado para importar por subcuenta e ID de oportunidad, agrupar contactos e identificar conflictos de registros históricos.
- `GhlImportJob` stores the cursor and counts so the server keeps importing after the browser disconnects. The CRM polls `GET /api/leads/ghl-import/jobs`.
- Inbound ingest authenticates with `GHL_IMPORT_CALLBACK_TOKEN`. `GHL_IMPORT_N8N_TOKEN` stays on the outbound n8n call. `/webhook-test/` is accepted only when `APP_ENV=qa`.
- A local edit is a `MANUAL` row in `LeadStageHistory` or `LeadChangeHistory` after `ghlImportedAt`. GHL opportunities are not written through `/api/leads/crm-sync`.
