// Conexión de los scripts con Firebase usando la cuenta de servicio (salta las reglas de Firestore).
// db es la base de control ((default)); baseCliente(id) abre la base de un cliente (cli-<id>).
// Con FIRESTORE_EMULATOR_HOST y FIREBASE_AUTH_EMULATOR_HOST definidos, habla con los emuladores locales.
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import dotenv from 'dotenv'
import { initializeApp, applicationDefault } from 'firebase-admin/app'
import { getAuth } from 'firebase-admin/auth'
import { getFirestore } from 'firebase-admin/firestore'

// scripts/.env, se corra desde donde se corra.
const aqui = path.dirname(fileURLToPath(import.meta.url))
dotenv.config({ path: path.join(aqui, '.env') })

const cred = process.env.GOOGLE_APPLICATION_CREDENTIALS
if (cred && !path.isAbsolute(cred)) process.env.GOOGLE_APPLICATION_CREDENTIALS = path.join(aqui, cred)

const projectId = process.env.FIREBASE_PROJECT_ID || undefined
const emulador = process.env.FIRESTORE_EMULATOR_HOST || process.env.FIREBASE_AUTH_EMULATOR_HOST

if (!emulador && !cred) {
  console.error('\n[config] Falta GOOGLE_APPLICATION_CREDENTIALS en scripts/.env (ver scripts/.env.example).\n')
  process.exit(1)
}

export const emulado = Boolean(emulador)
export const app = initializeApp(emulador ? { projectId } : { credential: applicationDefault(), projectId })
export const auth = getAuth(app)
export const db = getFirestore(app)
export const baseCliente = (id) => getFirestore(app, `cli-${id}`)

/** ID del proyecto: el de scripts/.env o, si falta, el de la cuenta de servicio. */
export async function proyecto() {
  if (projectId) return projectId
  const fs = await import('node:fs')
  return JSON.parse(fs.readFileSync(process.env.GOOGLE_APPLICATION_CREDENTIALS, 'utf8')).project_id
}

/** Llamada autenticada a una API de Google Cloud con la cuenta de servicio. */
export async function api(metodo, url, cuerpo) {
  const { access_token: token } = await app.options.credential.getAccessToken()
  const res = await fetch(url, {
    method: metodo,
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: cuerpo ? JSON.stringify(cuerpo) : undefined
  })
  const texto = await res.text()
  const datos = texto ? JSON.parse(texto) : {}
  if (!res.ok) {
    const err = new Error(`${metodo} ${url} -> ${res.status}: ${datos.error?.message || texto}`)
    err.status = res.status
    throw err
  }
  return datos
}
