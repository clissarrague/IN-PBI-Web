// Pruebas de firestore.rules contra el emulador de Firestore.
// Correr desde la raíz del repo:  firebase emulators:exec --only firestore "npm --prefix web run test:reglas"
import test, { before, after, beforeEach } from 'node:test'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing'
import { doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc, collection, query, where, arrayUnion } from 'firebase/firestore'

const reglas = readFileSync(fileURLToPath(new URL('../../firestore.rules', import.meta.url)), 'utf8')
const URL_PBI = 'https://app.powerbi.com/view?r=abc'
let env

before(async () => {
  env = await initializeTestEnvironment({ projectId: 'demo-pbn-bi', firestore: { rules: reglas, host: '127.0.0.1', port: 8080 } })
})
after(async () => { await env.cleanup() })

const perfil = (rol, activo = true) => ({ nombre: rol, email: `${rol}@x.com`, rol, activo, creado: '2026-01-01' })
const tablero = (extra = {}) => ({ nombre: 'Ventas', descripcion: '', categoria: 'Comercial', estado: 'produccion', activo: true, lectores: [], ...extra })

beforeEach(async () => {
  await env.clearFirestore()
  await env.withSecurityRulesDisabled(async (ctx) => {
    const d = ctx.firestore()
    await setDoc(doc(d, 'usuarios/admin1'), perfil('admin'))
    await setDoc(doc(d, 'usuarios/lector1'), perfil('lector'))
    await setDoc(doc(d, 'usuarios/lector2'), perfil('lector'))
    await setDoc(doc(d, 'usuarios/inactivo1'), perfil('lector', false))
    await setDoc(doc(d, 'usuarios/pend1'), perfil('pendiente', false))
    await setDoc(doc(d, 'tableros/t1'), tablero({ lectores: ['lector1', 'inactivo1', 'pend1'] }))
    await setDoc(doc(d, 'tableros/t1/privado/embed'), { url: URL_PBI })
    await setDoc(doc(d, 'tableros/t2'), tablero({ nombre: 'Costos', lectores: ['lector2'] }))
    await setDoc(doc(d, 'tableros/t2/privado/embed'), { url: URL_PBI })
    await setDoc(doc(d, 'tableros/t3'), tablero({ nombre: 'Viejo', activo: false, lectores: ['lector1'] }))
    await setDoc(doc(d, 'tableros/t3/privado/embed'), { url: URL_PBI })
  })
})

const como = (uid, email) => env.authenticatedContext(uid, email ? { email } : undefined).firestore()
const misTableros = (d, uid) => getDocs(query(collection(d, 'tableros'), where('lectores', 'array-contains', uid)))

test('Sin sesión o sin perfil no se lee nada', async () => {
  await assertFails(getDoc(doc(env.unauthenticatedContext().firestore(), 'tableros/t1')))
  await assertFails(getDoc(doc(como('desconocido'), 'tableros/t1')))
  await assertFails(getDoc(doc(como('desconocido'), 'tableros/t1/privado/embed')))
})

test('El lector solo lista y abre los tableros que tiene asignados', async () => {
  const d = como('lector1')
  const s = await assertSucceeds(misTableros(d, 'lector1'))
  if (s.size !== 2) throw new Error(`esperaba 2 tableros, llegaron ${s.size}`)
  await assertSucceeds(getDoc(doc(d, 'tableros/t1')))
  await assertSucceeds(getDoc(doc(d, 'tableros/t1/privado/embed')))
  await assertFails(getDoc(doc(d, 'tableros/t2')))
  await assertFails(getDoc(doc(d, 'tableros/t2/privado/embed')))
  // Sin filtro por "lectores" no puede listar toda la colección.
  await assertFails(getDocs(collection(d, 'tableros')))
  // Tampoco puede listar los de otro usuario.
  await assertFails(misTableros(d, 'lector2'))
})

test('El link de un tablero inactivo no lo lee el lector, sí el admin', async () => {
  await assertFails(getDoc(doc(como('lector1'), 'tableros/t3/privado/embed')))
  await assertSucceeds(getDoc(doc(como('admin1'), 'tableros/t3/privado/embed')))
})

test('Cuenta desactivada o pendiente no ve nada aunque figure en lectores', async () => {
  for (const u of ['inactivo1', 'pend1']) {
    await assertFails(getDoc(doc(como(u), 'tableros/t1')))
    await assertFails(getDoc(doc(como(u), 'tableros/t1/privado/embed')))
    await assertFails(misTableros(como(u), u))
  }
})

