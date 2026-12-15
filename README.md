# IN-PBI-Web

Portal multi-cliente de ImprintingNow que embebe tableros de Power BI y controla **qué tablero ve
cada usuario de cada cliente**. Misma arquitectura que **TMS-Buldar Web**: app estática (Vite +
JavaScript) que habla directo con **Firebase Authentication** y **Firestore**, con la seguridad en
[`firestore.rules`](firestore.rules) y publicada en **Firebase Hosting**. No hay servidor propio.

| Carpeta | Contenido |
|---|---|
| [`web/`](web/) | App web: consola de clientes, login, tableros, gestión, usuarios, permisos |
| [`functions/`](functions/) | Cloud Function `crearBaseCliente`: crea la base de un cliente al guardarlo en la consola |
| [`scripts/`](scripts/) | Scripts con Firebase Admin: superadmin, alta de base por cliente, reglas, migración |
| [`publicar.cmd`](publicar.cmd) | Doble clic en Windows: publica reglas, funciones y web |
| [`firestore.rules`](firestore.rules) | Reglas de seguridad (el control de acceso vive acá) |
| [`firebase.json`](firebase.json) | Hosting (con cabeceras de seguridad), reglas y emuladores |

## Arquitectura multi-cliente

Un solo proyecto de Firebase (`in-pbi-web`), una sola URL y **una base de Firestore por cliente**:

```
Firestore (default)          ← base de control
  clientes/{id}              nombre, sigla, color, logo, activo, baseDatos, baseLista
  cuentas/{uid}              cliente, email, rol, activo   (a qué cliente pertenece cada usuario)

Firestore cli-petroban       ← datos de Petroban
  usuarios/{uid}             nombre, email, rol (admin | lector), activo
  tableros/{id}              nombre, descripcion, tipo (tablero | coleccion), nPaginas, estado, activo, lectores[]
  tableros/{id}/privado/embed   url de Power BI (tablero)
  tableros/{id}/paginas/{n}     nombre, url, orden (cada tablero de una colección)

Firestore cli-<otro>         ← datos de otro cliente (misma estructura, base separada)
```

- **Superadministrador** (ImprintingNow): cuenta con el claim `superadmin` de Firebase Auth. Entra a
  la **Consola de clientes**, donde crea y edita clientes (nombre, sigla, color, logo, activo) y puede
  **entrar** a cualquier cliente para administrar sus tableros y usuarios.
- **Admin de un cliente**: administra tableros, usuarios y permisos **solo de su cliente**.
- **Lector**: ve los tableros que tiene asignados.

Cada usuario pertenece a **un** cliente. Al iniciar sesión la app lee `cuentas/{uid}`, abre la base
de su cliente y aplica su marca (logo y color).

### Por qué es seguro

- Las reglas de una base **no pueden leer otra base**: un usuario de Petroban no puede tocar
  `cli-acme` aunque modifique la app. Las reglas de cada base de cliente exigen un perfil activo
  **en esa misma base**, y los perfiles solo los crea un admin de ese cliente o el superadmin.
- En la base de control, cada usuario solo lee su propia cuenta y su propio cliente; solo el
  superadmin crea o modifica clientes.
- Suspender un cliente (*Activo* desmarcado en la consola) corta al instante las sesiones abiertas
  de sus usuarios y les impide volver a entrar. Los datos no se borran.
- Las pruebas de [`web/test/reglas.test.js`](web/test/reglas.test.js) verifican el aislamiento
  entre clientes, además de los permisos dentro de cada uno.

> **Plan Blaze:** Firestore permite varias bases por proyecto solo con el plan Blaze (pago por uso).
> Con el uso de un portal así el costo suele quedar dentro de la cuota gratuita, pero el proyecto
> necesita una cuenta de facturación asociada.

## Control de acceso dentro de un cliente

1. Cada tablero tiene la lista `lectores` (uids que lo pueden ver). El link de Power BI **no** está
   en ese documento: vive aparte, en `tableros/{id}/privado/embed`.
2. Las reglas se evalúan en **cada** lectura y escritura:
   - un lector solo lista y abre los tableros donde figura en `lectores`;
   - el link solo lo lee quien puede ver el tablero, y solo si el tablero está activo;
   - solo un admin (o el superadmin) crea, edita o borra tableros, usuarios y permisos;
   - con `activo: false` no se lee nada, aunque la cuenta siga figurando en `lectores`.
3. La app escucha el propio perfil y el cliente: si un admin desactiva la cuenta, o el superadmin
   suspende el cliente, la sesión abierta se cierra al instante.
4. No hay autorregistro: quien entra (con email o con Google) sin cuenta dada de alta por un admin
   ve «Tu usuario no está asociado a ningún cliente de IN-PBI-Web».

> **Límite del modelo "Publicar en la web" de Power BI:** ese link es público por diseño. Sin
> servidor propio, el `src` del iframe es el link de Power BI: alguien con acceso a un tablero puede
> copiarlo desde las herramientas del navegador y compartirlo fuera del portal. El portal controla
> el *descubrimiento* y la *administración* del acceso. Si eso no alcanza, el camino es Power BI
> Embedded con service principal (tokens de corta vida), que requiere una Cloud Function.

