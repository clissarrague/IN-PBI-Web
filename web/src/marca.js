// Identidad visual. El login y la consola usan la marca del proveedor (company.config.js); al entrar a un
// cliente se aplica la suya (nombre, sigla, logo y color, guardados en clientes/{id}).
import company from '../company.config.js'

/* global __BRAND_LOGO__ */
export const logoMarca = __BRAND_LOGO__ // lo resuelve vite.config.js al compilar
export { company }

export const esc = (v) =>
  String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])

// ---------------------------------------------------------------------------
// Paleta: a partir de un solo color (el "600", el de los botones) se calcula la escala 50-900
// mezclando con blanco hacia los claros y con negro hacia los oscuros.
// ---------------------------------------------------------------------------
const MEZCLA = { 50: ['w', 0.94], 100: ['w', 0.87], 200: ['w', 0.74], 300: ['w', 0.56], 400: ['w', 0.32], 500: ['w', 0.14], 600: ['w', 0], 700: ['k', 0.16], 800: ['k', 0.32], 900: ['k', 0.46] }

export function paleta(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || '').trim())
  const base = m ? m[1] : company.theme.brandColor.slice(1)
  const rgb = [0, 2, 4].map((i) => parseInt(base.slice(i, i + 2), 16))
  return Object.fromEntries(Object.entries(MEZCLA).map(([n, [hacia, t]]) => {
    const destino = hacia === 'w' ? 255 : 0
    return [n, rgb.map((c) => Math.round(c + (destino - c) * t))]
  }))
}

export function aplicarColor(hex) {
  const root = document.documentElement
  for (const [n, [r, g, b]] of Object.entries(paleta(hex))) root.style.setProperty(`--brand-${n}`, `${r} ${g} ${b}`)
}

// Anillos concéntricos de centro (100,150): respaldo cuando no hay archivo de logo en public/img.
const SVG_RESPALDO = `
<svg class="splash-logo" viewBox="6 57 188 200" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${esc(company.provider.name)}">
  <defs>
    <linearGradient id="splash-copper" x1="0" y1="0" x2="0.85" y2="1">
      <stop offset="0%" stop-color="#d18d55" /><stop offset="50%" stop-color="#e3ab71" /><stop offset="100%" stop-color="#a05c30" />
    </linearGradient>
    <linearGradient id="splash-gold" x1="0" y1="0" x2="0.85" y2="1">
      <stop offset="0%" stop-color="#edc38c" /><stop offset="45%" stop-color="#f6d7a6" /><stop offset="100%" stop-color="#c9834e" />
    </linearGradient>
    <filter id="splash-relief" x="-15%" y="-12%" width="130%" height="128%">
      <feDropShadow dx="2" dy="4" stdDeviation="3.5" flood-color="#040d19" flood-opacity="0.5" />
    </filter>
  </defs>
  <g fill="none" stroke-linecap="round" stroke-width="13" filter="url(#splash-relief)">
    <path stroke="url(#splash-copper)" d="M28.6 124 A76 76 0 0 1 171.4 124" />
    <path stroke="url(#splash-copper)" d="M24 156 Q22.5 180 26 204" />
    <path stroke="url(#splash-copper)" d="M176 156 Q178 186 175 224" />
    <path stroke="url(#splash-gold)" d="M44 240 L44 150 A56 56 0 0 1 156 150 L156 232" />
    <path stroke="url(#splash-copper)" d="M64 228 L64 150 A36 36 0 0 1 136 150 L136 214" />
    <path stroke="url(#splash-gold)" d="M84 212 L84 150 A16 16 0 0 1 116 150 L116 194" />
    <path stroke="url(#splash-copper)" d="M100 220 L100 240" />
  </g>
</svg>`

