# IN-PBI-Web: indicaciones para Claude

- Responder en español rioplatense (voseo).
- **Versión:** cada cambio que se publique sube `web/VERSION` en 0.01 (1.01 → 1.02 → … → 1.99 → 2.00), en el mismo
  commit del cambio. Ese número se ve en el menú del usuario («Superadministrador · v1.02») junto a «Actualizar versión».
- El usuario actualiza su copia con GitHub Desktop (`C:\IN-PBI-Web`) y publica con doble clic en `publicar.cmd`.
- Antes de commitear: `npm --prefix web run build` y, si cambian las reglas, las pruebas de `web/test/reglas.test.js`.