## Puesta en marcha

### 1. Proyecto de Firebase

En la [consola de Firebase](https://console.firebase.google.com), crear el proyecto **`in-pbi-web`**
(si ese ID no está disponible, usar otro y cambiarlo en [`.firebaserc`](.firebaserc)) y:

- **Plan Blaze**: Uso y facturación → Modificar plan (necesario para las bases por cliente).
- **Firestore Database** → Crear base de datos (ubicación `southamerica-east1`, modo producción).
  Esta es la base de control `(default)`.
- **Authentication** → Comenzar → activar **Correo electrónico/contraseña** (y **Google** si se usa).
- **Configuración del proyecto → Tus apps → `</>`** → registrar "IN-PBI-Web" y copiar el `firebaseConfig`.
- **Configuración del proyecto → Cuentas de servicio → Generar nueva clave privada**: guardarla como
  `scripts/service-account.json`. **Es secreta**: no se sube al repo (está en `.gitignore`) ni se comparte.

### 2. App web

```bash
cd web
npm install
cp .env.example .env     # completar con el firebaseConfig (no es secreto: viaja en la app)
npm run dev              # http://localhost:5173
```

Para publicar no hace falta `.env`: `npm run build` usa [`web/.env.production`](web/.env.production),
que ya tiene la configuración del proyecto `in-pbi-web`.

La marca del proveedor (ImprintingNow: logo del login y pantalla de carga) y los textos generales
están en [`web/company.config.js`](web/company.config.js). La marca de cada cliente se carga desde la consola.

### 3. Scripts de administración

```bash
cd scripts
npm install
cp .env.example .env     # FIREBASE_PROJECT_ID=in-pbi-web y la ruta a service-account.json
```

### 4. Publicar reglas, funciones y app

Con `npm install -g firebase-tools` y `firebase login` hechos una vez, doble clic en
[`publicar.cmd`](publicar.cmd) (o, desde la raíz del repo):

```bash
npm --prefix functions install
```

```bash
npm --prefix web install && npm --prefix web run build
```

```bash
firebase deploy --only firestore:rules,functions,hosting
```

La primera vez que se publican las funciones, Firebase activa sus APIs y puede preguntar cuántos días
guardar las imágenes de las funciones: aceptar el valor que propone.

### 5. Superadministrador

```bash
node scripts/crear-superadmin.js tu@imprintingnow.com "TuClaveSegura123" "Tu Nombre"
```

Para quitarle el permiso a alguien: `node scripts/crear-superadmin.js email@x.com --quitar`.

### 6. Dar de alta un cliente

1. Entrar al portal como superadmin → **+ Nuevo cliente** → nombre, identificador (por ejemplo
   `petroban`; no se puede cambiar después), sigla, color y logo → **Crear cliente**.
2. Al guardar, la Cloud Function `crearBaseCliente` crea su base `cli-petroban` (en la misma ubicación
   que la base de control), le publica las mismas reglas y habilita **Entrar**. Tarda alrededor de un
   minuto; la consola muestra el avance. Si falla, el cliente queda con **Crear base de datos** /
   **Reintentar** y el motivo.
3. **Entrar →** y crear el primer admin del cliente en *Usuarios*. Desde ahí, ese admin gestiona
   su portal solo.

La función corre del lado del servidor (la cuenta de servicio nunca viaja al navegador) y solo la puede
usar el superadmin. Usa la cuenta de servicio por defecto de las funciones, que en un proyecto nuevo
tiene el rol *Editor*; si se le quitó, la consola lo avisa.

Alternativa sin la función, desde la PC: `node scripts/alta-cliente.js petroban` hace lo mismo
(acepta `--ubicacion` y, si el cliente no existe, `--nombre`, `--sigla`, `--color`).

### 7. Cuando cambian las reglas

`firebase deploy --only firestore:rules` publica solo en la base de control. Para publicar en todas
(`publicar.cmd` lo hace solo si existe `scripts/service-account.json`):

```bash
node scripts/publicar-reglas.js
```

## Versiones

Igual que TMS-Buldar Web: el número de versión (1.01, 1.02, …) está en [`web/VERSION`](web/VERSION) y
sube 0.01 con cada cambio. Se ve debajo del nombre del usuario y en su menú, junto a la fecha de
compilación. **Actualizar versión** (en ese menú) recarga la app salteando lo que guardó el navegador
(como Ctrl+F5), para ver enseguida la versión recién publicada.

Para actualizar: GitHub Desktop → **Fetch origin** → **Pull origin** en `C:\IN-PBI-Web`, y doble clic en
`publicar.cmd`.

## Migrar los datos de Petroban desde Supabase

[`scripts/migrar-desde-supabase.js`](scripts/migrar-desde-supabase.js) copia usuarios (con el mismo
uid), tableros, links y permisos **a la base de un cliente**, que tiene que existir y tener la base
creada (paso 6). Completar `SUPABASE_URL` y `SUPABASE_SERVICE_ROLE_KEY` en `scripts/.env` y correr
primero en modo prueba:

```bash
node scripts/migrar-desde-supabase.js --cliente petroban --dry-run
```

```bash
node scripts/migrar-desde-supabase.js --cliente petroban
```

Se puede correr más de una vez. Si un email ya pertenece a otro cliente, ese usuario se saltea (y
se avisa) para no mezclar clientes. Los usuarios «pendientes» de la versión anterior no se migran.

**Contraseñas:** para que cada usuario siga entrando con su contraseña de siempre, antes de migrar
correr en Supabase → SQL Editor `select id, email, encrypted_password from auth.users;`, exportar el
resultado como JSON a `scripts/usuarios-supabase.json` y **borrarlo después de migrar** (tiene los
hashes y está en `.gitignore`). Sin ese archivo, los usuarios se crean sin contraseña y cada uno la
define con **Olvidé mi contraseña** en el login. Conviene probar el ingreso con un usuario antes de
avisar a todos. No borrar el proyecto de Supabase hasta confirmar la migración.

## Uso

**Superadmin:** *Consola de clientes* → crear, editar, suspender clientes y **Entrar** a cada uno.
Dentro de un cliente aparece una franja «Estás viendo X como superadministrador» con
*← Volver a la consola*.

**Admin de cliente:**
- *Gestión* → matriz tableros × usuarios: marcás en cada cruce quién ve qué y guardás.
  **Nuevo** → **Tablero** para cargar uno: la URL sale de Power BI (`Archivo › Insertar informe › Publicar
  en la web`, el `src` del iframe; también se puede pegar el iframe completo). Solo se aceptan URLs
  `https` de `powerbi.com`. Tildando tableros a la izquierda aparece **Quitar** para eliminarlos.
- **Nuevo** → **Colección de tableros**: nombre, descripción y la lista de tableros (nombre + link de
  cada uno), que se puede ordenar con las flechas ↑ ↓. Quien la abre ve un tablero por vez, en ese orden,
  y los recorre con las flechas de abajo, la lista desplegable o las flechas del teclado. Los permisos
  se dan igual que a un tablero (en la matriz o en *Permisos* de cada usuario).
- *Usuarios* → crear cuentas (email + contraseña inicial), editar nombre/rol/activo o eliminarlas.
  Eliminar borra el perfil, sus permisos y su asociación al cliente; la cuenta de acceso en sí se
  borra desde la consola de Firebase → Authentication.

**Lector:** ve *Mis tableros*, con filtro Producción / Testing / Ejemplos y búsqueda por nombre.

**Ejemplos (opcional):** imágenes de una carpeta pública de Google Drive (`VITE_GOOGLE_DRIVE_FOLDER_ID`
y `VITE_GOOGLE_DRIVE_API_KEY` en `web/.env`). La API key viaja en la app: restringila en Google Cloud
a la Drive API y al dominio del portal.

## Pruebas

Reglas de seguridad (aislamiento entre clientes y permisos), con los emuladores de Firebase (requiere Java):

```bash
firebase emulators:exec --project demo-in-pbi-web --only firestore "npm --prefix web run test:reglas"
```

Para usar la app contra los emuladores: `VITE_USE_EMULATORS=true` y
`VITE_FIREBASE_PROJECT_ID=demo-in-pbi-web` en `web/.env`, y
`firebase emulators:start --project demo-in-pbi-web --only auth,firestore,functions` (antes,
`npm --prefix functions install`). Los scripts usan los
emuladores si están definidas `FIRESTORE_EMULATOR_HOST=127.0.0.1:8080` y
`FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099` (en ese modo `alta-cliente.js` no crea bases: el
emulador las crea solas).

## Estructura

```
firestore.rules              reglas de seguridad (base de control y bases de cliente)
firebase.json                hosting + cabeceras (CSP), reglas, emuladores
web/
  index.html                 pantalla de carga, login y contenedor de la app
  company.config.js          marca del proveedor y textos generales
  src/main.js                login, cuenta → cliente, corte de sesión
  VERSION                    número de versión (1.01, 1.02, ...)
  src/consola.js             consola de clientes (superadmin)
  src/menu.js                menú del usuario: Cambiar contraseña, Actualizar versión, Cerrar sesión
  src/app.js                 pantallas de un cliente (#tableros, #tablero/<id>, #admin/...)
  src/firebase.js            conexión, base de control y base de cada cliente
  src/marca.js               logo, colores por cliente y pantalla de carga
  src/drive.js               ejemplos desde Google Drive
  src/styles.css             Tailwind + componentes
  test/reglas.test.js        pruebas de firestore.rules
functions/
  index.js                   crearBaseCliente: crea la base de un cliente y le publica las reglas
scripts/
  crear-superadmin.js        dar o quitar el permiso de superadmin
  alta-cliente.js            crear la base de un cliente y publicarle las reglas
  publicar-reglas.js         publicar firestore.rules en todas las bases
  migrar-desde-supabase.js   migración de datos desde la versión anterior
  firebase-admin.js          conexión compartida de los scripts
```
