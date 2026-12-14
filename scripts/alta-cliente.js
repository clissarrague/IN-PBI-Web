/**
 * Crea la base de datos de un cliente y la deja lista para usar.
 *
 *   node scripts/alta-cliente.js petroban
 *   node scripts/alta-cliente.js petroban --ubicacion southamerica-east1 --nombre "Petroban S.R.L" --sigla PBN --color "#4f46e5"
 *
 * Pasos (se puede repetir sin problema: saltea lo que ya está hecho):
 *   1. Si el cliente no existe en la consola (clientes/<id>), lo registra con los datos que se pasen.
 *   2. Crea la base Firestore cli-<id> (por defecto en southamerica-east1, igual que la de control).
 *   3. Le publica las reglas de seguridad (firestore.rules, el mismo archivo para todas las bases).
 *   4. Marca al cliente con baseLista: true, lo que habilita «Entrar» en la consola y el ingreso de sus usuarios.
 *
 * Requiere el plan Blaze en el proyecto (las bases Firestore adicionales no están en el plan gratuito)
 * y una cuenta de servicio con permisos de Firebase Admin (la que genera la consola de Firebase los tiene).
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { db, api, proyecto, emulado } from './firebase-admin.js'

const aqui = path.dirname(fileURLToPath(import.meta.url))
const args = process.argv.slice(2)
const opcion = (nombre, porDefecto) => {
  const i = args.indexOf(`--${nombre}`)
  return i >= 0 && args[i + 1] ? args[i + 1] : porDefecto
}
const id = String(args[0] || '').trim()

if (!/^[a-z][a-z0-9-]{1,29}$/.test(id)) {
  console.error('Uso: node scripts/alta-cliente.js <identificador> [--ubicacion southamerica-east1] [--nombre "..."] [--sigla XX] [--color "#rrggbb"]')
  console.error('El identificador: minúsculas, números y guiones, empezando con letra (2 a 30 caracteres).')
  process.exit(1)
}

const baseDatos = `cli-${id}`
const ubicacion = opcion('ubicacion', 'southamerica-east1')
const ref = db.collection('clientes').doc(id)
const paso = (n, t) => console.log(`\n  [${n}/4] ${t}`)

// 1. Registro en la consola
paso(1, `Cliente «${id}» en la consola`)
let cliente = (await ref.get()).data()
if (cliente) {
  console.log(`        Ya existe: ${cliente.nombre}`)
} else {
  const ahora = new Date().toISOString()
  cliente = {
    nombre: opcion('nombre', id), sigla: opcion('sigla', id.slice(0, 3).toUpperCase()), color: opcion('color', '#4f46e5'),
    logo: '', activo: true, baseDatos, baseLista: false, creado: ahora, actualizado: ahora
  }
  await ref.set(cliente)
  console.log(`        Registrado como «${cliente.nombre}». El logo y los colores se editan después en la consola.`)
}

if (emulado) {
  // Los emuladores crean las bases solas al usarlas y aplican las reglas de firebase.json a todas.
  paso(2, `Base ${baseDatos}: en el emulador se crea sola`)
  paso(3, 'Reglas: el emulador usa firestore.rules para todas las bases')
} else {
  const p = await proyecto()

  // 2. Base de datos
  paso(2, `Base ${baseDatos} (${ubicacion})`)
  try {
    let op = await api('POST', `https://firestore.googleapis.com/v1/projects/${p}/databases?databaseId=${baseDatos}`, {
      type: 'FIRESTORE_NATIVE', locationId: ubicacion, deleteProtectionState: 'DELETE_PROTECTION_ENABLED'
    })
    while (op.name && !op.done) {
      await new Promise((r) => setTimeout(r, 3000))
      op = await api('GET', `https://firestore.googleapis.com/v1/${op.name}`)
    }
    if (op.error) throw new Error(op.error.message)
    console.log('        Creada (con protección contra borrado).')
  } catch (e) {
    if (e.status !== 409) {
      if (e.status === 400 && /billing|Blaze/i.test(e.message)) {
        console.error('\n  El proyecto necesita el plan Blaze para tener más de una base Firestore.')
        console.error('  Consola de Firebase → engranaje → Uso y facturación → Detalles y configuración → Modificar plan.\n')
      }
      throw e
    }
    console.log('        Ya existía.')
  }

  // 3. Reglas
  paso(3, 'Reglas de seguridad')
  const reglas = fs.readFileSync(path.join(aqui, '..', 'firestore.rules'), 'utf8')
  const ruleset = await api('POST', `https://firebaserules.googleapis.com/v1/projects/${p}/rulesets`, {
    source: { files: [{ name: 'firestore.rules', content: reglas }] }
  })
  const release = `projects/${p}/releases/cloud.firestore/${baseDatos}`
  try {
    await api('PATCH', `https://firebaserules.googleapis.com/v1/${release}`, { release: { name: release, rulesetName: ruleset.name } })
  } catch {
    await api('POST', `https://firebaserules.googleapis.com/v1/projects/${p}/releases`, { name: release, rulesetName: ruleset.name })
  }
  console.log('        Publicadas.')
}

// 4. Listo
paso(4, 'Habilitar el cliente')
await ref.update({ baseLista: true, actualizado: new Date().toISOString() })
console.log(`        Listo. En la consola, «${cliente.nombre}» ya tiene el botón «Entrar».\n`)
process.exit(0)
