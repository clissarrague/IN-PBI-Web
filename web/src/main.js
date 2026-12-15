// Arranque de IN-PBI-Web.
// 1. Login con Firebase Authentication (una sola URL para todos los clientes).
// 2. Superadmin (claim "superadmin"): consola de clientes, y desde ahí entra a cualquier cliente.
// 3. Resto: cuentas/{uid} en la base de control dice de qué cliente es; se abre la base de ese cliente
//    (cli-<cliente>) y se lee su perfil (rol admin o lector).
import './styles.css'
import { login, cuentas, control, abrirCliente } from './firebase.js'
import { aplicarMarca, aplicarColor, quitarSplash, company } from './marca.js'
import { iniciarApp } from './app.js'
import { iniciarConsola } from './consola.js'
import { instalarMenu } from './menu.js'
import { instalarOjos } from './ojo.js'
import { instalarLogos } from './marca.js'

const $ = (id) => document.getElementById(id)
const CLAVE_CLIENTE = 'inpbi.cliente' // cliente que el superadmin eligió en la consola (por pestaña)
let iniciada = false
const suscripciones = []

aplicarMarca()
instalarMenu()
instalarOjos()
instalarLogos()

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
// Cierra la sesión mostrando un motivo en el login (sobrevive a la recarga que hace el cierre).
function cortar(motivo) {
  sessionStorage.setItem('motivo', motivo)
  return login.salir()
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

// Abre la app de un cliente. Devuelve un motivo (texto) si no se puede entrar.
async function abrir(u, cliente, superadmin) {
  if (!cliente) return 'Tu cliente ya no existe en el portal. Contactá al administrador.'
  if (!cliente.baseLista) return `El portal de ${cliente.nombre} todavía se está configurando. Probá más tarde.`
  if (!cliente.activo && !superadmin) return `El acceso de ${cliente.nombre} está suspendido. Contactá al administrador.`

  const { perfiles, tableros } = abrirCliente(cliente)
  let perfil
  if (superadmin) {
    perfil = { nombre: u.displayName || u.email, email: u.email, rol: 'admin' }
  } else {
    try { perfil = await perfiles.leer(u.uid) } catch (e) { console.error(e) }
    if (!habilitado(perfil)) return 'Tu cuenta está desactivada. Contactá al administrador.'

    // Si un administrador desactiva la cuenta, le cambia el rol o suspende al cliente, la sesión se corta
    // al instante (las reglas de Firestore ya bloquean las lecturas; esto además cierra la app).
    suscripciones.push(perfiles.escuchar(u.uid, (p) => {
      if (!habilitado(p)) cortar('Tu sesión se cerró porque la cuenta fue modificada. Volvé a ingresar.')
      else if (p.rol !== perfil.rol) location.reload()
    }, (e) => { console.error(e); cortar('Tu sesión se cerró porque la cuenta fue modificada. Volvé a ingresar.') }))
    suscripciones.push(control.escucharCliente(cliente.id, (c) => {
      if (!c || !c.activo) cortar(`El acceso de ${cliente.nombre} está suspendido. Contactá al administrador.`)
    }, (e) => console.error(e)))
  }

  aplicarColor(cliente.color)
  mostrar('app')
  quitarSplash()
  iniciarApp({
    perfil: { ...perfil, uid: u.uid, email: u.email },
    cliente, superadmin, cuentas, perfiles, tableros,
    salir: () => { sessionStorage.removeItem(CLAVE_CLIENTE); login.salir() },
    irConsola: () => { sessionStorage.removeItem(CLAVE_CLIENTE); location.hash = '#consola'; location.reload() }
  })
  return null
}

login.alCambiar(async (u) => {
  while (suscripciones.length) suscripciones.pop()()
  if (!u) {
    // Al cerrar sesión con la app ya abierta se recarga, para no dejar datos en memoria.
    if (iniciada) return location.reload()
    return mostrarFormulario()
  }
  if (iniciada) return
  iniciada = true

  let motivo = null
  try {
    if (await login.esSuperadmin(u)) {
      const elegido = sessionStorage.getItem(CLAVE_CLIENTE)
      if (elegido) {
        motivo = await abrir(u, await control.leerCliente(elegido), true)
        if (motivo) sessionStorage.removeItem(CLAVE_CLIENTE)
      }
      if (!elegido || motivo) {
        mostrar('app')
        quitarSplash()
        iniciarConsola({
          usuario: u, control,
          salir: () => login.salir(),
          entrar: (id) => { sessionStorage.setItem(CLAVE_CLIENTE, id); location.hash = '#tableros'; location.reload() }
        })
        return
      }
      return
    }

    const cuenta = await control.leerCuenta(u.uid)
    if (!cuenta) {
      motivo = `Tu usuario (${u.email}) no está asociado a ningún cliente de ${company.app.name}. Pedile acceso al administrador.`
    } else {
      motivo = await abrir(u, await control.leerCliente(cuenta.cliente), false)
    }
  } catch (e) {
    console.error(e)
    motivo = e && e.code === 'permission-denied'
      ? 'Tu cuenta no tiene acceso al portal. Contactá al administrador.'
      : 'No se pudo abrir el portal. Probá de nuevo en unos minutos.'
  }

  if (motivo) {
    aviso(motivo, 'info')
    iniciada = false
    await login.salir()
    mostrarFormulario()
  }
})

const motivoPrevio = sessionStorage.getItem('motivo')
if (motivoPrevio) {
  sessionStorage.removeItem('motivo')
  aviso(motivoPrevio, 'info')
}
