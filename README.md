# PBN BI Portal

Portal web que embebe tableros de Power BI y controla **qué tablero ve cada usuario**.
Misma arquitectura que **TMS-Buldar Web**: app estática (Vite + JavaScript) que habla directo con
**Firebase Authentication** y **Firestore**, con la seguridad en [`firestore.rules`](firestore.rules)
y publicada en **Firebase Hosting**. No hay servidor propio.

| Carpeta | Contenido |
|---|---|
| [`web/`](web/) | App web (login, mis tableros, gestión, usuarios, permisos) |
| [`scripts/`](scripts/) | Scripts de administración con Firebase Admin: primer admin y migración desde Supabase |
| [`firestore.rules`](firestore.rules) | Reglas de seguridad (el control de acceso vive acá) |
| [`firebase.json`](firebase.json) | Hosting (con cabeceras de seguridad), reglas y emuladores |

## Stack

| Capa | Antes | Ahora |
|---|---|---|
| App | Express 4 + vistas EJS (render en servidor) | Vite + JS sin framework (SPA, navegación por `#hash`) |
| Estilos | Tailwind CSS 3 | Tailwind CSS 3 (mismos componentes) |
| Cuentas | Supabase Auth | Firebase Authentication (email/contraseña y Google) |
| Datos | Supabase Postgres + `service_role` en el servidor | Firestore + `firestore.rules` |
| Sesión | `express-session` en tabla `sessions` | La maneja Firebase Auth en el navegador |
| Hosting | Vercel (función serverless) | Firebase Hosting (estático) |

## Cómo funciona el control de acceso

1. Cada persona tiene una cuenta en **Authentication** y un perfil `usuarios/{uid}` con `rol`
   (`admin`, `lector` o `pendiente`) y `activo`.
2. Cada tablero es un documento `tableros/{id}` con la lista `lectores` (uids que lo pueden ver).
   El link de Power BI **no** está en ese documento: vive aparte, en `tableros/{id}/privado/embed`.
3. Las reglas de Firestore se evalúan en **cada** lectura y escritura:
   - un lector solo puede listar y abrir los tableros donde figura en `lectores`;
   - el link solo lo lee quien puede ver el tablero, y solo si el tablero está activo;
   - solo un admin crea, edita o borra tableros, usuarios y permisos;
   - con `activo: false` (o rol `pendiente`) no se lee nada, aunque la cuenta siga figurando en `lectores`.
4. La app además escucha el propio perfil: si un admin desactiva la cuenta o le cambia el rol,
   la sesión abierta se cierra al instante.
5. Quien entra con Google sin estar dado de alta queda registrado como **pendiente** (sin acceso)
   y aparece en *Usuarios* como «Pidió acceso» hasta que un admin le asigna un rol.

> **Límite honesto del modelo "Publicar en la web":** ese link es público por diseño. En la versión
> anterior el iframe pasaba por un redirect del servidor para que el link no quedara escrito en el
> HTML; sin servidor propio, el `src` del iframe es el link de Power BI. Igual que antes, alguien con
> acceso a un tablero puede copiar el link desde las herramientas del navegador y compartirlo fuera
> del portal. El portal controla el *descubrimiento* y la *administración* del acceso. Si eso no
> alcanza, el camino es Power BI Embedded con service principal (embed tokens de corta vida), que
> requiere una Cloud Function para generar los tokens.

## Puesta en marcha

### 1. Proyecto de Firebase

