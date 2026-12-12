---
'financieramente-app': patch
---

### Mejorado

- El Pipeline del CRM mantiene la barra horizontal al pie del tablero y permite desplazarse con las flechas del teclado. Los encabezados quedan fijos al bajar y el resumen superior se puede plegar para aprovechar mejor el espacio.
- En el CRM, el asesor responsable del lead ahora se llama Money Strategist.

### Técnico

- Rework CRM pipeline board scrolling: sticky column headers, a horizontal scrollbar pinned to the board footer, keyboard arrow scrolling and a collapsible summary; dnd-kit uses `MouseSensor` and `TouchSensor` so touch devices keep native scrolling.
- Rename the "Money Strategy" UI copy to "Money Strategist" across CRM components, services and tests.
