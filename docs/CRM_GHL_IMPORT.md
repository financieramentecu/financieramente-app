# Importar oportunidades abiertas de GoHighLevel

**CRM → Pipeline → Actualizar desde GHL** está disponible para administradores cuando el servidor tiene `GHL_IMPORT_ENABLED=true`. La vista previa consulta una página sin escribir. Tras la confirmación, el CRM procesa páginas y muestra el resumen de la importación.

## Flujo de n8n

El CRM solicita una página a un webhook HTTPS autenticado de n8n. El workflow consulta HighLevel v3 con el filtro `status = open`, el cursor recibido y un máximo de 50 oportunidades. Después reduce la respuesta a los campos del importador y devuelve el cursor original de HighLevel, incluso cuando descarta filas. La credencial privada de GHL con alcance `opportunities.readonly` se guarda en n8n.

El workflow de QA se prepara en [QA · GHL abiertas → Importador CRM](https://n8n.financieramentecu.co/workflow/z9ZV68rl2IZvqYWm).

| Tramo | Destino | Autenticación y cuerpo |
|---|---|---|
| Financieramente → n8n | Webhook del ambiente | Cabecera `x-ghl-import-token`. JSON con `mode` igual a `preview` o `import`, `actorEmail` y `cursor` opcional. |
| n8n → Financieramente | `POST /api/leads/ghl-import` del mismo ambiente | La misma cabecera. JSON con `mode: "ingest"`, `preview`, `actorEmail`, `opportunities`, `total` y `nextCursor`. |
| n8n → respuesta al CRM | Respuesta del webhook | Propaga el código HTTP y el JSON devueltos por el importador. |

Las filas de `opportunities` incluyen `id`, `locationId`, `pipelineStageId` y `status`. Pueden incluir `contactId`, `assignedTo`, `name`, `source`, `monetaryValue`, `createdAt`, `updatedAt`, `lastStageChangeAt` y `contact` con `id`, nombres, correo y teléfono. `nextCursor` es un arreglo de strings o números, o `null` al terminar.

Cada oportunidad se identifica por subcuenta e ID. El ID de contacto vincula oportunidades de una misma persona. Repetir una página conserva los registros ya importados. Las coincidencias históricas ambiguas quedan para revisión. Los contactos sin oportunidad, notas, mensajes y archivos quedan fuera de esta carga. Las landings y el sync plano continúan usando `/api/leads/crm-sync`.

## Configuración por ambiente en GitHub Actions

Crea estas entradas dentro del ambiente correspondiente en **Settings → Environments**.

| Tipo | Nombre | Valor |
|---|---|---|
| Variable | `GHL_IMPORT_ENABLED` | `true` habilita. Si falta o vale `false`, queda apagado. |
| Variable | `GHL_IMPORT_N8N_URL` | URL HTTPS del webhook autenticado de n8n para ese ambiente. |
| Secret | `GHL_IMPORT_N8N_TOKEN` | Secreto compartido con n8n para la cabecera `x-ghl-import-token`. |
| Variable | `GHL_IMPORT_LOCATION_ID` | ID de la subcuenta que el backend acepta en los lotes. |
| Variable opcional | `GHL_IMPORT_STAGE_MAP` | JSON de ID de etapa de GHL a clave de columna de Financieramente. |
| Secret opcional | `GHL_IMPORT_OWNER_MAP` | JSON de ID de usuario de GHL a correo del asesor activo. |
| Secret opcional | `GHL_IMPORT_LEGACY_CONTACT_MAP` | JSON de ID de contacto a ID de oportunidad conciliado. |

En n8n, asigna la credencial de cabecera al webhook y a la llamada de regreso al CRM. Usa una credencial distinta para la consulta de GHL. El webhook y la URL de regreso deben corresponder al mismo ambiente. Evita guardar el contenido de las ejecuciones con datos reales.

Aplica la migración de Prisma y despliega la rama `qa`. Verifica la vista previa primero y concilia el volumen antes de confirmar la carga. Mantén `GHL_IMPORT_ENABLED=false` en `production` hasta la aprobación del corte.
