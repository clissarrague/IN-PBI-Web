// Pruebas de firestore.rules (multi-cliente) contra el emulador de Firestore.
// Correr desde la raíz del repo:  firebase emulators:exec --only firestore "npm --prefix web run test:reglas"
//
// Se usan bases con nombre (cli-<cliente>) además de (default), por eso cada usuario de prueba es un
// cliente del SDK web conectado al emulador con un token simulado (mockUserToken).
import test, { before, after, beforeEach } from 'node:test'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing'
import { initializeApp, deleteApp } from 'firebase/app'
import {
  getFirestore, connectFirestoreEmulator, doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc,
  collection, query, where, arrayUnion, terminate
} from 'firebase/firestore'

const PROYECTO = 'demo-in-pbi-web'
const HOST = '127.0.0.1'
const PUERTO = 8080
const reglas = readFileSync(fileURLToPath(new URL('../../firestore.rules', import.meta.url)), 'utf8')
const URL_PBI = 'https://app.powerbi.com/view?r=abc'
const PBN = 'cli-petroban'
const OTRO = 'cli-otro'
let env
const abiertas = []

// Base `db` vista como `quien`: 'owner' (sin reglas), null (sin sesión) o { sub, ...claims }.
let n = 0
function base(db, quien) {
  const app = initializeApp({ projectId: PROYECTO, apiKey: 'x' }, `t${++n}`)
  const fs = db === '(default)' ? getFirestore(app) : getFirestore(app, db)
  const opts = quien === null ? {} : { mockUserToken: quien === 'owner' ? 'owner' : { email: `${quien.sub}@x.com`, ...quien } }
  connectFirestoreEmulator(fs, HOST, PUERTO, opts)
  abiertas.push([fs, app])
  return fs
}
const como = (db, sub, claims = {}) => base(db, { sub, user_id: sub, ...claims })
const control = (sub, claims) => como('(default)', sub, claims)

before(async () => {
  env = await initializeTestEnvironment({ projectId: PROYECTO, firestore: { rules: reglas, host: HOST, port: PUERTO } })
})
after(async () => {
  for (const [fs, app] of abiertas) { await terminate(fs); await deleteApp(app) }
  await env.cleanup()
})

const perfil = (rol, activo = true) => ({ nombre: rol, email: `${rol}@x.com`, rol, activo, creado: '2026-01-01' })
const tablero = (extra = {}) => ({ nombre: 'Ventas', descripcion: '', categoria: 'Comercial', estado: 'produccion', activo: true, lectores: [], ...extra })
const cliente = (id, extra = {}) => ({ nombre: id, sigla: 'X', color: '#4f46e5', logo: '', activo: true, baseDatos: `cli-${id}`, baseLista: false, creado: 'x', actualizado: 'x', ...extra })

