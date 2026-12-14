// Conexión de los scripts con Firebase usando la cuenta de servicio (salta las reglas de Firestore).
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

const app = initializeApp(emulador ? { projectId } : { credential: applicationDefault(), projectId })
export const auth = getAuth(app)
export const db = getFirestore(app)
