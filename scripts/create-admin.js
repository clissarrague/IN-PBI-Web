/**
 * Crea (o promueve) la primera cuenta administradora.
 *
 *   node scripts/create-admin.js admin@empresa.com "UnaClaveSegura123" "Nombre Apellido"
 */
import 'dotenv/config'
import { supabaseAdmin } from '../src/lib/supabase.js'

const [email, password, fullName = ''] = process.argv.slice(2)

if (!email || !password) {
  console.error('Uso: node scripts/create-admin.js <email> <password> [nombre completo]')
  process.exit(1)
}

if (password.length < 8) {
  console.error('La contraseña debe tener al menos 8 caracteres.')
  process.exit(1)
}

const { data, error } = await supabaseAdmin.auth.admin.createUser({
  email: email.toLowerCase(),
  password,
  email_confirm: true,
  user_metadata: { full_name: fullName, role: 'admin' }
})

if (error) {
  console.error(`No se pudo crear el usuario: ${error.message}`)
  process.exit(1)
}

const { error: profileError } = await supabaseAdmin
  .from('profiles')
  .update({ role: 'admin', full_name: fullName, is_active: true })
  .eq('id', data.user.id)

if (profileError) {
  console.error(`Usuario creado pero falló el update del profile: ${profileError.message}`)
  process.exit(1)
}

console.log(`\n  Admin creado: ${email}\n  Ya podés entrar en /login\n`)
