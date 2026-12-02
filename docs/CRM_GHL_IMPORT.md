# Importar oportunidades de GoHighLevel

**Actualizar con GHL** aparece en el CRM para administradores cuando el servidor tiene `GHL_IMPORT_ENABLED=true`. El valor por defecto es `false` en QA y producción. El botón consulta solo oportunidades abiertas de la subcuenta configurada, permite revisar una primera página y pide confirmación antes de escribir en Financieramente. El flujo procesa páginas y presenta los resultados de la importación.

## Configuración

1. Aplica la migración de Prisma de esta rama antes de usar el importador.
2. Configura `GHL_IMPORT_LOCATION_ID` con la subcuenta de GHL y `GHL_IMPORT_TOKEN` con un token de integración privada de esa subcuenta con el alcance `opportunities.readonly`. Guarda el token como secreto del servidor.
3. Configura `GHL_IMPORT_STAGE_MAP` como objeto JSON de ID de etapa de GHL a clave de columna de Financieramente, por ejemplo `{"stage-id":"NUEVO_LEAD"}`. Configura `GHL_IMPORT_OWNER_MAP` como objeto JSON de ID de usuario de GHL a correo del asesor activo en Financieramente.
4. Cuando un registro antiguo se identificaba solo por contacto, agrega a `GHL_IMPORT_LEGACY_CONTACT_MAP` el par ID de contacto → ID de oportunidad después de verificarlo en ambos sistemas. Un ejemplo es `{"contact-id":"opportunity-id"}`.
5. Prueba primero en QA con una subcuenta de prueba o un conjunto de registros autorizado. Revisa los mapeos, los conflictos y los conteos antes de confirmar.

## Operación

- `POST /api/leads/ghl-import` usa la sesión de administrador y recibe `mode` con valor `preview` o `import`. Las páginas siguientes envían el `cursor` recibido en la respuesta anterior. Continúa hasta que la respuesta indique que no quedan páginas.
- Cada oportunidad se identifica por subcuenta e ID de oportunidad. El ID de contacto asocia las oportunidades correspondientes. Los registros históricos con una correspondencia ambigua requieren revisión. El importador conserva los cambios locales posteriores a la importación y deja inactivas las oportunidades desactivadas en Financieramente.
- La importación cubre oportunidades abiertas (`open`) y los datos de contacto que ellas devuelven. Las oportunidades ganadas, perdidas y abandonadas quedan fuera de la carga. Los contactos sin oportunidad, las notas, los mensajes y los archivos requieren una carga aparte si forman parte del alcance de migración.
- Las llamadas de GHL se usan para consultar. La escritura confirmada ocurre en Financieramente. El contrato de landings y eventos de `POST /api/leads/crm-sync` sigue vigente. Para oportunidades ya migradas, el sync anterior no puede sobrescribir su gestión local.

## Configuración por ambiente en GitHub Actions

En **Settings → Environments**, usa los ambientes `qa` y `production`. Crea estas entradas dentro del ambiente correspondiente. El interruptor debe definirse en el ambiente para que activar QA no active producción.

| Tipo | Nombre | Valor |
|---|---|---|
| Variable | `GHL_IMPORT_ENABLED` | `true` habilita. Si falta o vale `false`, el importador queda apagado. |
| Secret | `GHL_IMPORT_TOKEN` | Token de la integración privada de solo lectura. |
| Variable | `GHL_IMPORT_LOCATION_ID` | Location ID de la subcuenta autorizada. |
| Variable opcional | `GHL_IMPORT_STAGE_MAP` | JSON de IDs de etapas a claves de Financieramente. |
| Secret opcional | `GHL_IMPORT_OWNER_MAP` | JSON de IDs de asesores a correos de Financieramente. |
| Secret opcional | `GHL_IMPORT_LEGACY_CONTACT_MAP` | JSON de IDs de contactos a oportunidades históricas verificadas. |

QA conserva compatibilidad con los nombres anteriores terminados en `_QA` para el token, el Location ID y los mapeos. El interruptor se llama siempre `GHL_IMPORT_ENABLED`.

Configura `true` en `qa` para el ensayo y deja `false` en `production` hasta la aprobación. Con las credenciales de producción ya provisionadas, cambia únicamente el interruptor de ese ambiente a `true` y ejecuta el siguiente despliegue de `main`. QA recibe su configuración durante el despliegue de la rama `qa`.
