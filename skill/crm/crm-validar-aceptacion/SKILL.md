---
name: crm-validar-aceptacion
description: Guia la aceptación funcional del CRM de Financieramente con casos verificables. Úsala para validar el PR 431, preparar pruebas de cliente o comprobar regresiones en Pipeline, Leads, Actividades, Reportes y Admin.
---

# Validar el CRM de Financieramente

1. Confirma entorno, versión o fecha de despliegue, rol y alcance. Si la versión es desconocida, registra esa limitación y continúa con las observaciones disponibles. Usa un entorno de pruebas y contactos sintéticos para las acciones que cambian datos.
2. Lee [mapa del CRM](references/mapa-crm.md). Para la aceptación del PR #431, ejecuta [casos prioritarios](references/aceptacion-pr431.md) en orden. Si piden revisar el CRM completo, añade [regresiones por módulo](references/regresiones.md) según las funciones y roles disponibles.
3. Trabaja un caso a la vez. Si puedes operar el navegador, comprueba el resultado visible y conserva una evidencia breve. Si dependes del cliente, indica una acción concreta y qué dato, captura o respuesta necesitas para decidir. Para pruebas que modifican datos, confirma que la sesión está en un entorno autorizado y usa únicamente los datos de prueba acordados.
4. Marca cada caso como **Pasa**, **Falla**, **Bloqueado** o **Pendiente**. Exige evidencia observada para marcar **Pasa**. Registra el entorno, rol, pasos, esperado y observado para cada fallo. Cuando el cliente comparta evidencia suelta, usa la skill `crm-revisar-evidencia`.
5. Para cerrar la aceptación del PR, exige que pasen CRM-01 a CRM-04 en la misma versión. Resume las regresiones revisadas y las pendientes según el alcance solicitado. Un caso bloqueado o pendiente mantiene abierta la aceptación.
