---
'financieramente-app': patch
---

### Mejorado

- Actualiza el nombre de la aplicación a Money Hub en las pantallas y los correos, y renueva el logotipo conservando el símbolo original.

### Técnico

- Rebrand UI copy, email templates, docs and the `public/brand/logo-on-*.svg` logos to Money Hub.
- `SendGridConfig.getFromName` defaults to "Money Hub" and maps the legacy "Financieramente" value until the QA/prod `SENDGRID_FROM_NAME` secrets are updated.