test('El admin lista todo y administra tableros y links', async () => {
  const d = como('admin1')
  const s = await assertSucceeds(getDocs(collection(d, 'tableros')))
  if (s.size !== 3) throw new Error(`esperaba 3 tableros, llegaron ${s.size}`)
  await assertSucceeds(setDoc(doc(d, 'tableros/nuevo'), tablero({ creado: 'x', creadoPor: 'admin1' })))
  await assertSucceeds(setDoc(doc(d, 'tableros/nuevo/privado/embed'), { url: URL_PBI }))
  await assertSucceeds(updateDoc(doc(d, 'tableros/t1'), { lectores: arrayUnion('lector2') }))
  await assertSucceeds(deleteDoc(doc(d, 'tableros/t2')))
})

test('Solo se aceptan links https de powerbi.com', async () => {
  const d = como('admin1')
  await assertFails(setDoc(doc(d, 'tableros/t1/privado/embed'), { url: 'https://evil.com/view' }))
  await assertFails(setDoc(doc(d, 'tableros/t1/privado/embed'), { url: 'http://app.powerbi.com/view' }))
  await assertFails(setDoc(doc(d, 'tableros/t1/privado/embed'), { url: 'https://powerbi.com.evil.com/x' }))
  await assertSucceeds(setDoc(doc(d, 'tableros/t1/privado/embed'), { url: 'https://app.powerbi.com/view?r=xyz' }))
})

test('Validación de campos del tablero', async () => {
  const d = como('admin1')
  await assertFails(setDoc(doc(d, 'tableros/x'), tablero({ nombre: '' })))
  await assertFails(setDoc(doc(d, 'tableros/x'), tablero({ estado: 'otro' })))
  await assertFails(setDoc(doc(d, 'tableros/x'), tablero({ embed_url: URL_PBI })))
})

test('El lector no puede tocar tableros, permisos ni links', async () => {
  const d = como('lector1')
  await assertFails(updateDoc(doc(d, 'tableros/t1'), { nombre: 'Otro' }))
  await assertFails(updateDoc(doc(d, 'tableros/t2'), { lectores: arrayUnion('lector1') }))
  await assertFails(setDoc(doc(d, 'tableros/t1/privado/embed'), { url: URL_PBI }))
  await assertFails(setDoc(doc(d, 'tableros/mio'), tablero({ lectores: ['lector1'] })))
})

test('Perfiles: cada uno lee el suyo; el admin lee y cambia todos', async () => {
  await assertSucceeds(getDoc(doc(como('lector1'), 'usuarios/lector1')))
  await assertFails(getDoc(doc(como('lector1'), 'usuarios/lector2')))
  await assertFails(updateDoc(doc(como('lector1'), 'usuarios/lector1'), { rol: 'admin' }))
  await assertSucceeds(getDocs(collection(como('admin1'), 'usuarios')))
  await assertSucceeds(updateDoc(doc(como('admin1'), 'usuarios/pend1'), { rol: 'lector', activo: true }))
  await assertFails(updateDoc(doc(como('admin1'), 'usuarios/lector1'), { rol: 'superadmin' }))
})

test('El admin no puede quitarse el rol, desactivarse ni borrarse', async () => {
  const d = como('admin1')
  await assertFails(updateDoc(doc(d, 'usuarios/admin1'), { rol: 'lector' }))
  await assertFails(updateDoc(doc(d, 'usuarios/admin1'), { activo: false }))
  await assertFails(deleteDoc(doc(d, 'usuarios/admin1')))
  await assertSucceeds(updateDoc(doc(d, 'usuarios/admin1'), { nombre: 'Otro nombre' }))
  await assertSucceeds(deleteDoc(doc(d, 'usuarios/lector2')))
})

test('Quien entra por primera vez se registra solo como pendiente e inactivo', async () => {
  const d = como('nuevo', 'nuevo@x.com')
  await assertFails(setDoc(doc(d, 'usuarios/nuevo'), { ...perfil('lector'), email: 'nuevo@x.com' }))
  await assertFails(setDoc(doc(d, 'usuarios/nuevo'), { ...perfil('pendiente', true), email: 'nuevo@x.com' }))
  await assertFails(setDoc(doc(d, 'usuarios/nuevo'), { ...perfil('pendiente', false), email: 'otro@x.com' }))
  await assertFails(setDoc(doc(d, 'usuarios/otro'), { ...perfil('pendiente', false), email: 'nuevo@x.com' }))
  await assertSucceeds(setDoc(doc(d, 'usuarios/nuevo'), { ...perfil('pendiente', false), email: 'nuevo@x.com' }))
})