En la [consola de Firebase](https://console.firebase.google.com), crear el proyecto del cliente y:

- **Firestore Database** → Crear base de datos (ubicación `southamerica-east1`, modo producción).
- **Authentication** → Comenzar → activar **Correo electrónico/contraseña** (y **Google** si se usa).
- **Configuración del proyecto → Tus apps → `</>`** → registrar "Portal BI Web" y copiar el `firebaseConfig`.
- Poner el ID del proyecto en [`.firebaserc`](.firebaserc) (hoy dice `pbn-bi-portal`).

### 2. Personalizar la empresa

Todo lo que identifica al cliente vive en [`web/company.config.js`](web/company.config.js): nombre y
sigla, logo, dominio de email, textos del login y de la barra superior, paleta de colores y pantalla
de carga. Los logos van en `web/public/img/`.

### 3. App web

```bash
cd web
npm install
cp .env.example .env     # completar con el firebaseConfig (no es secreto: viaja en la app)
npm run dev              # http://localhost:5173
```

### 4. Primer administrador

Con la clave de la cuenta de servicio (Configuración del proyecto → Cuentas de servicio → Generar
nueva clave privada) guardada como `scripts/service-account.json`:

```bash
cd scripts
npm install
cp .env.example .env     # completar FIREBASE_PROJECT_ID
node crear-admin.js admin@empresa.com "TuClaveSegura123" "Nombre Apellido"
```

### 5. Publicar

Desde la raíz del repo, con `npm install -g firebase-tools` y `firebase login`:

```bash
firebase deploy --only firestore:rules
```

```bash
npm --prefix web run build && firebase deploy --only hosting
```

## Migrar desde la versión con Supabase

[`scripts/migrar-desde-supabase.js`](scripts/migrar-desde-supabase.js) copia usuarios (con el mismo
uid), tableros, links y permisos. Completar `SUPABASE_URL` y `SUPABASE_SERVICE_ROLE_KEY` en
`scripts/.env` y correr primero en modo prueba:

```bash
cd scripts
node migrar-desde-supabase.js --dry-run
```

```bash
node migrar-desde-supabase.js
```

**Contraseñas:** para que cada usuario siga entrando con su contraseña de siempre, antes de migrar
correr en Supabase → SQL Editor `select id, email, encrypted_password from auth.users;`, exportar el
resultado como JSON a `scripts/usuarios-supabase.json` y borrarlo después de migrar (tiene los hashes
y está en `.gitignore`). Sin ese archivo, los usuarios se crean sin contraseña y cada uno la define
con **Olvidé mi contraseña** en el login.

## Uso

**Como admin:**
- *Gestión* → matriz tableros × usuarios: marcás en cada cruce quién ve qué y guardás.
  *+ Nuevo tablero* para cargar uno: la URL sale de Power BI (`Archivo › Insertar informe › Publicar
  en la web`, el `src` del iframe). Solo se aceptan URLs `https` de `powerbi.com` (lo validan también
  las reglas).
- *Usuarios* → crear cuentas (email + contraseña inicial), editar nombre/rol/activo, habilitar a
  quien pidió acceso, o eliminarlas del portal. Eliminar borra el perfil y sus permisos; la cuenta
  de acceso se borra desde la consola de Firebase → Authentication.
- *Permisos* (botón por usuario) → los tableros de esa persona, agrupados por categoría.

**Como lector:** ve *Mis tableros* con los tableros asignados, con filtro Producción / Testing /
Ejemplos y búsqueda por nombre.

**Ejemplos (opcional):** imágenes de una carpeta pública de Google Drive (`VITE_GOOGLE_DRIVE_FOLDER_ID`
y `VITE_GOOGLE_DRIVE_API_KEY` en `web/.env`). La API key viaja en la app: restringila en Google Cloud
a la Drive API y al dominio del portal.

## Datos (Firestore)

| Documento | Campos | Quién escribe |
|---|---|---|
| `usuarios/{uid}` | `nombre`, `email`, `rol`, `activo`, `creado` | Admins (y el propio usuario, solo para registrarse como `pendiente`) |
| `tableros/{id}` | `nombre`, `descripcion`, `categoria`, `estado` (`testing`/`produccion`), `activo`, `lectores[]` | Admins |
| `tableros/{id}/privado/embed` | `url` | Admins |

## Pruebas

Reglas de seguridad, con los emuladores de Firebase (requiere Java):

```bash
firebase emulators:exec --only firestore "npm --prefix web run test:reglas"
```

Para usar la app contra los emuladores: `VITE_USE_EMULATORS=true` en `web/.env` y
`firebase emulators:start --only auth,firestore`. Los scripts usan los emuladores si están definidas
`FIRESTORE_EMULATOR_HOST=127.0.0.1:8080` y `FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099`.

## Estructura

```
firestore.rules              reglas de seguridad (todo el control de acceso)
firebase.json                hosting + cabeceras (CSP), reglas, emuladores
web/
  index.html                 pantalla de carga, login y contenedor de la app
  company.config.js          personalización por empresa
  src/main.js                login, perfil y corte de sesión al desactivar
  src/app.js                 pantallas y navegación (#tableros, #tablero/<id>, #admin/...)
  src/firebase.js            conexión y acceso a datos
  src/marca.js               logo, textos y pantalla de carga
  src/drive.js               ejemplos desde Google Drive
  src/styles.css             Tailwind + componentes
  test/reglas.test.js        pruebas de firestore.rules
scripts/
  crear-admin.js             primer admin (o promover uno existente)
  migrar-desde-supabase.js   migración de datos desde la versión anterior
```
