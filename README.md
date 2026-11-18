# PBN BI Portal

Portal web que embebe tableros de Power BI y controla **qué link ve cada usuario**, usando
Supabase Auth para las cuentas y una tabla puente usuario ↔ tablero para los permisos.
Sin RLS de Power BI y sin licencias adicionales.

## Stack

| Capa | Tecnología |
|---|---|
| Servidor | Node 20+ · Express 4 |
| Vistas | EJS (server-side rendering) |
| Estilos | Tailwind CSS 3 |
| Auth + datos | Supabase (Auth + Postgres) |
| Sesión | `express-session`, cookie httpOnly |

## Cómo funciona el control de acceso

1. El usuario se loguea contra **Supabase Auth** (`signInWithPassword`) — la validación pasa
   por el servidor Express, el browser nunca ve claves de Supabase.
2. Express guarda la sesión en una cookie firmada `httpOnly` y revalida el perfil contra la
   base **en cada request**: si desactivás o borrás un usuario, su sesión muere al instante.
3. `dashboard_permissions` define, link por link, quién puede ver qué. Los `admin` ven todo.
4. El listado `/dashboards` **nunca incluye la `embed_url`**. El link de Power BI solo se
   inyecta en el `<iframe>` de `/dashboards/:id`, y recién después de validar el permiso.

> **Límite honesto del modelo "Publish to web":** ese link es público por diseño. Si un
> usuario con acceso copia el `src` del iframe desde las DevTools, puede compartirlo fuera del
> portal. El portal controla el *descubrimiento* y la *administración* del acceso, no hace
> imposible la refiltración. Si eso no alcanza, el camino es Power BI Embedded con service
> principal (embed tokens de corta vida) — el modelo de datos ya está preparado para migrar,
> solo cambia cómo se resuelve `embed_url` en `src/routes/dashboards.js`.

## Puesta en marcha

### 1. Supabase

Creá un proyecto en [supabase.com](https://supabase.com) y ejecutá
[`supabase/schema.sql`](supabase/schema.sql) en **SQL Editor**. Eso crea `profiles`,
`dashboards`, `dashboard_permissions`, el trigger de alta automática de perfiles, y activa
RLS sin políticas (la `anon key` queda sin acceso a nada).

### 2. Personalizar la empresa

Todo lo que identifica al cliente vive en [`company.config.js`](company.config.js):
nombre y sigla de la empresa, logo, dominio de email, textos del login y de la barra
superior, nombre de la cookie, paleta de colores y la pantalla de carga. Para armar el
portal de un cliente nuevo: cloná el repo, editá ese archivo, dejá los logos en
`public/img/` y recompilá el CSS (`npm run build:css`).

### 3. Variables de entorno

```bash
cp .env.example .env
```

Completá con los valores de **Project Settings › API**:

- `SUPABASE_URL`
- `SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY` — secreta, solo servidor
- `SESSION_SECRET` — generala con:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

### 4. Instalar y levantar

```bash
npm install
```

```bash
npm run dev
```

`npm run dev` compila Tailwind en watch y arranca Express con recarga. Para producción:
`npm run build:css && npm start`.

### 5. Primer administrador

```bash
node scripts/create-admin.js admin@empresa.com "TuClaveSegura123" "Nombre Apellido"
```

Después entrá a <http://localhost:3000/login>.

## Uso

**Como admin:**
- *Gestión* → cargá un tablero. La `embed_url` sale de Power BI:
  `Archivo › Insertar informe › Publicar en la web`, y copiás el `src` del iframe.
  Solo se aceptan URLs `https` de dominios `powerbi.com`.
- *Usuarios* → creá cuentas (email + contraseña inicial, ya confirmada), editá rol/estado
  inline, o eliminalas.
- *Permisos* (botón por usuario) → checkboxes agrupados por categoría; marcás los tableros
  que esa persona puede ver y guardás. El diff se aplica en la tabla puente.

**Como lector:** solo ve `/dashboards` con las tarjetas de los tableros asignados.

## Estructura

```
src/
  server.js              Express, helmet/CSP, sesión, montaje de routers
  lib/supabase.js        clientes anon (login) y service_role (datos)
  middleware/auth.js     requireAuth (revalida en cada request) y requireAdmin
  routes/
    auth.js              /login, /logout
    dashboards.js        /dashboards, /dashboards/:id  (chequeo de permiso)
    admin.js             /admin/dashboards, /admin/users, /admin/users/:id/permissions
  views/                 EJS + Tailwind
  styles/input.css       fuente de Tailwind
public/
  css/app.css            generado por Tailwind (gitignored)
  js/app.js              confirmaciones y toggle-all (la CSP bloquea inline handlers)
scripts/create-admin.js  bootstrap del primer admin
supabase/schema.sql      schema completo
```

## Pendientes conocidos para la v2

- **Store de sesiones**: hoy usa el `MemoryStore` de `express-session` — las sesiones se
  pierden al reiniciar y no escala a varias instancias. Para producción, `connect-pg-simple`
  contra el mismo Postgres.
- **CSRF**: los formularios no llevan token. Con `sameSite: lax` los POST cross-site quedan
  bloqueados por el browser, pero conviene agregar `csrf-csrf` o similar.
- **Rate limiting** en `/login` (`express-rate-limit`).
- **Log de auditoría**: quién abrió qué tablero y cuándo, y el histórico de cambios de permisos.
- **Reset de contraseña** self-service vía magic link de Supabase.
