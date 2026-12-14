/**
 * Crea (o promueve) una cuenta administradora del portal.
 *
 *   node scripts/crear-admin.js admin@empresa.com "UnaClaveSegura123" "Nombre Apellido"
 *
 * Si el email ya tiene cuenta en Firebase Authentication (por ejemplo, entró con Google y quedó
 * "pendiente"), no se toca su contraseña: solo se le da rol admin y se lo activa.
 */
import { auth, db } from './firebase-admin.js'

const [emailArg, clave, nombre = ''] = process.argv.slice(2)
const email = String(emailArg || '').trim().toLowerCase()

if (!email || !clave) {
  console.error('Uso: node scripts/crear-admin.js <email> <contraseña> [nombre completo]')
  process.exit(1)
}
if (clave.length < 8) {
  console.error('La contraseña debe tener al menos 8 caracteres.')
  process.exit(1)
}

let usuario
try {
  usuario = await auth.getUserByEmail(email)
  console.log(`  La cuenta ${email} ya existía: se la promueve a administradora.`)
} catch (e) {
  if (e.code !== 'auth/user-not-found') throw e
  usuario = await auth.createUser({ email, password: clave, emailVerified: true, displayName: nombre || undefined })
}

const ref = db.collection('usuarios').doc(usuario.uid)
const previo = (await ref.get()).data() || {}
await ref.set({
  nombre: nombre || previo.nombre || usuario.displayName || '',
  email,
  rol: 'admin',
  activo: true,
  creado: previo.creado || new Date().toISOString()
})

console.log(`\n  Admin listo: ${email} (uid ${usuario.uid})\n  Ya podés entrar al portal.\n`)
process.exit(0)
