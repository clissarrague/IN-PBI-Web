/**
 * Crea (o promueve) una cuenta superadministradora de IN-PBI-Web: entra a la consola de clientes y a
 * cualquier cliente como administrador.
 *
 *   node scripts/crear-superadmin.js vos@imprintingnow.com "UnaClaveSegura123" "Nombre Apellido"
 *
 * Si el email ya tiene cuenta, no se toca su contraseña: solo se le agrega el permiso.
 * Para quitarlo:  node scripts/crear-superadmin.js vos@imprintingnow.com --quitar
 *
 * El permiso es un "custom claim" del token de Firebase: si la persona ya tenía la sesión abierta,
 * tiene que salir y volver a entrar para que se aplique.
 */
import { auth } from './firebase-admin.js'

const [emailArg, clave, nombre = ''] = process.argv.slice(2)
const email = String(emailArg || '').trim().toLowerCase()
const quitar = clave === '--quitar'

if (!email || !clave) {
  console.error('Uso: node scripts/crear-superadmin.js <email> <contraseña> [nombre completo]')
  console.error('     node scripts/crear-superadmin.js <email> --quitar')
  process.exit(1)
}

let usuario
try {
  usuario = await auth.getUserByEmail(email)
} catch (e) {
  if (e.code !== 'auth/user-not-found') throw e
  if (quitar) { console.error(`No existe la cuenta ${email}.`); process.exit(1) }
  if (clave.length < 8) { console.error('La contraseña debe tener al menos 8 caracteres.'); process.exit(1) }
  usuario = await auth.createUser({ email, password: clave, emailVerified: true, displayName: nombre || undefined })
  console.log(`  Cuenta creada: ${email}`)
}

const claims = { ...(usuario.customClaims || {}) }
if (quitar) delete claims.superadmin
else claims.superadmin = true
await auth.setCustomUserClaims(usuario.uid, claims)
if (!quitar && nombre && !usuario.displayName) await auth.updateUser(usuario.uid, { displayName: nombre })

console.log(quitar
  ? `\n  ${email} ya no es superadministrador.\n`
  : `\n  Superadmin listo: ${email} (uid ${usuario.uid}).\n  Entrá al portal: vas a ver la consola de clientes.\n`)
process.exit(0)
