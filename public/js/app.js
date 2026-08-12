// La CSP bloquea handlers inline (onsubmit="..."), asi que las confirmaciones
// se declaran con data-confirm y se enganchan desde aca.
document.addEventListener('submit', (event) => {
  const message = event.target.dataset?.confirm
  if (message && !window.confirm(message)) {
    event.preventDefault()
  }
})

// Marcar / desmarcar todos los checkboxes de un formulario.
document.addEventListener('click', (event) => {
  const toggle = event.target.closest('[data-toggle-all]')
  if (!toggle) return

  const scope = document.querySelector(toggle.dataset.toggleAll)
  if (!scope) return

  const boxes = scope.querySelectorAll('input[type="checkbox"]:not([data-no-toggle])')
  const shouldCheck = [...boxes].some((b) => !b.checked)
  boxes.forEach((b) => {
    b.checked = shouldCheck
  })
})

// Cierra la pantalla de carga: se muestra en cada carga de pagina (no solo la
// primera de la sesion), asi que no hay gate que revisar aca. La variante
// "brand" (F5 o menu inicial) queda mas tiempo, como una intro; la "generic"
// (click a otra pagina) es una transicion breve, no un momento de marca.
document.addEventListener('DOMContentLoaded', () => {
  const splash = document.querySelector('[data-splash]')
  if (!splash) return

  const isBrand = document.documentElement.dataset.loading === 'brand'
  const delay = isBrand ? 1600 : 450

  window.setTimeout(() => {
    splash.classList.add('is-leaving')
    splash.addEventListener('transitionend', () => splash.remove(), { once: true })
    // Red de seguridad: si la transicion no llega a correr (pestaña en segundo
    // plano, motion reducido) el nodo se saca igual.
    window.setTimeout(() => splash.remove(), 1200)
  }, delay)
})
