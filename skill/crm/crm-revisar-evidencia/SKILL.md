---
name: crm-revisar-evidencia
description: Evalúa capturas, videos, resultados de pruebas y reportes del cliente para la aceptación del CRM de Financieramente. Úsala para emitir un veredicto trazable o pedir la evidencia mínima que falta.
---

# Revisar evidencia del CRM

Relaciona cada evidencia con un caso de aceptación o una regresión. Carga los [casos del PR #431](../crm-validar-aceptacion/references/aceptacion-pr431.md) para decisiones sobre ese PR. Para incidencias de otros módulos, usa las [regresiones del CRM](../crm-validar-aceptacion/references/regresiones.md).

1. Registra entorno, versión, rol, filtros y datos de prueba cuando afecten el resultado. Si falta algo, pide solo lo que cambiaría el veredicto. Conserva el enlace, archivo o marca de tiempo de la evidencia y oculta datos personales.
2. Extrae primero lo observado. Una captura de dos pestañas prueba que aparecen. Para validar navegación, pide una secuencia que muestre el detalle de cada una. Para verificar el conteo, exige un alcance aislado o una comparación antes y después. Una captura de un formulario lleno prueba que se puede diligenciar. Para validar persistencia, pide el resultado tras guardar o recargar.
3. Marca **Pasa** cuando la evidencia cumple el resultado de ese caso. Marca **Falla** cuando muestra una diferencia reproducible. Si el entorno, el rol o la falta de datos impiden ejecutar la prueba, marca **Bloqueado**. Si falta evidencia decisiva o todavía no se ejecutó, marca **Pendiente**. Una prueba sobre otra versión ayuda a diagnosticar y requiere repetición para cerrar la versión bajo revisión.
4. Si hay un fallo, entrega un reporte que otra persona pueda repetir. Incluye caso, entorno, versión, rol, datos de prueba, pasos, esperado, observado y evidencia. Explica el impacto en el flujo del cliente y deja como hipótesis cualquier causa no confirmada.

Devuelve una tabla breve con **Caso | Estado | Evidencia | Siguiente comprobación**, seguida de un veredicto. En el PR #431, recomienda aceptar cuando CRM-01 a CRM-04 hayan pasado sobre la versión revisada. Si hay una falla o pendiente, especifica qué falta para cerrar.