beforeEach(async () => {
  for (const db of ['(default)', PBN, OTRO]) {
    await fetch(`http://${HOST}:${PUERTO}/emulator/v1/projects/${PROYECTO}/databases/${db}/documents`, { method: 'DELETE' })
  }
  const c = base('(default)', 'owner')
  await setDoc(doc(c, 'clientes/petroban'), cliente('petroban', { baseLista: true }))
  await setDoc(doc(c, 'clientes/otro'), cliente('otro', { baseLista: true }))
  await setDoc(doc(c, 'cuentas/admin1'), { cliente: 'petroban', email: 'a@x.com', rol: 'admin', activo: true })
  await setDoc(doc(c, 'cuentas/lector1'), { cliente: 'petroban', email: 'l@x.com', rol: 'lector', activo: true })
  await setDoc(doc(c, 'cuentas/otroAdmin'), { cliente: 'otro', email: 'o@x.com', rol: 'admin', activo: true })

  const p = base(PBN, 'owner')
  await setDoc(doc(p, 'usuarios/admin1'), perfil('admin'))
  await setDoc(doc(p, 'usuarios/lector1'), perfil('lector'))
  await setDoc(doc(p, 'usuarios/lector2'), perfil('lector'))
  await setDoc(doc(p, 'usuarios/inactivo1'), perfil('lector', false))
  await setDoc(doc(p, 'tableros/t1'), tablero({ lectores: ['lector1', 'inactivo1', 'otroAdmin'] }))
  await setDoc(doc(p, 'tableros/t1/privado/embed'), { url: URL_PBI })
  await setDoc(doc(p, 'tableros/t2'), tablero({ nombre: 'Costos', lectores: ['lector2'] }))
  await setDoc(doc(p, 'tableros/t2/privado/embed'), { url: URL_PBI })
  await setDoc(doc(p, 'tableros/t3'), tablero({ nombre: 'Viejo', activo: false, lectores: ['lector1'] }))
  await setDoc(doc(p, 'tableros/t3/privado/embed'), { url: URL_PBI })

  // Colección c1 (activa, de lector1) y c2 (inactiva, de lector1).
  await setDoc(doc(p, 'tableros/c1'), tablero({ nombre: 'Mensual', tipo: 'coleccion', nPaginas: 2, lectores: ['lector1'] }))
  await setDoc(doc(p, 'tableros/c1/paginas/p000'), { nombre: 'Ventas', url: URL_PBI, orden: 0 })
  await setDoc(doc(p, 'tableros/c1/paginas/p001'), { nombre: 'Costos', url: URL_PBI, orden: 1 })
  await setDoc(doc(p, 'tableros/c2'), tablero({ nombre: 'Archivo', tipo: 'coleccion', nPaginas: 1, activo: false, lectores: ['lector1'] }))
  await setDoc(doc(p, 'tableros/c2/paginas/p000'), { nombre: 'Viejo', url: URL_PBI, orden: 0 })

  const o = base(OTRO, 'owner')
  await setDoc(doc(o, 'usuarios/otroAdmin'), perfil('admin'))
  await setDoc(doc(o, 'tableros/x1'), tablero({ nombre: 'Del otro cliente' }))
})

const misTableros = (d, uid) => getDocs(query(collection(d, 'tableros'), where('lectores', 'array-contains', uid)))
const SUPER = { superadmin: true }

// ---------------------------------------------------------------- aislamiento entre clientes
test('Un usuario de un cliente no lee nada de la base de otro cliente', async () => {
  await assertFails(getDoc(doc(como(OTRO, 'admin1'), 'tableros/x1')))
  await assertFails(getDocs(collection(como(OTRO, 'admin1'), 'tableros')))
  await assertFails(getDoc(doc(como(OTRO, 'admin1'), 'usuarios/otroAdmin')))
  // Aunque figure en "lectores" de un tablero de Petroban, el admin del otro cliente no tiene perfil ahí.
  await assertFails(getDoc(doc(como(PBN, 'otroAdmin'), 'tableros/t1')))
  await assertFails(misTableros(como(PBN, 'otroAdmin'), 'otroAdmin'))
})

test('Las colecciones de cliente no existen en la base de control, ni las de control en la de cliente', async () => {
  await assertFails(getDoc(doc(control('admin1'), 'tableros/t1')))
  await assertFails(setDoc(doc(control('x', SUPER), 'tableros/t1'), tablero()))
  await assertFails(getDoc(doc(como(PBN, 'admin1'), 'clientes/petroban')))
  await assertFails(setDoc(doc(como(PBN, 'x', SUPER), 'cuentas/nuevo'), { cliente: 'petroban', email: 'n@x.com', rol: 'lector', activo: true }))
})

// ---------------------------------------------------------------- base de control
test('Cada usuario lee su cuenta y su cliente, no los de otros', async () => {
  const d = control('lector1')
  await assertSucceeds(getDoc(doc(d, 'cuentas/lector1')))
  await assertSucceeds(getDoc(doc(d, 'clientes/petroban')))
  await assertFails(getDoc(doc(d, 'clientes/otro')))
  await assertFails(getDoc(doc(d, 'cuentas/admin1')))
  await assertFails(getDocs(collection(d, 'clientes')))
  await assertFails(getDoc(doc(control('sinCuenta'), 'clientes/petroban')))
})

