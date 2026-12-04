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

Cada oportunidad se identifica por subcuenta e ID. El ID de contacto, el correo o el teléfono vinculan la oportunidad con un lead que ya existe, por ejemplo el de una landing. Si el mismo correo o teléfono pertenece a varios grupos de persona, la fila queda para revisión. Repetir una página conserva los registros ya importados. Las coincidencias históricas ambiguas quedan para revisión. Los contactos sin oportunidad, notas, mensajes y archivos quedan fuera de esta carga.

Las landings siguen entrando por `/api/leads/crm-sync` con el sobre de formulario (`submissionId`, `landing` o `fields`). Ese sobre no pasa por el rechazo de oportunidades importadas. Un payload plano, sin ese sobre, sí se rechaza si el correo o el teléfono ya pertenecen a una oportunidad importada. Las oportunidades de GHL no usan ese sync: las escribe el proceso en segundo plano.

## Importación en segundo plano

La vista previa sigue siendo una sola página. Al confirmar, el CRM crea un proceso y responde de inmediato. El servidor pide las páginas siguientes a n8n, de 50 oportunidades, hasta agotar el cursor. Cerrar el Pipeline no detiene ese proceso. Una barra temporal muestra cuántas oportunidades van de las reportadas por GHL; al volver a entrar, la barra reaparece si el proceso sigue. 3.000 oportunidades abiertas son unas 60 páginas. Si el proceso del servidor se interrumpe, la siguiente consulta reanuda desde la última página guardada. Las páginas ya escritas no se pierden.

## Configuración por ambiente en GitHub Actions

Crea estas entradas a nivel de repositorio en **Settings → Secrets and variables → Actions**. Cada nombre termina en `_QA` o `_PROD`: `deploy-qa.yml` solo lee `_QA` y `deploy-prod.yml` solo lee `_PROD`. No hay respaldo a nombres sin sufijo. En el servidor la aplicación recibe la variable sin sufijo.

| Tipo | Nombre | Valor |
|---|---|---|
| Variable | `GHL_IMPORT_ENABLED_<AMBIENTE>` | `true` habilita. Si falta o vale `false`, queda apagado. |
| Variable | `GHL_IMPORT_N8N_URL_<AMBIENTE>` | URL HTTPS del webhook autenticado de n8n para ese ambiente. |
| Secret | `GHL_IMPORT_N8N_TOKEN_<AMBIENTE>` | Secreto que el CRM envía a n8n en `x-ghl-import-token`. |
| Secret | `GHL_IMPORT_CALLBACK_TOKEN_<AMBIENTE>` | Secreto distinto que n8n envía de vuelta al CRM. Si falta, el lote se rechaza. |
| Variable | `GHL_IMPORT_LOCATION_ID_<AMBIENTE>` | ID de la subcuenta que el backend acepta en los lotes. |
| Variable opcional | `GHL_IMPORT_STAGE_MAP_<AMBIENTE>` | JSON de ID de etapa de GHL a clave de columna de Financieramente. |
| Secret opcional | `GHL_IMPORT_OWNER_MAP_<AMBIENTE>` | JSON de ID de usuario de GHL a correo del asesor activo. |
| Secret opcional | `GHL_IMPORT_LEGACY_CONTACT_MAP_<AMBIENTE>` | JSON de ID de contacto a ID de oportunidad conciliado. |

En n8n, asigna `GHL_IMPORT_N8N_TOKEN` al webhook de entrada y `GHL_IMPORT_CALLBACK_TOKEN` a la llamada de regreso al CRM. No reutilices el mismo valor: n8n puede guardar las cabeceras de la ejecución. Usa otra credencial para la consulta de GHL. El webhook y la URL de regreso deben corresponder al mismo ambiente. La ruta `/webhook-test/` solo se acepta cuando `APP_ENV=qa`. Evita guardar el contenido de las ejecuciones con datos reales.

Aplica la migración de Prisma y despliega la rama `qa`. Verifica la vista previa primero y concilia el volumen antes de confirmar la carga. Mantén `GHL_IMPORT_ENABLED_PROD=false` hasta la aprobación del corte.
