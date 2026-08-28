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

// -----------------------------------------------------------------------------
// Filtro del listado de tableros (checkboxes, se pueden combinar).
// Todas las tarjetas ya vienen en el HTML, asi que filtrar es solo mostrar u
// ocultar: instantaneo, sin pedido al servidor ni pantalla de carga. Sin JS el
// form se envia por GET y filtra el servidor; con JS lo interceptamos para no
// recargar el documento, que es lo que disparaba la pantalla de carga de marca.
// -----------------------------------------------------------------------------
const filterForm = document.querySelector('[data-filter-form]')

if (filterForm) {
  // El boton "Aplicar" solo hace falta sin JS.
  filterForm.querySelector('[data-filter-submit]')?.remove()

  filterForm.addEventListener('change', (event) => {
    if (event.target.name !== 'status') return
    applyFilter()
    // Reflejamos el filtro en la URL para que se pueda compartir o recargar.
    const activos = leerActivos()
    const url = new URL(window.location.href)
    if (activos.length === contarOpciones()) url.searchParams.delete('status')
    else url.searchParams.set('status', activos.join(','))
    window.history.replaceState({}, '', url)
  })

  filterForm.addEventListener('submit', (event) => event.preventDefault())
}

// Busqueda por nombre: solo del lado del cliente, se combina con los checkboxes
// (una tarjeta se ve si matchea el estado Y el texto buscado). No tiene
// equivalente sin JS — sin JS el input no hace nada, pero tampoco rompe nada.
const searchInput = document.querySelector('[data-search-input]')
searchInput?.addEventListener('input', () => applyFilter())

/** Los valores tildados ahora mismo. */
function leerActivos() {
  return [...document.querySelectorAll('[data-filter-form] input[name="status"]:checked')].map(
    (el) => el.value
  )
}

function contarOpciones() {
  return document.querySelectorAll('[data-filter-form] input[name="status"]').length
}

/** Minusculas y sin tildes, para que "cheques" encuentre "Cheques" y "camara". */
function normalizar(texto) {
  return String(texto || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
}

function applyFilter() {
  // Ninguno tildado se lee como "no mostrar nada", que es lo que el usuario
  // pidio explicitamente al destildar todo (no lo tratamos como "mostrar todo").
  const activos = leerActivos()
  const busqueda = normalizar(searchInput?.value)

  document.querySelectorAll('[data-status]').forEach((card) => {
    const coincideEstado = activos.includes(card.dataset.status)
    const coincideBusqueda = !busqueda || normalizar(card.dataset.name).includes(busqueda)
    card.classList.toggle('hidden', !(coincideEstado && coincideBusqueda))
  })

  // Una categoria sin tarjetas visibles no deberia dejar su titulo colgado.
  let visibles = 0
  document.querySelectorAll('[data-filter-section]').forEach((section) => {
    const enSeccion = [...section.querySelectorAll('[data-status]')].filter(
      (c) => !c.classList.contains('hidden')
    ).length
    visibles += enSeccion
    section.classList.toggle('hidden', enSeccion === 0)
  })

  document.querySelector('[data-filter-empty]')?.classList.toggle('hidden', visibles > 0)
}

// -----------------------------------------------------------------------------
// Visor de demos: abre la imagen en grande sobre la pagina.
// -----------------------------------------------------------------------------
document.addEventListener('click', (event) => {
  const card = event.target.closest('[data-demo-src]')
  const viewer = document.querySelector('[data-demo-viewer]')
  if (!card || !viewer) return

  viewer.querySelector('[data-demo-image]').src = card.dataset.demoSrc
  viewer.querySelector('[data-demo-image]').alt = card.dataset.demoName || ''
  viewer.querySelector('[data-demo-caption]').textContent = card.dataset.demoName || ''
  viewer.classList.remove('hidden')
  document.body.classList.add('overflow-hidden')
  viewer.querySelector('[data-demo-close]')?.focus()
})

document.addEventListener('click', (event) => {
  const viewer = document.querySelector('[data-demo-viewer]')
  if (!viewer || viewer.classList.contains('hidden')) return
  // Cierra con la X o clickeando el fondo, no al tocar la imagen misma.
  if (event.target.closest('[data-demo-close]') || event.target === viewer) cerrarVisor()
})

document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') cerrarVisor()
})

function cerrarVisor() {
  const viewer = document.querySelector('[data-demo-viewer]')
  if (!viewer || viewer.classList.contains('hidden')) return
  viewer.classList.add('hidden')
  // Soltamos la imagen grande para no dejarla ocupando memoria.
  viewer.querySelector('[data-demo-image]').src = ''
  document.body.classList.remove('overflow-hidden')
}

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
