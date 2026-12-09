---
'financieramente-app': patch
---

### Corregido

- Los permisos delegados de usuarios ya no permiten cambiar la contraseña, activar, desactivar ni asignar el rol de una cuenta Administrador.
- Un rol que solo puede crear negocios ya puede ajustar los datos del cliente durante la creación.
- El alcance configurado para editar negocios, comprobantes y novedades ahora se respeta al guardar.
- La pantalla de roles avisa cuando los cambios todavía no se aplican en el ambiente y no permite asignar roles personalizados.

### Técnico

- `usuarios.contrasena` joins the ADMIN-only grants; `admin-account-guard` centralizes the ADMIN account rules.
- Business writes apply the narrower of `negocios.ver` and the operation permission scope.
