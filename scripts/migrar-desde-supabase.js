/**
 * Migra los datos de un portal anterior (un proyecto Supabase por cliente) a la base de ese cliente en
 * IN-PBI-Web. Se corre una vez por cliente, desde tu PC, después de darlo de alta (consola + alta-cliente.js):
 *
 *   cd scripts
 *   npm install
 *   node migrar-desde-supabase.js --cliente petroban --dry-run   # muestra qué haría, sin escribir nada
 *   node migrar-desde-supabase.js --cliente petroban             # migra
 *
 * Qué copia (a la base cli-<cliente>, salvo las cuentas que van a la base de control):
 *   profiles               -> Authentication (mismo uid) + usuarios/{uid} + cuentas/{uid} en control
 *                             (role viewer -> rol "lector")
 *   dashboards             -> tableros/{id}   (status production -> estado "produccion")
 *   dashboards.embed_url   -> tableros/{id}/privado/embed
 *   dashboard_permissions  -> tableros/{id}.lectores  (lista de uids)
 *
 * Contraseñas: la API de Supabase no las expone. Si querés que cada usuario siga entrando con su
 * contraseña de siempre, antes de migrar corré esto en Supabase > SQL Editor y guardá el resultado
 * (botón "Export" > JSON) como scripts/usuarios-supabase.json:
 *
 *   select id, email, encrypted_password from auth.users;
 *
 * Con ese archivo, los usuarios se importan con su hash bcrypt y entran con la misma contraseña.
 * Sin él, se crean sin contraseña y cada uno la define con "Olvidé mi contraseña" en el login.
 * El archivo tiene hashes de contraseñas: borralo después de migrar (ya está en .gitignore).
 *
 * Se puede correr más de una vez: pisa los documentos de Firestore y saltea las cuentas que ya existen.
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createClient } from '@supabase/supabase-js'

const aqui = path.dirname(fileURLToPath(import.meta.url))
const ARCHIVO_CLAVES = path.join(aqui, 'usuarios-supabase.json')

/** Lee profiles, dashboards y dashboard_permissions con la service_role key. */
export async function leerSupabase() {
  const { SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY } = process.env
  if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
    throw new Error('Faltan SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY en scripts/.env')
  }
  const sb = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })
  const leer = async (tabla, columnas) => {
    const { data, error } = await sb.from(tabla).select(columnas)
    if (error) throw new Error(`${tabla}: ${error.message}`)
    return data ?? []
  }
  const [profiles, dashboards, permisos] = await Promise.all([
    leer('profiles', 'id, email, full_name, role, is_active, created_at'),
    leer('dashboards', '*'),
    leer('dashboard_permissions', 'dashboard_id, profile_id, granted_at')
  ])
  return { profiles, dashboards, permisos }
}

/** Lee el export opcional de auth.users con los hashes de contraseña (id -> hash bcrypt). */
export function leerClaves(archivo = ARCHIVO_CLAVES) {
  if (!fs.existsSync(archivo)) return new Map()
  const filas = JSON.parse(fs.readFileSync(archivo, 'utf8'))
  return new Map(filas.filter((f) => f.id && f.encrypted_password).map((f) => [f.id, f.encrypted_password]))
}

/** Pasa el modelo de Supabase al de Firestore (sin escribir nada). */
export function transformar({ profiles, dashboards, permisos }) {
  const lectores = new Map()
  for (const p of permisos) {
    if (!lectores.has(p.dashboard_id)) lectores.set(p.dashboard_id, [])
    lectores.get(p.dashboard_id).push(p.profile_id)
  }
  const usuarios = profiles.map((p) => ({
    uid: p.id,
    datos: {
      nombre: p.full_name || '',
      email: String(p.email || '').toLowerCase(),
      rol: p.role === 'admin' ? 'admin' : 'lector',
      activo: p.is_active !== false,
      creado: p.created_at || new Date().toISOString()
    }
  }))
  const tableros = dashboards.map((d) => ({
    id: d.id,
    url: d.embed_url,
    datos: {
      nombre: d.name,
      descripcion: d.description || '',
      categoria: d.category || '',
      // La columna status llegó con una migración: si no está, el tablero ya estaba en uso real.
      estado: (d.status ?? 'production') === 'production' ? 'produccion' : 'testing',
      activo: d.is_active !== false,
      lectores: lectores.get(d.id) || [],
      creado: d.created_at || new Date().toISOString(),
      creadoPor: d.created_by || '',
      actualizado: new Date().toISOString()
    }
  }))
  return { usuarios, tableros }
}

/** Crea las cuentas en Authentication (conservando el uid) y escribe Firestore.
 *  db = base de control; base = base del cliente (cli-<cliente>). */