test('Solo el superadmin administra clientes; baseLista no se toca desde la web', async () => {
  const s = control('jefe', SUPER)
  await assertSucceeds(getDocs(collection(s, 'clientes')))
  await assertSucceeds(setDoc(doc(s, 'clientes/nuevo'), cliente('nuevo')))
  await assertFails(setDoc(doc(s, 'clientes/nuevo2'), cliente('nuevo2', { baseLista: true })))
  await assertFails(setDoc(doc(s, 'clientes/nuevo3'), cliente('nuevo3', { baseDatos: 'cli-petroban' })))
  await assertFails(setDoc(doc(s, 'clientes/Mal_Id'), cliente('Mal_Id')))
  await assertFails(setDoc(doc(s, 'clientes/nuevo4'), cliente('nuevo4', { color: 'rojo' })))
  await assertSucceeds(updateDoc(doc(s, 'clientes/petroban'), { nombre: 'Petroban S.R.L' }))
  await assertFails(updateDoc(doc(s, 'clientes/petroban'), { baseLista: false }))
  await assertFails(setDoc(doc(control('admin1'), 'clientes/nuevo'), cliente('nuevo')))
  await assertFails(updateDoc(doc(control('admin1'), 'clientes/petroban'), { nombre: 'Hackeado' }))
})

test('El admin de un cliente asocia cuentas solo a su cliente', async () => {
  const d = control('admin1')
  const nueva = (cli, rol = 'lector') => ({ cliente: cli, email: 'n@x.com', rol, activo: true })
  await assertSucceeds(setDoc(doc(d, 'cuentas/nuevo1'), nueva('petroban')))
  await assertFails(setDoc(doc(d, 'cuentas/nuevo2'), nueva('otro')))
  // No puede "robar" una cuenta de otro cliente ni pasarla a otro cliente.
  await assertFails(setDoc(doc(d, 'cuentas/otroAdmin'), nueva('petroban')))
  await assertFails(updateDoc(doc(d, 'cuentas/lector1'), { cliente: 'otro' }))
  await assertSucceeds(updateDoc(doc(d, 'cuentas/lector1'), { rol: 'admin' }))
  await assertFails(updateDoc(doc(d, 'cuentas/admin1'), { rol: 'lector' }))
  await assertFails(deleteDoc(doc(d, 'cuentas/admin1')))
  await assertSucceeds(deleteDoc(doc(d, 'cuentas/lector1')))
  // Un lector no asocia cuentas.
  await assertFails(setDoc(doc(control('lector1'), 'cuentas/nuevo3'), nueva('petroban')))
  await assertSucceeds(setDoc(doc(control('jefe', SUPER), 'cuentas/nuevo4'), nueva('otro', 'admin')))
})

// ---------------------------------------------------------------- base del cliente
test('Sin sesión o sin perfil no se lee nada', async () => {
  await assertFails(getDoc(doc(base(PBN, null), 'tableros/t1')))
  await assertFails(getDoc(doc(como(PBN, 'desconocido'), 'tableros/t1')))
  await assertFails(getDoc(doc(como(PBN, 'desconocido'), 'tableros/t1/privado/embed')))
})

test('El lector solo lista y abre los tableros que tiene asignados', async () => {
  const d = como(PBN, 'lector1')
  const s = await assertSucceeds(misTableros(d, 'lector1'))
  if (s.size !== 4) throw new Error(`esperaba 4 tableros, llegaron ${s.size}`)
  await assertSucceeds(getDoc(doc(d, 'tableros/t1')))
  await assertSucceeds(getDoc(doc(d, 'tableros/t1/privado/embed')))
  await assertFails(getDoc(doc(d, 'tableros/t2')))
  await assertFails(getDoc(doc(d, 'tableros/t2/privado/embed')))
  await assertFails(getDocs(collection(d, 'tableros')))
  await assertFails(misTableros(d, 'lector2'))
})

