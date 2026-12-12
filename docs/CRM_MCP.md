# MCP del CRM de Financieramente

El endpoint `/mcp/crm` usa MCP Streamable HTTP con respuesta JSON. Admite clientes privados configurados para enviar `Authorization: Bearer <token>` en cada POST. Los administradores pueden emitir, consultar y revocar credenciales desde **Administración → Tokens del MCP**. El permiso `configuracion.tokens_mcp` se asigna inicialmente a ADMIN y la gestión se bloquea durante la suplantación. El secreto solo se muestra al emitirlo. La emisión y la revocación se auditan tanto desde el panel como desde la CLI. También se admite una CLI de operaciones. Los clientes que requieren inicio de sesión OAuth automático necesitarán una integración adicional.

| Permiso  | Herramienta   | Alcance                                                                                                                                                                                                                                      |
| -------- | ------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `read`   | `lead_get`    | Consulta un lead activo propio por ID. Devuelve nombre, estado, valor estimado y probabilidad.                                                                                                                                               |
| `create` | `lead_create` | Crea un lead propio con nombre y correo o teléfono. Aplica las reglas del CRM para vincular registros existentes de la misma persona.                                                                                                        |
| `update` | `lead_update` | Cambia el valor estimado o la probabilidad de un lead activo propio.                                                                                                                                                                         |
| `delete` | `lead_delete` | Desactiva un lead activo propio, abierto y sin negocio. Requiere el permiso `leads.eliminar` (asignado a administradores por defecto) y el parámetro `confirm: true`. Configura el cliente para pedir aprobación humana antes de ejecutarla. |

El endpoint verifica el rol y la cuenta en cada solicitud. Los tokens vencen a los 15 minutos, admiten hasta 60 ejecuciones de herramientas y se guardan como hashes SHA-256. La revocación bloquea nuevas ejecuciones. Las mutaciones usan la auditoría del CRM con el usuario y el ID de la credencial.

## Activación y operación

1. Aplica la migración con `npm run prisma:migrate:deploy` mediante el flujo habitual del ambiente. Configura `CRM_MCP_URL` en el proceso de Next.js con la URL HTTPS completa. Para desarrollo local se admite `http://localhost:3000/mcp/crm`.
2. En producción, publica la ruta detrás de un proxy privado con TLS. El Nginx de Docker Compose conserva `Host`, reemplaza los encabezados de reenvío, limita esta ruta a 10 solicitudes por segundo por IP con una ráfaga de 20, y rechaza cuerpos de más de 8 KiB. El registro de acceso de la ruta omite los encabezados, el cuerpo y la cadena de consulta. Mantén privado el puerto de Next.js. Compose transmite `CRM_MCP_URL` al contenedor y deja el endpoint desactivado si la variable está vacía. Si existe otro proxy por delante de Nginx, configura la identificación de IP real solo para ese proxy de confianza.
3. Abre **Administración → Tokens del MCP**, ingresa el correo de un usuario activo y selecciona los permisos necesarios. Usa **Copiar token** al crearlo y guárdalo en el gestor de secretos de tu cliente MCP. El listado muestra los metadatos y permite revocar la credencial en cualquier momento.
4. Configura la URL y el encabezado Bearer en el cliente MCP con su mecanismo de secretos. Para renovar, emite un token nuevo y revoca el anterior.

### CLI de operaciones

Desde un entorno con acceso autorizado a la base, este ejemplo emite un token de lectura para el usuario 123. Usa una terminal privada, porque la CLI muestra el secreto una sola vez.

```bash
npx tsx --env-file=.env.local scripts/crm-mcp-token.ts issue 123 read
```

Guarda el `id` de la respuesta para revocarlo.

```bash
npx tsx --env-file=.env.local scripts/crm-mcp-token.ts revoke "$CRM_MCP_GRANT_ID"
```

Para desactivar el endpoint, retira `CRM_MCP_URL` del entorno de la aplicación. Cada ambiente genera y valida sus propias credenciales en su base de datos.
