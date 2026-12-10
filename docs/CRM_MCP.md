# MCP del CRM de Financieramente

El endpoint `/mcp/crm` usa MCP Streamable HTTP con respuesta JSON. Admite clientes privados configurados para enviar `Authorization: Bearer <token>` en cada POST. La emisión y renovación son manuales mediante una CLI de operaciones. Los clientes que requieren inicio de sesión OAuth automático necesitarán una integración adicional.

| Permiso  | Herramienta   | Alcance                                                                                                                                                                                                                                      |
| -------- | ------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `read`   | `lead_get`    | Consulta un lead activo propio por ID. Devuelve nombre, estado, valor estimado y probabilidad.                                                                                                                                               |
| `create` | `lead_create` | Crea un lead propio con nombre y correo o teléfono. Aplica las reglas del CRM para vincular registros existentes de la misma persona.                                                                                                        |
| `update` | `lead_update` | Cambia el valor estimado o la probabilidad de un lead activo propio. Requiere la bandera `crm_lead_fields`.                                                                                                                                  |
| `delete` | `lead_delete` | Desactiva un lead activo propio, abierto y sin negocio. Requiere el permiso `leads.eliminar` (asignado a administradores por defecto) y el parámetro `confirm: true`. Configura el cliente para pedir aprobación humana antes de ejecutarla. |

El endpoint requiere la bandera `leads_module` y verifica el rol y la cuenta en cada solicitud. Los tokens vencen a los 15 minutos, admiten hasta 60 ejecuciones de herramientas y se guardan como hashes SHA-256. La revocación bloquea nuevas ejecuciones. Las mutaciones usan la auditoría del CRM con el usuario y el ID de la credencial.

## Activación y operación

1. Aplica la migración con `npm run prisma:migrate:deploy` mediante el flujo habitual del ambiente. Configura `CRM_MCP_URL` en el proceso de Next.js con la URL HTTPS completa. Para desarrollo local se admite `http://localhost:3000/mcp/crm`.
2. En producción, publica la ruta detrás de un proxy privado con TLS. Conserva el encabezado `Host`, sobrescribe los encabezados de reenvío desde el proxy de confianza, limita solicitudes por IP y excluye `Authorization` y los cuerpos de los registros del proxy. Mantén privado el puerto de Next.js. Si el despliegue usa Docker Compose, inyecta `CRM_MCP_URL` en el entorno del contenedor de la app.
3. Desde un entorno de operaciones con acceso autorizado a la base del ambiente, emite un token con los permisos que necesites. Este ejemplo autoriza solo lectura para el usuario 123. Usa una terminal privada, porque la CLI muestra el secreto una sola vez.

   ```bash
   npx tsx --env-file=.env.local scripts/crm-mcp-token.ts issue 123 read
   ```

4. Configura la URL y el encabezado Bearer en el cliente MCP con su mecanismo de secretos. Guarda por separado el `id` de la respuesta para revocarlo. Para renovar, emite un token nuevo y revoca el anterior.

   ```bash
   npx tsx --env-file=.env.local scripts/crm-mcp-token.ts revoke "$CRM_MCP_GRANT_ID"
   ```

Para desactivar el endpoint, retira `CRM_MCP_URL` del entorno de la aplicación. Cada ambiente genera y valida sus propias credenciales en su base de datos.
