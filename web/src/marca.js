// Identidad de la empresa (company.config.js): textos, logo, favicon y pantalla de carga.
import company from '../company.config.js'

/* global __BRAND_LOGO__ */
export const logoMarca = __BRAND_LOGO__ // lo resuelve vite.config.js al compilar
export { company }

export const esc = (v) =>
  String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])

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

/** Aplica título, favicon, colores de la pantalla de carga y los textos del login. */
export function aplicarMarca() {
  const root = document.documentElement
  root.style.setProperty('--splash-bg', company.theme.splashBackground)
  root.style.setProperty('--splash-word', company.theme.splashWordColor)
  document.title = `${company.app.loginTitle} · ${company.client.name}`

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

  document.getElementById('lMarca').innerHTML = company.client.logo
    ? `<img src="${esc(company.client.logo)}" alt="${esc(company.client.name)}" class="mx-auto mb-4 h-12 w-auto object-contain">`
    : `<span class="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-gradient-to-br from-brand-500 to-brand-700 text-base font-bold text-white">${esc(company.client.shortName)}</span>`
  document.getElementById('lTitulo').textContent = company.app.loginTitle
  document.getElementById('lSubtitulo').textContent = company.app.loginSubtitle
  document.getElementById('lEmail').placeholder = `nombre@${company.client.emailDomain}`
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