export async function escribirFirebase({ usuarios, tableros }, claves, { auth, db, base, cliente }) {
  const resumen = { cuentasNuevas: 0, cuentasExistentes: 0, conClave: 0, sinClave: 0, errores: [] }

  // 1. Cuentas. Las que traen hash se importan en lotes (bcrypt); las demás se crean sin contraseña.
  const existentes = new Set()
  for (let i = 0; i < usuarios.length; i += 100) {
    const r = await auth.getUsers(usuarios.slice(i, i + 100).map((u) => ({ uid: u.uid })))
    r.users.forEach((u) => existentes.add(u.uid))
  }
  const nuevos = usuarios.filter((u) => !existentes.has(u.uid))
  resumen.cuentasExistentes = usuarios.length - nuevos.length

  const conHash = nuevos.filter((u) => claves.has(u.uid))
  for (let i = 0; i < conHash.length; i += 1000) {
    const lote = conHash.slice(i, i + 1000)
    const r = await auth.importUsers(
      lote.map((u) => ({
        uid: u.uid, email: u.datos.email, emailVerified: true,
        displayName: u.datos.nombre || undefined, disabled: false,
        passwordHash: Buffer.from(claves.get(u.uid))
      })),
      { hash: { algorithm: 'BCRYPT' } }
    )
    r.errors.forEach((e) => resumen.errores.push(`${lote[e.index].datos.email}: ${e.error.message}`))
    resumen.conClave += r.successCount
  }
  for (const u of nuevos.filter((x) => !claves.has(x.uid))) {
    try {
      await auth.createUser({ uid: u.uid, email: u.datos.email, emailVerified: true, displayName: u.datos.nombre || undefined })
      resumen.sinClave++
    } catch (e) {
      resumen.errores.push(`${u.datos.email}: ${e.message}`)
    }
  }
  resumen.cuentasNuevas = resumen.conClave + resumen.sinClave

  // 2. Cuentas en la base de control: a qué cliente pertenece cada uid. Si un uid ya está asociado a
  //    OTRO cliente, no se lo pisa (cada usuario pertenece a un solo cliente).
  const ocupados = new Set()
  for (let i = 0; i < usuarios.length; i += 100) {
    const refs = usuarios.slice(i, i + 100).map((u) => db.collection('cuentas').doc(u.uid))
    const docs = await db.getAll(...refs)
    docs.forEach((d) => { if (d.exists && d.data().cliente !== cliente) ocupados.add(d.id) })
  }
  usuarios.filter((u) => ocupados.has(u.uid)).forEach((u) =>
    resumen.errores.push(`${u.datos.email}: ya pertenece a otro cliente; no se migró su perfil`))
  const propios = usuarios.filter((u) => !ocupados.has(u.uid))

  // 3. Firestore, en lotes de hasta 400 escrituras por base.
  const escribir = async (bd, escrituras) => {
    for (let i = 0; i < escrituras.length; i += 400) {
      const b = bd.batch()
      escrituras.slice(i, i + 400).forEach(([ref, datos]) => b.set(ref, datos))
      await b.commit()
    }
  }
  await escribir(db, propios.map((u) => [db.collection('cuentas').doc(u.uid),
    { cliente, email: u.datos.email, rol: u.datos.rol, activo: u.datos.activo }]))
  await escribir(base, [
    ...propios.map((u) => [base.collection('usuarios').doc(u.uid), u.datos]),
    ...tableros.flatMap((t) => [
      [base.collection('tableros').doc(t.id), { ...t.datos, lectores: t.datos.lectores.filter((x) => !ocupados.has(x)) }],
      [base.collection('tableros').doc(t.id).collection('privado').doc('embed'), { url: t.url }]
    ])
  ])
  return resumen
}

// ---------------------------------------------------------------------------
// Ejecución
// ---------------------------------------------------------------------------
if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const dryRun = process.argv.includes('--dry-run')
  const i = process.argv.indexOf('--cliente')
  const cliente = i > 0 ? process.argv[i + 1] : ''
  if (!cliente) {
    console.error('Uso: node migrar-desde-supabase.js --cliente <identificador> [--dry-run]')
    process.exit(1)
  }
  const { auth, db, baseCliente } = await import('./firebase-admin.js')
  const ficha = (await db.collection('clientes').doc(cliente).get()).data()
  if (!ficha || !ficha.baseLista) {
    console.error(`\n  El cliente «${cliente}» no existe o todavía no tiene base. Primero: node alta-cliente.js ${cliente}\n`)
    process.exit(1)
  }
  const base = baseCliente(cliente)

  const origen = await leerSupabase()
  const claves = leerClaves()
  const destino = transformar(origen)
  const nPermisos = destino.tableros.reduce((n, t) => n + t.datos.lectores.length, 0)

  console.log(`\n  Destino: ${ficha.nombre} (base ${ficha.baseDatos})`)
  console.log(`  Supabase: ${origen.profiles.length} usuarios, ${origen.dashboards.length} tableros, ${origen.permisos.length} permisos.`)
  console.log(`  Contraseñas: ${claves.size ? `${claves.size} hashes en usuarios-supabase.json` : 'sin usuarios-supabase.json (cada uno usará «Olvidé mi contraseña»)'}`)
  for (const u of destino.usuarios) console.log(`    usuario  ${u.datos.email.padEnd(36)} ${u.datos.rol}${u.datos.activo ? '' : ' (inactivo)'}${claves.has(u.uid) ? '' : ' · sin contraseña'}`)
  for (const t of destino.tableros) console.log(`    tablero  ${t.datos.nombre.padEnd(36)} ${t.datos.estado}${t.datos.activo ? '' : ' (inactivo)'} · ${t.datos.lectores.length} lector(es)`)

  if (dryRun) {
    console.log(`\n  --dry-run: no se escribió nada. Se migrarían ${nPermisos} permisos.\n`)
    process.exit(0)
  }

  const r = await escribirFirebase(destino, claves, { auth, db, base, cliente })
  console.log(`\n  Listo. Cuentas nuevas: ${r.cuentasNuevas} (${r.conClave} con su contraseña, ${r.sinClave} sin contraseña), ya existentes: ${r.cuentasExistentes}.`)
  console.log(`  Firestore: ${destino.usuarios.length} perfiles, ${destino.tableros.length} tableros, ${nPermisos} permisos.`)
  if (r.errores.length) {
    console.log(`\n  Errores (${r.errores.length}):`)
    r.errores.forEach((e) => console.log('    - ' + e))
  }
  if (claves.size) console.log('\n  Borrá scripts/usuarios-supabase.json: tiene los hashes de las contraseñas.')
  console.log('')
  process.exit(r.errores.length ? 1 : 0)
}
