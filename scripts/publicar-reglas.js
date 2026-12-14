/**
 * Publica firestore.rules en la base de control y en la base de TODOS los clientes.
 * Correrlo cada vez que cambien las reglas (firebase deploy --only firestore:rules solo publica la de control).
 *
 *   node scripts/publicar-reglas.js
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { db, api, proyecto, emulado } from './firebase-admin.js'

if (emulado) {
  console.log('Con los emuladores no hace falta: usan firestore.rules para todas las bases.')
  process.exit(0)
}

const aqui = path.dirname(fileURLToPath(import.meta.url))
const p = await proyecto()
const reglas = fs.readFileSync(path.join(aqui, '..', 'firestore.rules'), 'utf8')

const ruleset = await api('POST', `https://firebaserules.googleapis.com/v1/projects/${p}/rulesets`, {
  source: { files: [{ name: 'firestore.rules', content: reglas }] }
})

const clientes = (await db.collection('clientes').get()).docs.map((d) => d.data()).filter((c) => c.baseLista)
const bases = ['(default)', ...clientes.map((c) => c.baseDatos)]
let errores = 0

for (const base of bases) {
  // Mismo nombre que usa el CLI de Firebase al publicar: "cloud.firestore/<base>" (también para (default)).
  const release = `projects/${p}/releases/cloud.firestore/${base}`
  try {
    try {
      await api('PATCH', `https://firebaserules.googleapis.com/v1/${release}`, { release: { name: release, rulesetName: ruleset.name } })
    } catch {
      await api('POST', `https://firebaserules.googleapis.com/v1/projects/${p}/releases`, { name: release, rulesetName: ruleset.name })
    }
    console.log(`  ✓ ${base}`)
  } catch (e) {
    errores++
    console.error(`  ✗ ${base}: ${e.message}`)
  }
}

console.log(`\n  Reglas publicadas en ${bases.length - errores} de ${bases.length} bases.\n`)
process.exit(errores ? 1 : 0)
