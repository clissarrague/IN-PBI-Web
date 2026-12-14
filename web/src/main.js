// Arranque: login con Firebase Authentication y perfil en usuarios/{uid} (rol: admin o lector).
import './styles.css'
import { login, perfiles, cuentas, tableros } from './firebase.js'
import { aplicarMarca, quitarSplash, company } from './marca.js'
import { iniciarApp } from './app.js'

const $ = (id) => document.getElementById(id)
let iniciada = false
let dejarDeEscuchar = null

aplicarMarca()

function mostrar(pantalla) {
  $('acceso').hidden = pantalla !== 'acceso'
  $('app').hidden = pantalla !== 'app'
}
function aviso(t, tipo = 'error') {
  const el = $('lMsg')
  el.textContent = t || ''
  el.hidden = !t
  el.className = 'mb-6 rounded-lg border px-4 py-3 text-sm ' + ({
    error: 'border-rose-200 bg-rose-50 text-rose-800',
    info: 'border-amber-200 bg-amber-50 text-amber-800',
    ok: 'border-emerald-200 bg-emerald-50 text-emerald-800'
  })[tipo]
}
function mostrarFormulario() {
  $('lCargando').hidden = true
  $('lForm').hidden = false
  mostrar('acceso')
  quitarSplash()
}

const ERRORES = {
  'auth/invalid-credential': 'Email o contraseña incorrectos.',
  'auth/invalid-email': 'El email no es válido.',
  'auth/user-disabled': 'Tu cuenta está deshabilitada. Contactá al administrador.',
  'auth/too-many-requests': 'Demasiados intentos. Esperá unos minutos y probá de nuevo.',
  'auth/popup-closed-by-user': '',
  'auth/cancelled-popup-request': ''
}
const textoError = (e) => (e && e.code in ERRORES ? ERRORES[e.code] : 'No se pudo iniciar sesión. Probá de nuevo.')

$('lForm').addEventListener('submit', async (e) => {
  e.preventDefault()
  aviso('')
  $('lBtn').disabled = true
  try {
    await login.conClave($('lEmail').value.trim().toLowerCase(), $('lClave').value)
  } catch (err) {
    aviso(textoError(err))
  } finally {
    $('lBtn').disabled = false
  }
})
$('lGoogle').addEventListener('click', async () => {
  aviso('')
  try { await login.conGoogle() } catch (err) { aviso(textoError(err)) }
})
$('lOlvide').addEventListener('click', async () => {
  const email = $('lEmail').value.trim()
  if (!email) return aviso('Escribí tu email y volvé a tocar “Olvidé mi contraseña”.', 'info')
  try {
    await login.recuperar(email)
    aviso(`Si ${email} tiene cuenta, te llega un correo para cambiar la contraseña.`, 'ok')
  } catch (err) { aviso(textoError(err)) }
})

const habilitado = (p) => !!p && ['admin', 'lector'].includes(p.rol) && p.activo === true

login.alCambiar(async (u) => {
  if (dejarDeEscuchar) { dejarDeEscuchar(); dejarDeEscuchar = null }
  if (!u) {
    // Al cerrar sesión con la app ya abierta se recarga, para no dejar datos en memoria.
    if (iniciada) return location.reload()
    return mostrarFormulario()
  }

  let perfil = null
  try { perfil = await perfiles.leer(u.uid) } catch (e) { console.error(e) }

  if (!habilitado(perfil)) {
    // Primera vez: queda registrado como "pendiente" para que un administrador lo habilite.
    if (!perfil) {
      try { await perfiles.registrarPendiente(u) } catch (e) { console.error(e) }
    }
    aviso(perfil && perfil.rol !== 'pendiente'
      ? 'Tu cuenta está desactivada. Contactá al administrador.'
      : `Tu usuario (${u.email}) todavía no tiene acceso al portal. Ya quedó registrado: un administrador tiene que habilitarlo en Usuarios.`, 'info')
    await login.salir()
    return mostrarFormulario()
  }

  // Si un administrador cambia el rol o desactiva la cuenta, la sesión se corta al instante
  // (las reglas de Firestore ya bloquean las lecturas; esto además cierra la app).
  dejarDeEscuchar = perfiles.escuchar(u.uid, (p) => {
    if (!habilitado(p)) {
      sessionStorage.setItem('revocado', '1')
      login.salir()
    } else if (p.rol !== perfil.rol) {
      location.reload()
    }
  }, (e) => console.error(e))

  mostrar('app')
  quitarSplash()
  if (!iniciada) {
    iniciada = true
    iniciarApp({ perfil: { ...perfil, uid: u.uid, email: u.email }, cuentas, perfiles, tableros, company, salir: () => login.salir() })
  }
})

if (sessionStorage.getItem('revocado')) {
  sessionStorage.removeItem('revocado')
  aviso('Tu sesión se cerró porque la cuenta fue modificada. Volvé a ingresar.', 'info')
}