test('El link de un tablero inactivo no lo lee el lector, sí el admin', async () => {
  await assertFails(getDoc(doc(como(PBN, 'lector1'), 'tableros/t3/privado/embed')))
  await assertSucceeds(getDoc(doc(como(PBN, 'admin1'), 'tableros/t3/privado/embed')))
})

test('Cuenta desactivada no ve nada aunque figure en lectores', async () => {
  await assertFails(getDoc(doc(como(PBN, 'inactivo1'), 'tableros/t1')))
  await assertFails(getDoc(doc(como(PBN, 'inactivo1'), 'tableros/t1/privado/embed')))
  await assertFails(misTableros(como(PBN, 'inactivo1'), 'inactivo1'))
})

test('El admin del cliente lista todo y administra tableros, links y permisos', async () => {
  const d = como(PBN, 'admin1')
  const s = await assertSucceeds(getDocs(collection(d, 'tableros')))
  if (s.size !== 5) throw new Error(`esperaba 5 tableros, llegaron ${s.size}`)
  await assertSucceeds(setDoc(doc(d, 'tableros/nuevo'), tablero({ creado: 'x', creadoPor: 'admin1' })))
  await assertSucceeds(setDoc(doc(d, 'tableros/nuevo/privado/embed'), { url: URL_PBI }))
  await assertSucceeds(updateDoc(doc(d, 'tableros/t1'), { lectores: arrayUnion('lector2') }))
  await assertSucceeds(deleteDoc(doc(d, 'tableros/t2')))
})

test('El superadmin entra a cualquier cliente como administrador', async () => {
  for (const db of [PBN, OTRO]) {
    const d = como(db, 'jefe', SUPER)
    await assertSucceeds(getDocs(collection(d, 'tableros')))
    await assertSucceeds(getDocs(collection(d, 'usuarios')))
    await assertSucceeds(setDoc(doc(d, 'usuarios/nuevo'), perfil('admin')))
  }
  await assertSucceeds(getDoc(doc(como(PBN, 'jefe', SUPER), 'tableros/t3/privado/embed')))
  // Un claim distinto de true no alcanza.
  await assertFails(getDocs(collection(como(PBN, 'jefe', { superadmin: 'si' }), 'tableros')))
})

test('Solo se aceptan links https de powerbi.com', async () => {
  const d = como(PBN, 'admin1')
  await assertFails(setDoc(doc(d, 'tableros/t1/privado/embed'), { url: 'https://evil.com/view' }))
  await assertFails(setDoc(doc(d, 'tableros/t1/privado/embed'), { url: 'http://app.powerbi.com/view' }))
  await assertFails(setDoc(doc(d, 'tableros/t1/privado/embed'), { url: 'https://powerbi.com.evil.com/x' }))
  await assertSucceeds(setDoc(doc(d, 'tableros/t1/privado/embed'), { url: 'https://app.powerbi.com/view?r=xyz' }))
})

test('Validación de campos del tablero', async () => {
  const d = como(PBN, 'admin1')
  await assertFails(setDoc(doc(d, 'tableros/x'), tablero({ nombre: '' })))
  await assertFails(setDoc(doc(d, 'tableros/x'), tablero({ estado: 'otro' })))
  await assertFails(setDoc(doc(d, 'tableros/x'), tablero({ embed_url: URL_PBI })))
})

test('El lector no puede tocar tableros, permisos ni links', async () => {
  const d = como(PBN, 'lector1')
  await assertFails(updateDoc(doc(d, 'tableros/t1'), { nombre: 'Otro' }))
  await assertFails(updateDoc(doc(d, 'tableros/t2'), { lectores: arrayUnion('lector1') }))
  await assertFails(setDoc(doc(d, 'tableros/t1/privado/embed'), { url: URL_PBI }))
  await assertFails(setDoc(doc(d, 'tableros/mio'), tablero({ lectores: ['lector1'] })))
})

