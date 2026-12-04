# Casos prioritarios del PR #431

Usa dos oportunidades abiertas y visibles del mismo contacto sintético, con capturas distintas y dentro de los mismos filtros. Puedes crearlas dos veces con el mismo correo desde **Nuevo lead**, si tienes permiso. Si hay actividad de otros usuarios, usa un alcance aislado o compara una línea base y el incremento. Anota los identificadores de prueba cuando estén disponibles.

## CRM-01 · Tarjeta, pestañas y conteo

1. Filtra por un alcance donde ambas oportunidades sean visibles. Localiza la persona en Pipeline y abre cada pestaña. Desde cada pestaña, pulsa **Ver oportunidad** y verifica que el detalle corresponda a su captura y registro.
2. Comprueba **Oportunidades activas**. En un alcance con solo estos dos registros el valor esperado es **1**. Si hay otros registros, compara el total antes del primer alta, después del primer alta y después del segundo. El incremento esperado es uno en total.
3. Si QA tiene registros históricos sin vínculo con el mismo correo y sin documentos en conflicto, repite la comparación con esos registros. Para probar el caso contrario, usa dos personas con datos distintos.

**Evidencia mínima** · Una tarjeta, dos pestañas que abren dos detalles distintos y cifra o variación observada.

## CRM-02 · Capturas editables

1. Como administrador, entra a **Admin → Capturas**. Busca **Sesión Estratégica**, **Money Map** y **Money Flow**. En una instalación inicial se crean con niveles 1, 2 y 3. Si el cliente ya editó el catálogo, usa la configuración aprobada para ese entorno.
2. Edita el nivel de una captura de prueba. Guarda y recarga para comprobar que persiste. Confirma que las capturas activas aparecen en el formulario **Nuevo lead**. Si puedes probar desactivación, hazlo con una captura de prueba ya asociada. Verifica que deja de ofrecerse en nuevas altas y conserva la asociación anterior.

**Evidencia mínima** · Catálogo, cambio guardado tras recarga y disponibilidad del selector.

## CRM-03 · Origen separado de Captura

1. Abre **Origen del lead** en Pipeline y el filtro equivalente en Leads. Espera **Propio, Pauta, Influencer, Referido y UTM**. Comprueba que las ofertas y etiquetas históricas como Asesoría Gratuita y Método Vortex quedan fuera de la lista de opciones.
2. Selecciona **Propio** y comprueba que puedes encontrar un lead creado manualmente, independientemente de su captura. Si tienes datos preparados, aplica **UTM** y verifica que una campaña rastreada aparece bajo ese canal sin convertir su etiqueta en una opción del filtro. Compara tablero, tabla y resumen con filtros equivalentes.

**Evidencia mínima** · Opciones desplegadas, canal aplicado y resultado con datos de prueba conocidos. Si no hay una campaña preparada, deja la comprobación UTM de resultados como pendiente.

## CRM-04 · Nuevo lead manual

1. Desde Pipeline, con un rol habilitado, pulsa **Nuevo lead**. Ingresa nombre, correo y celular sintéticos y guarda.
2. Verifica que aparece en **Lead Nuevo** dentro del alcance correspondiente. Abre su detalle y comprueba los tres datos y origen **Propio**, asignado automáticamente. Si el botón está ausente, registra el rol antes de concluir que hay un fallo.

**Evidencia mínima** · Confirmación de guardado, registro visible al recargar y origen mostrado o comprobado con el filtro Propio.
