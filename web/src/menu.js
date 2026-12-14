// Menú del usuario (arriba a la derecha), igual que en TMS-Buldar Web: nombre, rol y versión;
// al tocarlo se abre con «Cambiar contraseña», «Actualizar versión» y «Cerrar sesión».
// La versión (1.01, 1.02, …) sale de web/VERSION y la fecha de compilación la pone Vite (vite.config.js).
import { esc } from './marca.js'

export const APP_VER = typeof __APP_VER__ !== 'undefined' ? __APP_VER__ : ''
const COMPILADO = typeof __VERSION__ !== 'undefined' ? new Date(__VERSION__) : null

const item = 'block w-full px-4 py-2 text-left text-sm text-slate-700 hover:bg-slate-50'

/** HTML del botón y del menú. clave: si muestra «Cambiar contraseña» (solo cuentas con contraseña). */
export function menuUsuario({ nombre, email, rol, clave = false, oscuro = false }) {
  const fecha = COMPILADO && !isNaN(COMPILADO)
    ? ` · del ${COMPILADO.toLocaleDateString('es-AR')} ${COMPILADO.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' })}`
    : ''
  return `
    <div class="relative" data-menu-wrap>
      <button type="button" class="flex items-center gap-2 rounded-lg px-2 py-1 text-right ${oscuro ? 'hover:bg-white/10' : 'hover:bg-slate-100'}" data-menu aria-haspopup="menu" aria-expanded="false">
        <span>
          <span class="block max-w-[11rem] truncate text-sm font-medium leading-tight ${oscuro ? 'text-white' : 'text-slate-900'}">${esc(nombre)}</span>
          <span class="block text-xs leading-tight ${oscuro ? 'text-white/75' : 'text-slate-500'}">${esc(rol)}${APP_VER ? ` · v${esc(APP_VER)}` : ''}</span>
        </span>
        <svg class="h-4 w-4 ${oscuro ? 'text-white/70' : 'text-slate-400'}" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true"><path fill-rule="evenodd" d="M5.23 7.21a.75.75 0 011.06.02L10 11.17l3.71-3.94a.75.75 0 111.08 1.04l-4.25 4.5a.75.75 0 01-1.08 0l-4.25-4.5a.75.75 0 01.02-1.06z" clip-rule="evenodd"/></svg>
      </button>
      <div class="absolute right-0 z-30 mt-2 w-64 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-lg" role="menu" data-menu-panel hidden>
        <div class="border-b border-slate-100 px-4 py-3">
          <p class="truncate text-sm font-medium text-slate-900">${esc(nombre)}</p>
          ${email && email !== nombre ? `<p class="truncate text-xs text-slate-500">${esc(email)}</p>` : ''}
        </div>
        <div class="py-1">
          ${clave ? `<a href="#cuenta/clave" role="menuitem" class="${item}">Cambiar contraseña</a>` : ''}
          <button type="button" role="menuitem" class="${item}" data-actualizar-version>Actualizar versión</button>
          <button type="button" role="menuitem" class="${item} !text-rose-600" data-salir>Cerrar sesión</button>
        </div>
        <p class="border-t border-slate-100 px-4 py-2 text-xs text-slate-400">Versión ${esc(APP_VER || '-')}${fecha}</p>
      </div>
    </div>`
}

// Equivale a Ctrl+F5: borra lo que haya guardado el navegador y vuelve a pedir la página.
export async function actualizarVersion() {
  try { if (window.caches) for (const k of await caches.keys()) await caches.delete(k) } catch { /* sin caché */ }
  location.replace(location.pathname + '?v=' + Date.now() + location.hash)
}

let instalado = false
/** Abre y cierra el menú (eventos delegados: la barra se redibuja con innerHTML). Se llama una vez. */
export function instalarMenu() {
  if (instalado) return
  instalado = true
  // Saca el ?v=... que deja «Actualizar versión» para que la dirección quede limpia.
  if (/[?&]v=\d+/.test(location.search)) history.replaceState(null, '', location.pathname + location.hash)

  const cerrar = () => document.querySelectorAll('[data-menu-panel]').forEach((p) => {
    p.hidden = true
    p.parentElement.querySelector('[data-menu]')?.setAttribute('aria-expanded', 'false')
  })
  document.addEventListener('click', (e) => {
    const boton = e.target.closest('[data-menu]')
    if (boton) {
      const panel = boton.parentElement.querySelector('[data-menu-panel]')
      const abrir = panel.hidden
      cerrar()
      panel.hidden = !abrir
      boton.setAttribute('aria-expanded', String(abrir))
      return
    }
    if (e.target.closest('[data-actualizar-version]')) return actualizarVersion()
    if (!e.target.closest('[data-menu-panel]') || e.target.closest('a,button')) cerrar()
  })
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') cerrar() })
  window.addEventListener('hashchange', cerrar)
}
