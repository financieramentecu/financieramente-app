# Regresiones del CRM

Ejecuta las filas del alcance solicitado. Usa una oportunidad sintética o evidencia existente. Registra como pendiente cualquier variante que no puedas ejecutar.

| Caso | Acción | Qué comprobar |
|---|---|---|
| CRM-R01 · Etapas y detalle | Mueve una oportunidad de prueba y recarga. Abre el detalle desde la tarjeta y desde la tabla. | La etapa persiste, ambos accesos abren el registro esperado y el movimiento aparece en el historial cuando corresponde. |
| CRM-R02 · Filtros y tabla | Combina búsqueda, canal, estado, fecha y alcance de asesores. Limpia los filtros. Si el rol lo permite, revisa exportación. | Los resultados siguen los filtros, limpiar recupera el conjunto esperado y la exportación respeta el alcance seleccionado. |
| CRM-R03 · Historial y propiedad | En oportunidades vinculadas, registra una acción humana y consulta un evento automático disponible. Si se autorizó la prueba, reasigna el grupo. | El historial identifica oportunidad y autor correctos. La reasignación afecta al grupo vinculado dentro de los permisos. |
| CRM-R04 · Actividades, tareas y casos | Crea o actualiza un elemento de prueba donde el rol lo permita. Consulta detalle y tab de Actividades cuando aplique. | Estado, fecha, responsable y asociación persisten. Los filtros y jerarquía limitan los resultados. |
| CRM-R05 · Reportes | Usa un rango y alcance con datos de prueba conocidos y cambia ambos filtros por separado. | Los indicadores se actualizan según su definición. Registra el periodo y los filtros de cada cifra comparada. |
| CRM-R06 · Acceso por rol | Repite una consulta con dos perfiles de QA aprobados que tengan alcances distintos. | Cada perfil ve su alcance y las acciones disponibles corresponden a su rol. |
| CRM-R07 · Integraciones | En QA y con datos sintéticos, verifica un caso de landing, webhook o CSV. Si aplica, repite el mismo evento y compara el resultado. | Se conserva la atribución inicial, captura y procedencia se guardan por separado y un reintento idéntico no crea registros extra cuando el flujo es idempotente. |
| CRM-R08 · Datos del lead | Si el alcance lo incluye, edita una etiqueta o campo definido, o ejecuta una conversión aprobada sobre un lead sintético. | El detalle y la tabla conservan los cambios. Una conversión vincula el negocio a la oportunidad prevista. |