/** Marca del proveedor: título, favicon, color por defecto, pantalla de carga y textos del login. */
export function aplicarMarca() {
  const root = document.documentElement
  root.style.setProperty('--splash-bg', company.theme.splashBackground)
  root.style.setProperty('--splash-word', company.theme.splashWordColor)
  aplicarColor(company.theme.brandColor)
  document.title = company.app.name

  if (logoMarca) {
    const icon = document.createElement('link')
    icon.rel = 'icon'
    icon.href = logoMarca
    document.head.appendChild(icon)
  }

  document.getElementById('splash').innerHTML = `
    <div class="splash-brand text-center">
      ${logoMarca
        ? `<img class="splash-logo splash-logo-file" src="${esc(logoMarca)}" alt="${esc(company.provider.name)}">`
        : SVG_RESPALDO}
      <p class="splash-word">${esc(company.provider.splashWord)}</p>
    </div>`

  document.getElementById('lMarca').innerHTML = logoMarca
    ? `<img src="${esc(logoMarca)}" alt="${esc(company.provider.name)}" class="mx-auto mb-4 h-12 w-12 rounded-xl object-cover">`
    : `<span class="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-gradient-to-br from-brand-500 to-brand-700 text-base font-bold text-white">IN</span>`
  document.getElementById('lTitulo').textContent = company.app.loginTitle
  document.getElementById('lSubtitulo').textContent = company.app.loginSubtitle
  document.getElementById('lEmail').placeholder = `nombre@${company.app.emailDomain}`
}

/** Logo para la barra superior: el del cliente si tiene, si no el del proveedor. */
export function logoDe(cliente) {
  return (cliente && cliente.logo) || logoMarca
}

/** Insignia del cliente: su logo (sobre blanco, o sobre su color si el logo es claro) o su sigla sobre su color. */
export function insignia(cliente, tam = 'h-9 w-9 text-xs') {
  const color = (cliente && cliente.color) || company.theme.brandColor
  if (cliente && cliente.logo) {
    // Si ya se sabe que el logo es claro, sale directo sobre su color (sin parpadeo); si no, lo ajusta instalarLogos().
    const claro = logosClaros.get(cliente.logo) === true
    return `<img src="${esc(cliente.logo)}" alt="${esc(cliente.nombre)}" data-logo-color="${esc(color)}" class="${tam} shrink-0 rounded-lg object-contain ${claro ? '' : 'bg-white'}"${claro ? ` style="background:${esc(color)}"` : ''}>`
  }
  const sigla = (cliente && (cliente.sigla || cliente.nombre || '?').slice(0, 4)) || '?'
  return `<span class="${tam} flex shrink-0 items-center justify-center rounded-lg font-bold text-white" style="background:${esc(color)}">${esc(sigla.toUpperCase())}</span>`
}

// Logos claros (blancos o casi blancos sobre fondo transparente): sobre el recuadro blanco no se verían,
// así que van sobre el color del cliente. Se averigua mirando los píxeles del logo (una vez por logo).
const logosClaros = new Map()
function esClaro(img) {
  const c = document.createElement('canvas')
  c.width = c.height = 48
  const ctx = c.getContext('2d')
  ctx.drawImage(img, 0, 0, 48, 48)
  const d = ctx.getImageData(0, 0, 48, 48).data
  let suma = 0, n = 0
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] < 128) continue // transparente
    suma += 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]
    n++
  }
  // Sin transparencia el logo ya trae su propio fondo: se deja como está.
  if (!n || n > 48 * 48 * 0.97) return false
  return suma / n / 255 > 0.8
}
function ajustarLogo(img) {
  img.dataset.logoListo = '1'
  const aplicar = () => {
    let claro = logosClaros.get(img.getAttribute('src'))
    if (claro === undefined) {
      try { claro = esClaro(img) } catch { claro = false }
      logosClaros.set(img.getAttribute('src'), claro)
    }
    if (!claro) return
    img.classList.remove('bg-white')
    img.style.background = img.dataset.logoColor
    img.closest('[data-logo-marco]')?.classList.remove('ring-2', 'ring-white/60')
  }
  if (img.complete && img.naturalWidth) aplicar()
  else img.addEventListener('load', aplicar, { once: true })
}
export function instalarLogos() {
  const revisar = () => document.querySelectorAll('img[data-logo-color]:not([data-logo-listo])').forEach(ajustarLogo)
  revisar()
  new MutationObserver(revisar).observe(document.body, { childList: true, subtree: true })
}

/** Descarta la pantalla de carga, dejándola al menos `minimo` ms como intro de marca. */
const inicio = Date.now()
export function quitarSplash(minimo = 1600) {
  const splash = document.getElementById('splash')
  if (!splash) return
  window.setTimeout(() => {
    splash.classList.add('is-leaving')
    splash.addEventListener('transitionend', () => splash.remove(), { once: true })
    // Red de seguridad: si la transición no corre (pestaña en segundo plano, motion reducido) se saca igual.
    window.setTimeout(() => splash.remove(), 1200)
  }, Math.max(0, minimo - (Date.now() - inicio)))
}
