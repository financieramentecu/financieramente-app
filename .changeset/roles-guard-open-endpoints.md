---
'financieramente-app': patch
---

### Corregido

- Los catálogos, la lista de asesores y la carga masiva ya no responden a usuarios sin permisos; antes bastaba con haber iniciado sesión.

### Técnico

- `requireGrant` protects reads of shared catalogs (any permission), catalog and product writes (`configuracion.*`) and `carga-archivos` routes (`carga.masiva` / `carga.historial`).