test('Perfiles: cada uno lee el suyo; el admin lee y cambia todos; nadie se registra solo', async () => {
  await assertSucceeds(getDoc(doc(como(PBN, 'lector1'), 'usuarios/lector1')))
  await assertFails(getDoc(doc(como(PBN, 'lector1'), 'usuarios/lector2')))
  await assertFails(updateDoc(doc(como(PBN, 'lector1'), 'usuarios/lector1'), { rol: 'admin' }))
  await assertFails(setDoc(doc(como(PBN, 'nuevo'), 'usuarios/nuevo'), perfil('lector')))
  await assertSucceeds(getDocs(collection(como(PBN, 'admin1'), 'usuarios')))
  await assertSucceeds(updateDoc(doc(como(PBN, 'admin1'), 'usuarios/inactivo1'), { activo: true }))
  await assertFails(updateDoc(doc(como(PBN, 'admin1'), 'usuarios/lector1'), { rol: 'superadmin' }))
})

test('El admin no puede quitarse el rol, desactivarse ni borrarse', async () => {
  const d = como(PBN, 'admin1')
  await assertFails(updateDoc(doc(d, 'usuarios/admin1'), { rol: 'lector' }))
  await assertFails(updateDoc(doc(d, 'usuarios/admin1'), { activo: false }))
  await assertFails(deleteDoc(doc(d, 'usuarios/admin1')))
  await assertSucceeds(updateDoc(doc(d, 'usuarios/admin1'), { nombre: 'Otro nombre' }))
  await assertSucceeds(deleteDoc(doc(d, 'usuarios/lector2')))
})

test('Colecciones: sus tableros los ven solo sus lectores, y solo si está activa', async () => {
  const paginas = (d, id) => getDocs(collection(d, `tableros/${id}/paginas`))
  const l1 = como(PBN, 'lector1')
  const s = await assertSucceeds(paginas(l1, 'c1'))
  if (s.size !== 2) throw new Error(`esperaba 2 páginas, llegaron ${s.size}`)
  await assertFails(paginas(l1, 'c2')) // colección inactiva
  await assertFails(paginas(como(PBN, 'lector2'), 'c1')) // no es lector de c1
  await assertFails(paginas(como(PBN, 'inactivo1'), 'c1'))
  await assertFails(paginas(como(PBN, 'otroAdmin'), 'c1')) // admin de otro cliente
  await assertSucceeds(paginas(como(PBN, 'admin1'), 'c2'))
  await assertSucceeds(paginas(como(PBN, 'jefe', SUPER), 'c2'))
})

test('Colecciones: solo el admin las arma, con nombre y link https de powerbi.com', async () => {
  const d = como(PBN, 'admin1')
  await assertSucceeds(setDoc(doc(d, 'tableros/c3'), tablero({ tipo: 'coleccion', nPaginas: 1, creado: 'x' })))
  await assertSucceeds(setDoc(doc(d, 'tableros/c3/paginas/p000'), { nombre: 'Uno', url: URL_PBI, orden: 0 }))
  await assertFails(setDoc(doc(d, 'tableros/c3/paginas/p001'), { nombre: 'Malo', url: 'https://evil.com/x', orden: 1 }))
  await assertFails(setDoc(doc(d, 'tableros/c3/paginas/p001'), { nombre: '', url: URL_PBI, orden: 1 }))
  await assertFails(setDoc(doc(d, 'tableros/c3/paginas/p001'), { nombre: 'Extra', url: URL_PBI, orden: 1, otro: 1 }))
  await assertFails(setDoc(doc(d, 'tableros/c4'), tablero({ tipo: 'carpeta' })))
  await assertSucceeds(deleteDoc(doc(d, 'tableros/c1/paginas/p001')))
  await assertFails(setDoc(doc(como(PBN, 'lector1'), 'tableros/c1/paginas/p002'), { nombre: 'X', url: URL_PBI, orden: 2 }))
  await assertFails(deleteDoc(doc(como(PBN, 'lector1'), 'tableros/c1/paginas/p000')))
})
