// Cloud Functions de IN-PBI-Web.
//
// crearBaseCliente: la llama la consola de clientes al guardar un cliente que todavía no tiene base.
// Hace lo mismo que scripts/alta-cliente.js, pero del lado del servidor (la cuenta de servicio nunca
// viaja al navegador):
//   1. crea la base Firestore cli-<id> en la misma ubicación que la base de control;
//   2. le publica las mismas reglas de seguridad que tiene la base de control;
//   3. marca el cliente con baseLista: true (habilita «Entrar» y el ingreso de sus usuarios).
// Solo la puede usar el superadministrador (claim "superadmin"). Se puede repetir sin problema.
import { onCall, HttpsError } from 'firebase-functions/v2/https'
import { initializeApp } from 'firebase-admin/app'
import { getFirestore } from 'firebase-admin/firestore'
import { GoogleAuth } from 'google-auth-library'

initializeApp()
const db = getFirestore()
const REGION = 'southamerica-east1'
const emulado = process.env.FUNCTIONS_EMULATOR === 'true'
const googleAuth = new GoogleAuth({ scopes: ['https://www.googleapis.com/auth/cloud-platform'] })

const proyecto = () => process.env.GCLOUD_PROJECT || JSON.parse(process.env.FIREBASE_CONFIG || '{}').projectId

/** Llamada autenticada a una API de Google Cloud con la cuenta de servicio de la función. */
async function api(metodo, url, cuerpo) {
  const token = await googleAuth.getAccessToken()
  const res = await fetch(url, {
    method: metodo,
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: cuerpo ? JSON.stringify(cuerpo) : undefined
  })
  const texto = await res.text()
  const datos = texto ? JSON.parse(texto) : {}
  if (!res.ok) {
    const err = new Error(datos.error?.message || texto || `HTTP ${res.status}`)
    err.status = res.status
    throw err
  }
  return datos
}

const esperar = (ms) => new Promise((r) => setTimeout(r, ms))

async function crearBase(p, baseDatos) {
  const control = await api('GET', `https://firestore.googleapis.com/v1/projects/${p}/databases/(default)`)
  let op
  try {
    op = await api('POST', `https://firestore.googleapis.com/v1/projects/${p}/databases?databaseId=${baseDatos}`, {
      type: 'FIRESTORE_NATIVE', locationId: control.locationId, deleteProtectionState: 'DELETE_PROTECTION_ENABLED'
    })
  } catch (e) {
    if (e.status === 409) return // ya existía
    throw e
  }
  while (op.name && !op.done) {
    await esperar(3000)
    op = await api('GET', `https://firestore.googleapis.com/v1/${op.name}`)
  }
  if (op.error) throw Object.assign(new Error(op.error.message), { status: 400 })
}

async function publicarReglas(p, baseDatos) {
  // Las mismas reglas que tiene publicadas la base de control (las de firestore.rules, vía firebase deploy).
  let origen
  for (const nombre of ['cloud.firestore/(default)', 'cloud.firestore']) {
    try { origen = await api('GET', `https://firebaserules.googleapis.com/v1/projects/${p}/releases/${nombre}`); break } catch { /* probar el otro nombre */ }
  }
  if (!origen) throw new HttpsError('failed-precondition', 'La base de control todavía no tiene reglas publicadas. Corré «firebase deploy --only firestore:rules» y probá de nuevo.')
  const release = `projects/${p}/releases/cloud.firestore/${baseDatos}`
  try {
    await api('PATCH', `https://firebaserules.googleapis.com/v1/${release}`, { release: { name: release, rulesetName: origen.rulesetName } })
  } catch {
    await api('POST', `https://firebaserules.googleapis.com/v1/projects/${p}/releases`, { name: release, rulesetName: origen.rulesetName })
  }
}

function traducir(e) {
  if (e instanceof HttpsError) return e
  console.error(e)
  const m = String(e.message || '')
  if (/billing|Blaze|plan/i.test(m)) {
    return new HttpsError('failed-precondition', 'El proyecto necesita el plan Blaze para tener una base por cliente (Firebase → Uso y facturación → Modificar plan).')
  }
  if (e.status === 403) {
    return new HttpsError('permission-denied', 'La cuenta de servicio de las Cloud Functions (…-compute@developer.gserviceaccount.com) no tiene permiso. En Google Cloud → IAM, dale los roles «Propietario de Cloud Datastore» y «Administrador de reglas de Firebase», esperá un par de minutos y reintentá.')
  }
  return new HttpsError('internal', `No se pudo crear la base: ${m}`)
}

export const crearBaseCliente = onCall({ region: REGION, timeoutSeconds: 540, memory: '256MiB' }, async (req) => {
  if (req.auth?.token?.superadmin !== true) {
    throw new HttpsError('permission-denied', 'Solo el superadministrador puede crear bases de clientes.')
  }
  const id = String(req.data?.id || '')
  if (!/^[a-z][a-z0-9-]{1,29}$/.test(id)) throw new HttpsError('invalid-argument', 'Identificador de cliente inválido.')

  const ref = db.collection('clientes').doc(id)
  const snap = await ref.get()
  if (!snap.exists) throw new HttpsError('not-found', `No existe el cliente «${id}».`)
  if (snap.data().baseLista === true) return { ok: true, yaEstaba: true }

  const baseDatos = `cli-${id}`
  // En los emuladores las bases se crean solas y todas usan firestore.rules.
  if (!emulado) {
    const p = proyecto()
    try {
      await crearBase(p, baseDatos)
      await publicarReglas(p, baseDatos)
    } catch (e) {
      throw traducir(e)
    }
  }
  await ref.update({ baseLista: true, actualizado: new Date().toISOString() })
  return { ok: true }
})
