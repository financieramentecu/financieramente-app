---
'financieramente-app': patch
---

### Corregido

- El Asistente conserva la carga de archivos, la gestión de productos y de los catálogos de origen, y sigue viendo todo el menú de Administración (solo lectura donde antes solo escribía el Administrador).
- Al agregar permisos separados, los roles personalizados que tenían el permiso original lo conservan.

### Técnico

- New permissions `configuracion.ver` and `configuracion.catalogos_origen`; `carga.masiva` and `configuracion.productos` are now granted to ASISTENTE by default.
- `inheritSplitPermissions` (seed) copies a split permission to custom roles that held its origin (`PERMISSION_SPLITS`).
- Administración menu entries accept any of several permissions (read-only `configuracion.ver` or the writing one).
