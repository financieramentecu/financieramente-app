---
'financieramente-app': patch
---

### Corregido

- El Analista vuelve a liquidar registros y el Asistente conserva la distribución por defecto.
- Quien administra usuarios sin ser Administrador ya no puede editar su propia cuenta ni una cuenta Administrador.
- Marcar novedad respeta el alcance del rol y no se pueden asignar roles inactivos.

### Técnico

- New permissions `liquidacion.liquidar_archivo` and `configuracion.distribucion_defecto`.
