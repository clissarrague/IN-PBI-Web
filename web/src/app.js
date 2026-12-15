// App de un cliente (pantallas, filtros, permisos). Recibe la base del cliente ya abierta desde main.js.
// Navegación por hash (#tableros, #tablero/<id>, #admin/...), igual que TMS-Buldar Web.
import { esc, insignia, company } from './marca.js'
import { listarEjemplos } from './drive.js'
import { menuUsuario } from './menu.js'

export function iniciarApp({ perfil, cliente, superadmin = false, cuentas, perfiles, tableros, salir, irConsola }) {
  const $ = (id) => document.getElementById(id)
  // El superadmin entra a cualquier cliente como administrador (no tiene perfil en la base del cliente).
  const esAdmin = superadmin || perfil.rol === 'admin'

  let T = null // tableros visibles (admin: todos; lector: donde figura en "lectores")
  let U = null // usuarios (solo admin)
  let ejemplos = []
  const ui = { flash: null, filtro: leerFiltroUrl(), busqueda: '' }

  // ---------------------------------------------------------------------------
  // Utilidades
  // ---------------------------------------------------------------------------
  const ESTADOS = { produccion: 'Producción', testing: 'Testing' }
  const estadoDe = (t) => (t.estado === 'produccion' ? 'produccion' : 'testing')
  const ribbonClase = (e) => (e === 'produccion' ? 'status-ribbon-production' : 'status-ribbon-testing')
  const porNombre = (a, b) => a.nombre.localeCompare(b.nombre, 'es')
  const esColeccion = (t) => t.tipo === 'coleccion'
  const normalizar = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
  const plural = (n, s, p = s + 's') => `${n} ${n === 1 ? s : p}`
  // Etiqueta para las colecciones (en Gestión, Permisos y Mis tableros).
  const chipColeccion = (t) => esColeccion(t)
    ? `<span class="badge bg-brand-50 text-brand-700 ring-1 ring-inset ring-brand-100">Colección · ${plural(t.nPaginas || 0, 'tablero')}</span>`
    : ''
  const ICONO_TABLERO = '<path stroke-linecap="round" stroke-linejoin="round" d="M3 13.5h4.5V21H3v-7.5Zm6.75-9h4.5V21h-4.5V4.5Zm6.75 5.25H21V21h-4.5V9.75Z" />'
  const ICONO_COLECCION = '<path stroke-linecap="round" stroke-linejoin="round" d="M6 6.878V6a2.25 2.25 0 0 1 2.25-2.25h7.5A2.25 2.25 0 0 1 18 6v.878m-12 0c.235-.083.487-.128.75-.128h10.5c.263 0 .515.045.75.128m-12 0A2.25 2.25 0 0 0 4.5 9v.878m13.5-3A2.25 2.25 0 0 1 19.5 9v.878m0 0a2.246 2.246 0 0 0-.75-.128H5.25c-.263 0-.515.045-.75.128m15 0A2.25 2.25 0 0 1 21 12v6a2.25 2.25 0 0 1-2.25 2.25H5.25A2.25 2.25 0 0 1 3 18v-6c0-.98.626-1.813 1.5-2.122" />'
  const nombreUsuario = (u) => u.nombre || u.email

  function flash(texto, tipo = 'ok') { ui.flash = { texto, tipo } }
  function fail(e) {
    console.error(e)
    const c = (e && e.code) || ''
    if (c === 'permission-denied') return flash('Tu perfil no tiene permiso para hacer este cambio.', 'error')
    if (c === 'resource-exhausted') return flash('Se alcanzó el límite de uso de la base de datos.', 'error')
    if (c === 'auth/email-already-in-use') return flash(`Ese email ya tiene una cuenta en ${company.app.name} (puede ser de otro cliente). Usá otro email.`, 'error')
    if (c === 'auth/weak-password') return flash('La contraseña es muy débil: usá al menos 8 caracteres.', 'error')
    if (c === 'auth/invalid-credential' || c === 'auth/wrong-password') return flash('La contraseña actual no es correcta.', 'error')
    if (c === 'auth/invalid-email') return flash('El email no es válido.', 'error')
    flash('No se pudo guardar el cambio. Probá de nuevo.', 'error')
  }
  const flashHtml = () => {
    if (!ui.flash) return ''
    const cls = ui.flash.tipo === 'error'
      ? 'border-rose-200 bg-rose-50 text-rose-800'
      : 'border-emerald-200 bg-emerald-50 text-emerald-800'
    const h = `<div class="mb-6 rounded-lg border px-4 py-3 text-sm ${cls}" role="status">${esc(ui.flash.texto)}</div>`
    ui.flash = null
    return h
  }
  const ir = (hash) => { if (location.hash === hash) render(); else location.hash = hash }
  const volver = (hash, texto) =>
    `<a href="${hash}" class="text-xs font-medium text-slate-500 hover:text-slate-900">← ${esc(texto)}</a>`
  const cargando = () => `<main data-cargando class="mx-auto max-w-7xl px-4 py-10 text-sm text-slate-500 sm:px-6 lg:px-8">Cargando…</main>`
  const vacio = (titulo, texto, extra = '') => `
    <div class="card flex flex-col items-center justify-center px-6 py-20 text-center">
      <div class="mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-slate-100 text-2xl">📊</div>
      <h2 class="text-lg font-medium text-slate-900">${titulo}</h2>
      <p class="mt-1 max-w-sm text-sm text-slate-500">${texto}</p>${extra}
    </div>`
  const noDisponible = (titulo, texto) => `
    <main class="flex min-h-[70vh] items-center justify-center px-4">
      <div class="text-center">
        <p class="text-6xl font-bold tracking-tight text-slate-300">404</p>
        <h1 class="mt-4 text-xl font-semibold text-slate-900">${esc(titulo)}</h1>
        <p class="mt-2 max-w-md text-sm text-slate-500">${esc(texto)}</p>
        <a href="#tableros" class="btn-primary mt-6">Ir a mis tableros</a>
      </div>
    </main>`

  // Filtro del listado (Producción / Testing / Ejemplos), reflejado en la URL: #tableros?ver=produccion,demo
  function leerFiltroUrl() {
    const q = location.hash.split('?')[1]
    const ver = q ? new URLSearchParams(q).get('ver') : null
    const todos = ['produccion', 'testing', 'demo']
    return ver === null ? todos : ver.split(',').filter((v) => todos.includes(v))
  }

  // ---------------------------------------------------------------------------
  // Barra superior
  // ---------------------------------------------------------------------------
  function renderNav(ruta) {
    const link = (hash, texto, activo) =>
      `<a href="${hash}" class="rounded-lg px-3 py-2 font-medium ${activo ? 'bg-white/20 text-white' : 'text-white/75 hover:bg-white/10 hover:text-white'}">${texto}</a>`
    // La barra lleva el color principal del cliente (paleta brand, armada con su color). Si es un color
    // claro, se usa un tono más oscuro de la misma paleta para que el texto blanco se lea.
    const rgb = (/^#([0-9a-f]{6})$/i.exec(cliente.color || '') || [, '4f46e5'])[1].match(/../g).map((x) => parseInt(x, 16))
    const claro = (0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2]) / 255 > 0.6
    $('nav').className = `sticky top-0 z-40 shadow-sm ${claro ? 'bg-brand-800' : 'bg-brand-600'}`
    $('nav').innerHTML = `
      ${superadmin ? `
      <div class="flex items-center justify-center gap-3 bg-slate-900 px-4 py-1.5 text-xs text-slate-200">
        <span>Estás viendo <strong>${esc(cliente.nombre)}</strong> como superadministrador.</span>
        <button type="button" class="rounded px-2 py-0.5 font-medium text-white ring-1 ring-white/30 hover:bg-white/10" data-consola>← Volver a la consola</button>
      </div>` : ''}
      <div class="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        <a href="#tableros" class="flex items-center gap-2.5">
          <span class="rounded-lg ring-2 ring-white/60" data-logo-marco>${insignia(cliente)}</span>
          <span class="hidden text-sm font-semibold tracking-tight text-white sm:block">${esc(company.app.navTitle)} - ${esc(cliente.nombre)}</span>
        </a>
        <nav class="flex items-center gap-1 text-sm">
          ${link('#tableros', 'Tableros', ruta[0] === 'tableros' || ruta[0] === 'tablero')}
          ${esAdmin ? link('#admin/tableros', 'Gestión', ruta[0] === 'admin' && ruta[1] !== 'usuarios') : ''}
          ${esAdmin ? link('#admin/usuarios', 'Usuarios', ruta[0] === 'admin' && ruta[1] === 'usuarios') : ''}
        </nav>
        ${menuUsuario({
          nombre: perfil.nombre || perfil.email, email: perfil.email,
          rol: superadmin ? 'Superadministrador' : esAdmin ? 'Administrador' : 'Lector',
          clave: cuentas.tieneClave(), oscuro: true
        })}
      </div>`
  }

  // ---------------------------------------------------------------------------
  // Mis tableros (listado con filtro y búsqueda)
  // ---------------------------------------------------------------------------
  function vTableros() {
    if (!T) return cargando()
    const activos = T.filter((t) => t.activo).sort(porNombre)
    const totalSinFiltrar = activos.length + ejemplos.length
    const visible = (estado, nombre) =>
      ui.filtro.includes(estado) && (!ui.busqueda || normalizar(nombre).includes(normalizar(ui.busqueda)))
    const nVisibles = activos.filter((t) => visible(estadoDe(t), t.nombre)).length +
      ejemplos.filter((d) => visible('demo', d.name)).length
    const check = (valor, texto, color) => `
      <label class="flex cursor-pointer items-center gap-1.5 text-xs font-medium text-slate-700">
        <input type="checkbox" name="ver" value="${valor}" class="checkbox ${color}" ${ui.filtro.includes(valor) ? 'checked' : ''}>
        ${texto}
      </label>`

    return `
    <main class="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      ${flashHtml()}
      <div class="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 class="text-2xl font-semibold tracking-tight text-slate-900">Mis tableros</h1>
          <p class="mt-1 text-sm text-slate-500">
            ${esAdmin ? 'Como administrador ves todos los tableros activos.' : `${plural(activos.length, 'tablero')} ${activos.length === 1 ? 'asignado' : 'asignados'} a tu cuenta.`}
          </p>
        </div>
        ${totalSinFiltrar ? `
        <div class="flex flex-wrap items-center gap-3">
          <div class="relative">
            <svg class="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
              <path stroke-linecap="round" stroke-linejoin="round" d="m21 21-4.35-4.35M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 0 1 15 0Z" />
            </svg>
            <input type="search" id="busqueda" value="${esc(ui.busqueda)}" placeholder="Buscar por nombre..." aria-label="Buscar por nombre" class="input w-48 !py-1.5 !pl-8 text-xs sm:w-56">
          </div>
          <div class="flex flex-wrap items-center gap-3 rounded-lg border border-slate-200 bg-white px-3 py-2" id="filtro">
            <span class="text-xs font-medium text-slate-400">Ver:</span>
            ${check('produccion', 'Producción', '!text-blue-600')}
            ${check('testing', 'Testing', '!text-rose-600')}
            ${ejemplos.length ? check('demo', 'Ejemplos', '!text-amber-600') : ''}
          </div>
        </div>` : ''}
      </div>

      ${totalSinFiltrar === 0 ? vacio('Todavía no tenés tableros asignados', 'Cuando el administrador te dé acceso a un reporte, va a aparecer acá.') : ''}
      ${totalSinFiltrar > 0 && nVisibles === 0 ? '<div class="card mb-6 px-4 py-3 text-sm text-slate-500">No hay nada para mostrar con los filtros elegidos.</div>' : ''}

      ${(() => {
        const vis = activos.filter((t) => visible(estadoDe(t), t.nombre))
        if (!vis.length) return ''
        return `
        <section class="mb-10">
          <div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            ${vis.map((t) => `
            <a href="#tablero/${esc(t.id)}" class="card group relative flex flex-col overflow-hidden p-5 transition hover:border-brand-300 hover:shadow-md">
              <div class="status-ribbon-sm ${ribbonClase(estadoDe(t))}"><span>${ESTADOS[estadoDe(t)]}</span></div>
              <div class="mb-3 flex h-10 w-10 items-center justify-center rounded-lg bg-brand-50 text-brand-600 ring-1 ring-inset ring-brand-100">
                <svg class="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.8">${esColeccion(t) ? ICONO_COLECCION : ICONO_TABLERO}</svg>
              </div>
              <h3 class="font-medium text-slate-900 group-hover:text-brand-700">${esc(t.nombre)}</h3>
              ${esColeccion(t) ? `<div class="mt-1">${chipColeccion(t)}</div>` : ''}
              ${t.descripcion ? `<p class="mt-1 line-clamp-2 text-sm text-slate-500">${esc(t.descripcion)}</p>` : ''}
              <span class="mt-4 text-xs font-medium text-slate-400 group-hover:text-brand-600">${esColeccion(t) ? 'Abrir colección →' : 'Abrir tablero →'}</span>
            </a>`).join('')}
          </div>
        </section>`
      })()}

      ${(() => {
        const vis = ejemplos.filter((d) => visible('demo', d.name))
        if (!vis.length) return ''
        return `
        <section class="mb-10">
          <h2 class="mb-1 text-xs font-semibold uppercase tracking-wider text-slate-400">Ejemplos</h2>
          <p class="mb-4 text-sm text-slate-500">Ejemplos de lo que se puede construir en Power BI.</p>
          <div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            ${vis.map((d) => `
            <button type="button" data-ejemplo="${esc(d.full)}" data-nombre="${esc(d.name)}" class="card group relative flex flex-col overflow-hidden p-0 text-left transition hover:border-amber-300 hover:shadow-md">
              <span class="status-ribbon-sm status-ribbon-demo"><span>Ejemplo</span></span>
              <img src="${esc(d.thumb)}" alt="${esc(d.name)}" loading="lazy" class="aspect-video w-full bg-slate-100 object-cover">
              <span class="block p-4">
                <span class="block font-medium text-slate-900 group-hover:text-amber-700">${esc(d.name)}</span>
                <span class="mt-1 block text-xs font-medium text-slate-400 group-hover:text-amber-600">Ver en grande →</span>
              </span>
            </button>`).join('')}
          </div>
        </section>`
      })()}
    </main>`
  }

  // ---------------------------------------------------------------------------
  // Un tablero (iframe de Power BI)
  // ---------------------------------------------------------------------------
  async function vTablero(id, pagina) {
    let t = null
    ui.col = null
    try { t = await tableros.leerConEmbed(id) } catch (e) { if (e.code !== 'permission-denied') console.error(e) }
    if (!t || !t.activo || (esColeccion(t) ? !(t.paginas || []).length : !t.url)) {
      return noDisponible('Tablero no disponible', 'El tablero no existe o no tenés permiso para verlo.')
    }
    if (esColeccion(t)) return vColeccion(t, pagina)
    const estado = estadoDe(t)
    return `
    <main class="mx-auto flex h-[calc(100vh-4rem)] max-w-[1800px] flex-col px-4 py-6 sm:px-6 lg:px-8">
      <div class="mb-4 min-w-0">
        ${volver('#tableros', 'Volver a mis tableros')}
        <h1 class="mt-1 truncate text-xl font-semibold tracking-tight text-slate-900">${esc(t.nombre)}</h1>
        ${t.descripcion ? `<p class="mt-0.5 truncate text-sm text-slate-500">${esc(t.descripcion)}</p>` : ''}
      </div>
      <div class="card embed-frame min-h-0 flex-1 p-0">
        <div class="status-ribbon ${ribbonClase(estado)}"><span>${ESTADOS[estado]}</span></div>
        <iframe src="${esc(t.url)}" title="${esc(t.nombre)}" allowfullscreen referrerpolicy="no-referrer"></iframe>
      </div>
    </main>`
  }

  // Colección: un tablero por vez, en el orden en que se cargaron, con flechas abajo (como en Power BI).
  // La página va en la dirección (#tablero/<id>/<n>) para poder recargar o compartir.
  function vColeccion(t, pagina) {
    const P = t.paginas
    const i = Math.min(Math.max((parseInt(pagina, 10) || 1) - 1, 0), P.length - 1)
    ui.col = { id: t.id, paginas: P, i }
    const estado = estadoDe(t)
    const flecha = (d) => `<svg class="h-5 w-5" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true"><path fill-rule="evenodd" d="${d}" clip-rule="evenodd"/></svg>`
    return `
    <main class="mx-auto flex h-[calc(100vh-4rem)] max-w-[1800px] flex-col px-4 py-6 sm:px-6 lg:px-8">
      <div class="mb-4 min-w-0">
        ${volver('#tableros', 'Volver a mis tableros')}
        <div class="mt-1 flex flex-wrap items-center gap-2">
          <h1 class="truncate text-xl font-semibold tracking-tight text-slate-900">${esc(t.nombre)}</h1>
          ${chipColeccion(t)}
        </div>
        ${t.descripcion ? `<p class="mt-0.5 truncate text-sm text-slate-500">${esc(t.descripcion)}</p>` : ''}
      </div>
      <div class="card embed-frame min-h-0 flex-1 p-0">
        <div class="status-ribbon ${ribbonClase(estado)}"><span>${ESTADOS[estado]}</span></div>
        <iframe id="colFrame" src="${esc(P[i].url)}" title="${esc(P[i].nombre)}" allowfullscreen referrerpolicy="no-referrer"></iframe>
      </div>
      <nav class="mt-3 flex items-center justify-center gap-2" aria-label="Tableros de la colección">
        <button type="button" class="btn-ghost !p-2" data-col-ant aria-label="Tablero anterior" ${i === 0 ? 'disabled' : ''}>${flecha('M12.79 5.23a.75.75 0 01-.02 1.06L8.83 10l3.94 3.71a.75.75 0 11-1.04 1.08l-4.5-4.25a.75.75 0 010-1.08l4.5-4.25a.75.75 0 011.06.02z')}</button>
        <select id="colSel" class="input !w-auto max-w-xs !py-1.5 text-sm" aria-label="Elegir tablero">
          ${P.map((p, k) => `<option value="${k}" ${k === i ? 'selected' : ''}>${esc(p.nombre)}</option>`).join('')}
        </select>
        <span class="min-w-[4.5rem] text-center text-xs font-medium text-slate-500" id="colPos">${i + 1} de ${P.length}</span>
        <button type="button" class="btn-ghost !p-2" data-col-sig aria-label="Tablero siguiente" ${i === P.length - 1 ? 'disabled' : ''}>${flecha('M7.21 14.77a.75.75 0 01.02-1.06L11.17 10 7.23 6.29a.75.75 0 111.04-1.08l4.5 4.25a.75.75 0 010 1.08l-4.5 4.25a.75.75 0 01-1.06-.02z')}</button>
      </nav>
    </main>`
  }

  // Cambia de tablero dentro de la colección sin volver a leer los datos.
  function irPagina(i) {
    const c = ui.col
    if (!c || i < 0 || i >= c.paginas.length || !$('colFrame')) return
    c.i = i
    const p = c.paginas[i]
    $('colFrame').src = p.url
    $('colFrame').title = p.nombre
    $('colSel').value = String(i)
    $('colPos').textContent = `${i + 1} de ${c.paginas.length}`
    document.querySelector('[data-col-ant]').disabled = i === 0
    document.querySelector('[data-col-sig]').disabled = i === c.paginas.length - 1
    history.replaceState(null, '', `#tablero/${c.id}/${i + 1}`)
  }

  // ---------------------------------------------------------------------------
  // Gestión: matriz tableros x usuarios
  // ---------------------------------------------------------------------------
  function vGestion() {
    if (!T || !U) return cargando()
    const lista = [...T].sort(porNombre)
    const usuarios = [...U]
      .sort((a, b) => (a.rol === b.rol ? a.email.localeCompare(b.email) : a.rol === 'admin' ? -1 : 1))
    return `
    <main class="mx-auto max-w-[95rem] px-4 py-10 sm:px-6 lg:px-8">
      ${flashHtml()}
      <div class="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 class="text-2xl font-semibold tracking-tight text-slate-900">Gestión de tableros</h1>
          <p class="mt-1 text-sm text-slate-500">Marcá en cada cruce qué usuario puede ver qué tablero. Los cambios se aplican al guardar.</p>
        </div>
        ${botonNuevo()}
      </div>

      ${!lista.length ? vacio('Todavía no cargaste ningún tablero', 'Creá el primero con el link de «Publicar en la web» de Power BI.', `<div class="mt-6">${botonNuevo()}</div>`) : `
      <form id="matriz">
        <div class="card overflow-hidden">
          <div class="overflow-x-auto">
            <table class="min-w-full border-separate border-spacing-0 text-sm">
              <thead>
                <tr>
                  <th class="sticky left-0 z-20 border-b border-r border-slate-200 bg-slate-50 px-5 py-3 text-left align-bottom">
                    <div class="flex items-center gap-3">
                      <input type="checkbox" class="checkbox" data-sel-todos aria-label="Seleccionar todos los tableros">
                      <span class="text-xs font-semibold uppercase tracking-wider text-slate-500">Tablero</span>
                      <button type="button" class="ml-auto hidden items-center gap-1.5 rounded-lg bg-rose-50 px-2.5 py-1 text-xs font-medium text-rose-700 ring-1 ring-inset ring-rose-200 hover:bg-rose-100" data-quitar-sel title="Quitar los tableros seleccionados">
                        <svg viewBox="0 0 20 20" fill="currentColor" class="h-4 w-4" aria-hidden="true"><path fill-rule="evenodd" d="M8.75 1A2.75 2.75 0 006 3.75v.44c-.8.08-1.58.18-2.36.3a.75.75 0 10.22 1.49l.15-.03.84 10.52A2.75 2.75 0 007.59 19h4.82a2.75 2.75 0 002.74-2.53l.84-10.52.15.03a.75.75 0 10.22-1.49c-.78-.12-1.57-.22-2.36-.3v-.44A2.75 2.75 0 0011.25 1h-2.5zM10 4c.84 0 1.67.03 2.5.08v-.33c0-.69-.56-1.25-1.25-1.25h-2.5c-.69 0-1.25.56-1.25 1.25v.33C8.33 4.03 9.16 4 10 4zM8.58 7.72a.75.75 0 00-1.5.06l.3 7.5a.75.75 0 101.5-.06l-.3-7.5zm4.34.06a.75.75 0 10-1.5-.06l-.3 7.5a.75.75 0 101.5.06l.3-7.5z" clip-rule="evenodd"/></svg>
                        Quitar <span data-sel-cuenta></span>
                      </button>
                    </div>
                  </th>
                  ${usuarios.map((u) => `
                  <th class="border-b border-slate-200 bg-slate-50 px-1 py-3 align-bottom" title="${esc(u.email)}${u.rol === 'admin' ? ' · administrador' : ''}${u.activo ? '' : ' · inactivo'}">
                    <div class="mx-auto flex h-36 w-10 items-end justify-center pb-2">
                      <span class="th-vertical text-xs font-medium ${u.activo ? 'text-slate-700' : 'text-slate-400 line-through'}">${esc(nombreUsuario(u))}${u.rol === 'admin' ? ' ★' : ''}</span>
                    </div>
                  </th>`).join('')}
                  ${!usuarios.length ? '<th class="border-b border-slate-200 bg-slate-50 px-5 py-3 text-left text-xs font-medium text-slate-400">No hay usuarios cargados</th>' : ''}
                </tr>
              </thead>
              <tbody>
                ${lista.map((t) => `
                <tr class="group">
                  <th scope="row" class="sticky left-0 z-10 min-w-[18rem] max-w-sm border-b border-r border-slate-200 bg-white px-5 py-3 text-left font-normal group-hover:bg-slate-50">
                    <div class="flex items-start justify-between gap-3">
                      <input type="checkbox" class="checkbox mt-0.5 shrink-0" data-sel="${esc(t.id)}" data-nombre="${esc(t.nombre)}" aria-label="Seleccionar ${esc(t.nombre)}">
                      <div class="min-w-0 flex-1">
                        <p class="truncate font-medium text-slate-900">${esc(t.nombre)}
                          ${!t.activo ? '<span class="badge ml-1 bg-slate-100 text-slate-500 ring-1 ring-inset ring-slate-200">Inactivo</span>' : ''}</p>
                        ${esColeccion(t) || t.descripcion ? `<p class="mt-0.5 flex items-center gap-1.5 truncate text-xs text-slate-500">${chipColeccion(t)}${t.descripcion ? `<span class="truncate">${esc(t.descripcion)}</span>` : ''}</p>` : ''}
                      </div>
                      <div class="flex shrink-0 items-center gap-1 opacity-0 transition group-hover:opacity-100 focus-within:opacity-100">
                        <a href="#tablero/${esc(t.id)}" class="rounded px-1.5 py-1 text-xs font-medium text-slate-500 hover:bg-slate-100 hover:text-slate-900">Ver</a>
                        <a href="#admin/tablero/${esc(t.id)}" class="rounded px-1.5 py-1 text-xs font-medium text-slate-500 hover:bg-slate-100 hover:text-slate-900">Editar</a>
                      </div>
                    </div>
                  </th>
                  ${usuarios.map((u) => `
                  <td class="border-b border-slate-200 px-1 py-3 text-center group-hover:bg-slate-50 ${u.rol === 'admin' ? 'bg-brand-50/40' : ''}">
                    <input type="checkbox" class="checkbox" data-t="${esc(t.id)}" data-u="${esc(u.id)}" ${(t.lectores || []).includes(u.id) ? 'checked' : ''} aria-label="${esc(t.nombre)} — ${esc(nombreUsuario(u))}">
                  </td>`).join('')}
                  ${!usuarios.length ? '<td class="border-b border-slate-200"></td>' : ''}
                </tr>`).join('')}
              </tbody>
            </table>
          </div>
        </div>
        <div class="sticky bottom-0 mt-px flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-slate-100/95 py-4 backdrop-blur">
          <p class="text-xs text-slate-500">★ = administrador (ve todos los tableros activos sin importar los checkboxes). Los tableros inactivos no se muestran a nadie.</p>
          <div class="flex items-center gap-2">
            <button type="button" class="btn-ghost" data-todos="#matriz">Marcar / desmarcar todo</button>
            <button type="submit" class="btn-primary">Guardar permisos</button>
          </div>
        </div>
      </form>`}
    </main>`
  }

  // «Nuevo»: despliega Tablero / Colección de tableros.
  function botonNuevo() {
    const op = (hash, titulo, texto, icono) => `
      <a href="${hash}" class="flex items-start gap-3 px-4 py-3 hover:bg-slate-50">
        <svg class="mt-0.5 h-5 w-5 shrink-0 text-brand-600" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.8">${icono}</svg>
        <span><span class="block text-sm font-medium text-slate-900">${titulo}</span><span class="block text-xs text-slate-500">${texto}</span></span>
      </a>`
    return `
      <details class="relative" data-nuevo>
        <summary class="btn-primary cursor-pointer list-none [&::-webkit-details-marker]:hidden">
          Nuevo
          <svg class="-mr-1 ml-1 h-4 w-4" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true"><path fill-rule="evenodd" d="M5.23 7.21a.75.75 0 011.06.02L10 11.17l3.71-3.94a.75.75 0 111.08 1.04l-4.25 4.5a.75.75 0 01-1.08 0l-4.25-4.5a.75.75 0 01.02-1.06z" clip-rule="evenodd"/></svg>
        </summary>
        <div class="absolute right-0 z-30 mt-2 w-72 overflow-hidden rounded-xl border border-slate-200 bg-white py-1 text-left shadow-lg">
          ${op('#admin/tablero/nuevo', 'Tablero', 'Un informe de Power BI.', ICONO_TABLERO)}
          ${op('#admin/coleccion/nuevo', 'Colección de tableros', 'Varios informes que se recorren con flechas.', ICONO_COLECCION)}
        </div>
      </details>`
  }

  async function guardarMatriz(form) {
    const marcados = new Map(T.map((t) => [t.id, new Set()]))
    form.querySelectorAll('input[data-t]').forEach((c) => { if (c.checked) marcados.get(c.dataset.t)?.add(c.dataset.u) })
    const enMatriz = new Set([...form.querySelectorAll('input[data-u]')].map((c) => c.dataset.u))
    let agregados = 0, quitados = 0
    const cambios = []
    for (const t of T) {
      const antes = new Set(t.lectores || [])
      const despues = marcados.get(t.id)
      // Se conservan los lectores que no aparecen en la matriz (p. ej. cuentas ya borradas).
      for (const uid of antes) if (!enMatriz.has(uid)) despues.add(uid)
      const add = [...despues].filter((x) => !antes.has(x)).length
      const rem = [...antes].filter((x) => !despues.has(x)).length
      if (add || rem) cambios.push({ id: t.id, lectores: [...despues] })
      agregados += add; quitados += rem
    }
    if (!cambios.length) return flash('No hubo cambios en los permisos.')
    await tableros.guardarPermisos(cambios)
    flash(`Permisos guardados: ${agregados} agregado(s), ${quitados} quitado(s).`)
  }

  // ---------------------------------------------------------------------------
  // Nuevo / editar tablero
  // ---------------------------------------------------------------------------
  async function vFormTablero(id, tipoNuevo = 'tablero') {
    const esNuevo = id === 'nuevo'
    let t = tipoNuevo === 'coleccion'
      ? { nombre: '', descripcion: '', tipo: 'coleccion', paginas: [{ nombre: '', url: '' }], activo: true, estado: 'testing' }
      : { nombre: '', descripcion: '', url: '', activo: true, estado: 'testing' }
    if (!esNuevo) {
      try { t = await tableros.leerConEmbed(id) } catch (e) { console.error(e); t = null }
      if (!t) return noDisponible('No encontrado', 'El tablero no existe.')
    }
    const col = esColeccion(t)
    const cosa = col ? 'colección' : 'tablero'
    return `
    <main class="mx-auto ${col ? 'max-w-3xl' : 'max-w-2xl'} px-4 py-10 sm:px-6 lg:px-8">
      ${flashHtml()}
      ${volver('#admin/tableros', 'Volver a gestión')}
      <h1 class="mb-8 mt-1 text-2xl font-semibold tracking-tight text-slate-900">${esNuevo ? (col ? 'Nueva colección de tableros' : 'Nuevo tablero') : (col ? 'Editar colección' : 'Editar tablero')}</h1>
      <form id="formTablero" data-id="${esNuevo ? '' : esc(id)}" data-tipo="${col ? 'coleccion' : 'tablero'}" class="card space-y-5 p-6" novalidate>
        <div>
          <label class="label" for="fNombre">${col ? 'Nombre de la colección' : 'Nombre'}</label>
          <input class="input" id="fNombre" required maxlength="120" value="${esc(t.nombre)}" placeholder="${col ? 'Cierre mensual' : 'Ventas mensuales'}">
        </div>
        <div>
          <label class="label" for="fDesc">Descripción</label>
          <textarea class="input" id="fDesc" rows="2" placeholder="${col ? 'Qué reúne esta colección' : 'Qué muestra este tablero'}">${esc(t.descripcion || '')}</textarea>
        </div>
        ${col ? `
        <div>
          <span class="label">Tableros de la colección</span>
          <p class="mb-3 text-xs text-slate-500">Se ven en este orden y se recorren con las flechas de abajo. Para cada uno: un nombre y el link de
            <span class="text-slate-700">Power BI › Archivo › Insertar informe › Publicar en la web</span> (se puede pegar el iframe completo).</p>
          <ol id="colPaginas" class="space-y-2">${(t.paginas || []).map(filaPagina).join('')}</ol>
          <button type="button" class="btn-ghost mt-3 !px-3 !py-1.5 text-xs" data-p-agregar>+ Agregar tablero</button>
        </div>` : `
        <div>
          <label class="label" for="fUrl">URL de embed (Power BI · Publicar en la web)</label>
          <input class="input font-mono text-xs" id="fUrl" required value="${esc(t.url || '')}" placeholder="https://app.powerbi.com/view?r=eyJrIjoi...">
          <p class="mt-1.5 text-xs text-slate-500">En Power BI: <span class="text-slate-700">Archivo › Insertar informe › Publicar en la web</span>, y pegá acá el <span class="text-slate-700">src</span> del iframe. Solo se aceptan dominios de powerbi.com.</p>
        </div>`}
        <div>
          <span class="label">Estado</span>
          <div class="grid grid-cols-2 gap-3">
            <label class="flex items-center gap-2 rounded-lg border border-slate-200 px-4 py-3 has-[:checked]:border-rose-400 has-[:checked]:bg-rose-50">
              <input type="radio" name="estado" value="testing" class="radio accent-rose-600" ${t.estado !== 'produccion' ? 'checked' : ''}>
              <span class="text-sm font-medium text-slate-900">Testing</span>
            </label>
            <label class="flex items-center gap-2 rounded-lg border border-slate-200 px-4 py-3 has-[:checked]:border-blue-400 has-[:checked]:bg-blue-50">
              <input type="radio" name="estado" value="produccion" class="radio accent-blue-600" ${t.estado === 'produccion' ? 'checked' : ''}>
              <span class="text-sm font-medium text-slate-900">En producción</span>
            </label>
          </div>
          <p class="mt-1.5 text-xs text-slate-500">Define la etiqueta de color que ven los usuarios sobre ${col ? 'la colección' : 'el tablero'}.</p>
        </div>
        <label class="flex items-center gap-3 rounded-lg border border-slate-200 bg-slate-50 px-4 py-3">
          <input type="checkbox" id="fActivo" class="checkbox" ${t.activo ? 'checked' : ''}>
          <span class="text-sm">
            <span class="font-medium text-slate-900">Activo</span>
            <span class="block text-xs text-slate-500">Si lo desactivás, deja de verse para todos sin borrar los permisos.</span>
          </span>
        </label>
        <div class="flex justify-end gap-3 border-t border-slate-200 pt-5">
          <a href="#admin/tableros" class="btn-ghost">Cancelar</a>
          <button type="submit" class="btn-primary">${esNuevo ? (col ? 'Crear colección' : 'Crear tablero') : 'Guardar cambios'}</button>
        </div>
      </form>
      ${esNuevo ? '' : `
      <div class="card mt-6 flex flex-wrap items-center justify-between gap-4 border-rose-200 p-6">
        <div>
          <h2 class="text-sm font-medium text-slate-900">Eliminar ${cosa}</h2>
          <p class="mt-0.5 text-xs text-slate-500">Se borra ${col ? 'la colección, sus tableros' : 'el tablero'} y todos los permisos asociados. No se puede deshacer.</p>
        </div>
        <button type="button" class="btn-danger" data-borrar-tablero="${esc(id)}" data-nombre="${esc(t.nombre)}">Eliminar</button>
      </div>`}
    </main>`
  }

  // Una fila del editor de colección: número, nombre, link y botones para subir, bajar y quitar.
  function filaPagina(p) {
    const boton = (attr, titulo, d) => `
      <button type="button" class="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-30 disabled:hover:bg-transparent" ${attr} title="${titulo}" aria-label="${titulo}">
        <svg class="h-4 w-4" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true"><path fill-rule="evenodd" d="${d}" clip-rule="evenodd"/></svg>
      </button>`
    return `
      <li class="flex items-start gap-3 rounded-lg border border-slate-200 bg-white p-3" data-pagina>
        <span class="mt-2 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand-50 text-xs font-semibold text-brand-700" data-p-num></span>
        <div class="grid min-w-0 flex-1 gap-2 sm:grid-cols-[minmax(0,13rem)_1fr]">
          <input class="input" data-p-nombre maxlength="120" value="${esc(p.nombre || '')}" placeholder="Nombre" aria-label="Nombre del tablero">
          <input class="input font-mono text-xs" data-p-url value="${esc(p.url || '')}" placeholder="https://app.powerbi.com/view?r=..." aria-label="Link del tablero">
        </div>
        <div class="mt-1 flex shrink-0 items-center">
          ${boton('data-p-subir', 'Subir', 'M14.77 12.79a.75.75 0 01-1.06-.02L10 8.83l-3.71 3.94a.75.75 0 11-1.08-1.04l4.25-4.5a.75.75 0 011.08 0l4.25 4.5a.75.75 0 01-.02 1.06z')}
          ${boton('data-p-bajar', 'Bajar', 'M5.23 7.21a.75.75 0 011.06.02L10 11.17l3.71-3.94a.75.75 0 111.08 1.04l-4.25 4.5a.75.75 0 01-1.08 0l-4.25-4.5a.75.75 0 01.02-1.06z')}
          ${boton('data-p-quitar', 'Quitar', 'M6.28 5.22a.75.75 0 00-1.06 1.06L8.94 10l-3.72 3.72a.75.75 0 101.06 1.06L10 11.06l3.72 3.72a.75.75 0 101.06-1.06L11.06 10l3.72-3.72a.75.75 0 00-1.06-1.06L10 8.94 6.28 5.22z')}
        </div>
      </li>`
  }

  // Numera las filas y habilita/deshabilita subir, bajar y quitar según la posición.
  function numerarPaginas() {
    const filas = [...document.querySelectorAll('#colPaginas [data-pagina]')]
    filas.forEach((f, i) => {
      f.querySelector('[data-p-num]').textContent = i + 1
      f.querySelector('[data-p-subir]').disabled = i === 0
      f.querySelector('[data-p-bajar]').disabled = i === filas.length - 1
      f.querySelector('[data-p-quitar]').disabled = filas.length === 1
    })
  }

  /** Solo aceptamos embeds servidos por Power BI (las reglas de Firestore lo vuelven a validar).
   *  Acepta el link o el iframe completo que da Power BI (toma su src). */
  function normalizarEmbed(raw) {
    let value = String(raw || '').trim()
    const iframe = /<iframe[^>]*\ssrc=["']([^"']+)["']/i.exec(value)
    if (iframe) value = iframe[1].replace(/&amp;/g, '&')
    if (!value) return { error: 'La URL de embed es obligatoria.' }
    let url
    try { url = new URL(value) } catch { return { error: 'La URL de embed no es válida.' } }
    if (url.protocol !== 'https:') return { error: 'La URL de embed debe usar https.' }
    if (!/(^|\.)powerbi\.com$/i.test(url.hostname)) return { error: 'La URL debe apuntar a un dominio de powerbi.com.' }
    return { value: url.toString() }
  }

  // Muestra un error arriba del formulario sin redibujarlo (así no se pierde lo cargado).
  function errorEnFormulario(texto) {
    const main = $('view').querySelector('main')
    main.querySelector(':scope > [role="status"]')?.remove()
    flash(texto, 'error')
    main.insertAdjacentHTML('afterbegin', flashHtml())
    window.scrollTo(0, 0)
  }

  async function guardarTablero(form) {
    const id = form.dataset.id
    const col = form.dataset.tipo === 'coleccion'
    const nombre = $('fNombre').value.trim()
    if (!nombre) return errorEnFormulario(col ? 'El nombre de la colección es obligatorio.' : 'El nombre es obligatorio.')
    let contenido
    if (col) {
      const paginas = []
      const filas = [...form.querySelectorAll('[data-pagina]')]
      for (const [i, f] of filas.entries()) {
        const n = f.querySelector('[data-p-nombre]').value.trim()
        const u = f.querySelector('[data-p-url]').value.trim()
        if (!n && !u) continue // fila vacía: se ignora
        if (!n) return errorEnFormulario(`Tablero ${i + 1}: falta el nombre.`)
        const e = normalizarEmbed(u)
        if (e.error) return errorEnFormulario(`Tablero ${i + 1} («${n}»): ${e.error}`)
        paginas.push({ nombre: n, url: e.value })
      }
      if (!paginas.length) return errorEnFormulario('Agregá al menos un tablero a la colección, con nombre y link.')
      if (paginas.length > 50) return errorEnFormulario('Una colección puede tener hasta 50 tableros.')
      contenido = { paginas }
    } else {
      const embed = normalizarEmbed($('fUrl').value)
      if (embed.error) return errorEnFormulario(embed.error)
      contenido = { url: embed.value }
    }
    const ahora = new Date().toISOString()
    const datos = {
      nombre,
      descripcion: $('fDesc').value.trim(),
      estado: form.querySelector('input[name="estado"]:checked')?.value === 'produccion' ? 'produccion' : 'testing',
      activo: $('fActivo').checked,
      actualizado: ahora,
      ...(id ? {} : { tipo: col ? 'coleccion' : 'tablero', lectores: [], creado: ahora, creadoPor: perfil.uid })
    }
    await tableros.guardar(id || null, datos, contenido)
    const cosa = col ? 'Colección' : 'Tablero'
    flash(id ? `${cosa} actualizad${col ? 'a' : 'o'}.` : `${cosa} «${nombre}» cread${col ? 'a' : 'o'}. Asignale usuarios en la matriz.`)
    ir('#admin/tableros')
  }

  // ---------------------------------------------------------------------------
  // Usuarios
  // ---------------------------------------------------------------------------
  function vUsuarios() {
    if (!T || !U) return cargando()
    const lista = [...U].sort((a, b) => (b.creado || '').localeCompare(a.creado || ''))
    const nTableros = (uid) => T.filter((t) => (t.lectores || []).includes(uid)).length
    const rolBadge = (u) => u.rol === 'admin'
      ? '<span class="badge bg-brand-50 text-brand-700 ring-1 ring-inset ring-brand-100">Admin</span>'
      : '<span class="badge bg-slate-100 text-slate-600 ring-1 ring-inset ring-slate-200">Lector</span>'
    return `
    <main class="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      ${flashHtml()}
      <div class="mb-8">
        <h1 class="text-2xl font-semibold tracking-tight text-slate-900">Usuarios</h1>
        <p class="mt-1 text-sm text-slate-500">Las personas de ${esc(cliente.nombre)} con acceso al portal.</p>
      </div>
      <div class="grid gap-6 lg:grid-cols-3">
        <div class="card h-fit p-6 lg:order-2">
          <h2 class="mb-4 text-sm font-semibold text-slate-900">Crear usuario</h2>
          <form id="formAlta" class="space-y-4">
            <div>
              <label class="label" for="aEmail">Email</label>
              <input class="input" type="email" id="aEmail" required placeholder="nombre@${esc(company.app.emailDomain)}">
            </div>
            <div>
              <label class="label" for="aNombre">Nombre completo</label>
              <input class="input" id="aNombre" placeholder="Juan Pérez">
            </div>
            <div>
              <label class="label" for="aClave">Contraseña inicial</label>
              <input class="input" type="password" id="aClave" required minlength="8" autocomplete="new-password" placeholder="mínimo 8 caracteres">
            </div>
            <div>
              <label class="label" for="aRol">Rol</label>
              <select class="input" id="aRol">
                <option value="lector">Lector</option>
                <option value="admin">Administrador</option>
              </select>
            </div>
            <button type="submit" class="btn-primary w-full">Crear y asignar permisos</button>
            <p class="text-xs text-slate-500">Pasale la contraseña por un canal seguro y pedile que la cambie desde «Cambiar contraseña».</p>
          </form>
        </div>

        <div class="card overflow-hidden lg:order-1 lg:col-span-2">
          <table class="w-full text-left text-sm">
            <thead class="border-b border-slate-200 bg-slate-50 text-xs uppercase tracking-wider text-slate-500">
              <tr>
                <th class="px-5 py-3 font-semibold">Usuario</th>
                <th class="px-5 py-3 font-semibold">Rol</th>
                <th class="px-5 py-3 font-semibold">Tableros</th>
                <th class="px-5 py-3"></th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-200">
              ${lista.map((u) => {
                const yo = u.id === perfil.uid
                return `
              <tr class="hover:bg-slate-50">
                <td class="px-5 py-4">
                  <p class="font-medium text-slate-900">${esc(u.nombre || '—')}</p>
                  <p class="text-xs text-slate-500">${esc(u.email)}</p>
                </td>
                <td class="px-5 py-4">
                  ${rolBadge(u)}
                  ${!u.activo ? '<span class="badge ml-1 bg-rose-50 text-rose-700 ring-1 ring-inset ring-rose-100">Inactivo</span>' : ''}
                </td>
                <td class="px-5 py-4 text-slate-500">${u.rol === 'admin' ? 'todos' : nTableros(u.id)}</td>
                <td class="px-5 py-4">
                  <div class="flex items-center justify-end gap-2">
                    <a href="#admin/usuarios/${esc(u.id)}" class="btn-ghost !px-3 !py-1.5 text-xs">Permisos</a>
                    <button type="button" class="btn-danger !px-3 !py-1.5 text-xs" data-borrar-usuario="${esc(u.id)}" data-email="${esc(u.email)}" ${yo ? 'disabled' : ''}>Eliminar</button>
                  </div>
                </td>
              </tr>
              <tr class="bg-slate-50/60">
                <td colspan="4" class="px-5 py-3">
                  <form class="flex flex-wrap items-center gap-3" data-editar-usuario="${esc(u.id)}">
                    <input class="input !w-auto !py-1.5 text-xs" name="nombre" value="${esc(u.nombre || '')}" placeholder="Nombre completo">
                    <select class="input !w-auto !py-1.5 text-xs" name="rol" ${yo ? 'disabled' : ''}>
                      <option value="lector" ${u.rol === 'lector' ? 'selected' : ''}>Lector</option>
                      <option value="admin" ${u.rol === 'admin' ? 'selected' : ''}>Administrador</option>
                    </select>
                    <label class="flex items-center gap-2 text-xs text-slate-600">
                      <input type="checkbox" name="activo" class="checkbox !h-3.5 !w-3.5" ${u.activo ? 'checked' : ''} ${yo ? 'disabled' : ''}>
                      Activo
                    </label>
                    <button type="submit" class="btn-ghost !px-3 !py-1.5 text-xs">Guardar</button>
                  </form>
                </td>
              </tr>`
              }).join('')}
            </tbody>
          </table>
        </div>
      </div>
    </main>`
  }

  async function crearUsuario() {
    const email = $('aEmail').value.trim().toLowerCase()
    const clave = $('aClave').value
    const nombre = $('aNombre').value.trim()
    const rol = $('aRol').value === 'admin' ? 'admin' : 'lector'
    if (!email || clave.length < 8) { flash('Email válido y contraseña de al menos 8 caracteres.', 'error'); return render() }
    const uid = await cuentas.crear(email, clave)
    await perfiles.guardar(uid, { nombre, email, rol, activo: true, creado: new Date().toISOString() })
    flash(`Usuario ${email} creado.`)
    ir(`#admin/usuarios/${uid}`)
  }

  async function editarUsuario(form) {
    const uid = form.dataset.editarUsuario
    const u = U.find((x) => x.id === uid)
    if (!u) return
    const yo = uid === perfil.uid
    // Uno mismo no puede quitarse el rol de admin ni desactivarse (las reglas también lo impiden).
    const rol = yo ? 'admin' : form.rol.value === 'admin' ? 'admin' : 'lector'
    const activo = yo ? true : form.activo.checked
    const datos = { nombre: form.nombre.value.trim(), email: u.email, rol, activo, creado: u.creado || new Date().toISOString() }
    await perfiles.guardar(uid, datos, { cuenta: !yo })
    flash('Usuario actualizado.')
    render()
  }

  // ---------------------------------------------------------------------------
  // Permisos de un usuario
  // ---------------------------------------------------------------------------
  function vPermisos(uid) {
    if (!T || !U) return cargando()
    const u = U.find((x) => x.id === uid)
    if (!u) return noDisponible('No encontrado', 'El usuario no existe.')
    const lista = [...T].sort(porNombre)
    const nAsignados = lista.filter((t) => (t.lectores || []).includes(uid)).length
    return `
    <main class="mx-auto max-w-3xl px-4 py-10 sm:px-6 lg:px-8">
      ${flashHtml()}
      ${volver('#admin/usuarios', 'Volver a usuarios')}
      <h1 class="mt-1 text-2xl font-semibold tracking-tight text-slate-900">${esc(nombreUsuario(u))}</h1>
      <p class="mb-8 mt-1 text-sm text-slate-500">${esc(u.email)} · ${plural(nAsignados, 'tablero')} ${nAsignados === 1 ? 'asignado' : 'asignados'}</p>
      ${u.rol === 'admin' ? `
      <div class="mb-6 rounded-lg border border-brand-200 bg-brand-50 px-4 py-3 text-sm text-brand-800">
        Esta cuenta es <strong>administradora</strong>: ve todos los tableros activos sin importar lo que marques acá.
        Los permisos igual se guardan, y aplican si más adelante pasa a ser lector.
      </div>` : ''}
      ${!u.activo ? `
      <div class="mb-6 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
        Esta cuenta está inactiva. Los permisos se guardan y aplican cuando la vuelvas a activar en Usuarios.
      </div>` : ''}
      <form id="formPermisos" data-uid="${esc(uid)}" class="space-y-6">
        ${!lista.length ? `<div class="card px-6 py-12 text-center text-sm text-slate-500">No hay tableros cargados todavía. <a href="#admin/tableros" class="font-medium text-brand-600 hover:underline">Creá el primero en Gestión</a>.</div>` : ''}
        ${lista.length ? `
        <section class="card overflow-hidden">
          <h2 class="border-b border-slate-200 bg-slate-50 px-5 py-3 text-xs font-semibold uppercase tracking-wider text-slate-500">Tableros y colecciones</h2>
          <ul class="divide-y divide-slate-200">
            ${lista.map((t) => `
            <li>
              <label class="flex cursor-pointer items-start gap-3 px-5 py-4 hover:bg-slate-50">
                <input type="checkbox" value="${esc(t.id)}" class="checkbox mt-0.5" ${(t.lectores || []).includes(uid) ? 'checked' : ''}>
                <span class="min-w-0">
                  <span class="block font-medium text-slate-900">${esc(t.nombre)}
                    ${chipColeccion(t)}
                    ${!t.activo ? '<span class="badge ml-1 bg-slate-100 text-slate-500 ring-1 ring-inset ring-slate-200">Inactivo</span>' : ''}</span>
                  ${t.descripcion ? `<span class="block text-sm text-slate-500">${esc(t.descripcion)}</span>` : ''}
                </span>
              </label>
            </li>`).join('')}
          </ul>
        </section>` : ''}
        <div class="sticky bottom-0 flex items-center justify-between gap-3 border-t border-slate-200 bg-slate-100/95 py-4 backdrop-blur">
          <button type="button" class="btn-ghost" data-todos="#formPermisos">Marcar / desmarcar todos</button>
          <button type="submit" class="btn-primary">Guardar permisos</button>
        </div>
      </form>
    </main>`
  }

  async function guardarPermisosUsuario(form) {
    const uid = form.dataset.uid
    const elegidos = new Set([...form.querySelectorAll('input[type="checkbox"]:checked')].map((c) => c.value))
    const cambios = []
    for (const t of T) {
      const tiene = (t.lectores || []).includes(uid)
      if (elegidos.has(t.id) && !tiene) cambios.push({ id: t.id, agregar: uid })
      if (!elegidos.has(t.id) && tiene) cambios.push({ id: t.id, quitar: uid })
    }
    if (cambios.length) await tableros.guardarPermisos(cambios)
    const n = (k) => cambios.filter((c) => c[k]).length
    flash(`Permisos actualizados: ${n('agregar')} agregado(s), ${n('quitar')} quitado(s).`)
    render()
  }

  // ---------------------------------------------------------------------------
  // Cambiar contraseña
  // ---------------------------------------------------------------------------
  function vClave() {
    return `
    <main class="mx-auto max-w-md px-4 py-10 sm:px-6 lg:px-8">
      ${flashHtml()}
      ${volver('#tableros', 'Volver a mis tableros')}
      <h1 class="mb-8 mt-1 text-2xl font-semibold tracking-tight text-slate-900">Cambiar contraseña</h1>
      <form id="formClave" class="card space-y-4 p-6">
        <div>
          <label class="label" for="cActual">Contraseña actual</label>
          <input class="input" type="password" id="cActual" required autocomplete="current-password" placeholder="••••••••">
        </div>
        <div>
          <label class="label" for="cNueva">Nueva contraseña</label>
          <input class="input" type="password" id="cNueva" required minlength="8" autocomplete="new-password" placeholder="••••••••">
          <p class="mt-1.5 text-xs text-slate-500">Al menos 8 caracteres.</p>
        </div>
        <div>
          <label class="label" for="cRepetir">Repetir contraseña</label>
          <input class="input" type="password" id="cRepetir" required minlength="8" autocomplete="new-password" placeholder="••••••••">
        </div>
        <div class="flex justify-end gap-3 border-t border-slate-200 pt-4">
          <a href="#tableros" class="btn-ghost">Cancelar</a>
          <button type="submit" class="btn-primary">Guardar</button>
        </div>
      </form>
    </main>`
  }

  async function cambiarClave() {
    const nueva = $('cNueva').value
    if (nueva.length < 8) { flash('La contraseña debe tener al menos 8 caracteres.', 'error'); return render() }
    if (nueva !== $('cRepetir').value) { flash('Las contraseñas no coinciden.', 'error'); return render() }
    await cuentas.cambiarClave($('cActual').value, nueva)
    flash('Contraseña actualizada.')
    ir('#tableros')
  }

  // ---------------------------------------------------------------------------
  // Router
  // ---------------------------------------------------------------------------
  const ruta = () => (location.hash.replace(/^#/, '').split('?')[0] || 'tableros').split('/')
  let turno = 0

  async function render() {
    const r = ruta()
    const mio = ++turno
    renderNav(r)
    let html
    if (r[0] !== 'tablero') ui.col = null
    if (r[0] === 'tablero' && r[1]) html = await vTablero(r[1], r[2])
    else if (r[0] === 'cuenta' && r[1] === 'clave') html = vClave()
    else if (r[0] === 'admin' && !esAdmin) html = noDisponible('Sin permisos', 'Necesitás una cuenta de administrador para acceder a esta sección.')
    else if (r[0] === 'admin' && r[1] === 'tablero' && r[2]) html = await vFormTablero(r[2])
    else if (r[0] === 'admin' && r[1] === 'coleccion' && r[2] === 'nuevo') html = await vFormTablero('nuevo', 'coleccion')
    else if (r[0] === 'admin' && r[1] === 'usuarios' && r[2]) html = vPermisos(r[2])
    else if (r[0] === 'admin' && r[1] === 'usuarios') html = vUsuarios()
    else if (r[0] === 'admin') html = vGestion()
    else if (r[0] === 'tableros') html = vTableros()
    else html = noDisponible('No encontrado', 'La página que buscás no existe.')
    if (mio !== turno) return // llegó otra navegación mientras se cargaba esta
    $('view').innerHTML = html
    if ($('colPaginas')) numerarPaginas()
    document.title = `${cliente.nombre} · ${company.app.name}`
  }

  // Los datos llegan en vivo. Solo se redibuja sola la vista de lectura (Mis tableros) o una vista que
  // estaba esperando datos ("Cargando…"). En los formularios (matriz, permisos, usuarios) un redibujo
  // borraría lo que el admin está marcando sin guardar; esas vistas se redibujan después de cada acción.
  const alLlegar = () => {
    if (ruta()[0] === 'tableros' || $('view').querySelector('[data-cargando]')) render()
  }

  tableros.escuchar(perfil, (lista) => { T = lista; alLlegar() }, (e) => { console.error(e); T = []; alLlegar() })
  if (esAdmin) perfiles.escucharTodos((lista) => { U = lista; alLlegar() }, (e) => { console.error(e); U = []; alLlegar() })
  listarEjemplos().then((l) => { ejemplos = l; if (l.length && ruta()[0] === 'tableros') render() })

  window.addEventListener('hashchange', () => {
    if (ruta()[0] === 'tableros') ui.filtro = leerFiltroUrl()
    window.scrollTo(0, 0)
    render()
  })

  // ---------------------------------------------------------------------------
  // Eventos (delegados: las vistas se redibujan con innerHTML)
  // ---------------------------------------------------------------------------
  // El menú «Nuevo» (details) se cierra al tocar fuera de él o al elegir una opción.
  document.addEventListener('click', (e) => {
    document.querySelectorAll('details[data-nuevo][open]').forEach((d) => {
      if (!d.contains(e.target) || e.target.closest('a')) d.open = false
    })
  })

  document.addEventListener('click', async (e) => {
    const el = e.target.closest('button, [data-ejemplo]')
    if (!el) return
    if (el.matches('[data-salir]')) return salir()
    if (el.matches('[data-consola]')) return irConsola()

    if (el.matches('[data-todos]')) {
      const boxes = document.querySelectorAll(`${el.dataset.todos} input[type="checkbox"]:not([data-sel]):not([data-sel-todos])`)
      const marcar = [...boxes].some((b) => !b.checked)
      boxes.forEach((b) => { b.checked = marcar })
      return
    }

    // Colección: flechas del visor y editor de tableros.
    if (el.matches('[data-col-ant]')) return irPagina(ui.col.i - 1)
    if (el.matches('[data-col-sig]')) return irPagina(ui.col.i + 1)
    if (el.matches('[data-p-agregar]')) {
      $('colPaginas').insertAdjacentHTML('beforeend', filaPagina({}))
      numerarPaginas()
      $('colPaginas').lastElementChild.querySelector('[data-p-nombre]').focus()
      return
    }
    const fila = el.closest('[data-pagina]')
    if (fila && el.matches('[data-p-subir]') && fila.previousElementSibling) { fila.parentNode.insertBefore(fila, fila.previousElementSibling); return numerarPaginas() }
    if (fila && el.matches('[data-p-bajar]') && fila.nextElementSibling) { fila.parentNode.insertBefore(fila.nextElementSibling, fila); return numerarPaginas() }
    if (fila && el.matches('[data-p-quitar]')) { fila.remove(); return numerarPaginas() }

    if (el.matches('[data-ejemplo]')) return abrirVisor(el.dataset.ejemplo, el.dataset.nombre)
    if (el.id === 'visorCerrar') return cerrarVisor()

    if (el.matches('[data-borrar-tablero]')) {
      if (!confirm(`¿Eliminar el tablero «${el.dataset.nombre}» y todos sus permisos?`)) return
      el.disabled = true
      try { await tableros.borrar(el.dataset.borrarTablero); flash('Tablero eliminado junto con sus permisos.'); ir('#admin/tableros') } catch (err) { fail(err); render() }
      return
    }

    if (el.matches('[data-quitar-sel]')) {
      const sel = [...document.querySelectorAll('#matriz input[data-sel]:checked')]
      if (!sel.length) return
      const nombres = sel.map((c) => `«${c.dataset.nombre}»`).join(', ')
      if (!confirm(sel.length === 1
        ? `¿Eliminar el tablero ${nombres} y todos sus permisos?`
        : `¿Eliminar estos ${sel.length} tableros y todos sus permisos?\n\n${nombres}`)) return
      el.disabled = true
      try {
        for (const c of sel) await tableros.borrar(c.dataset.sel)
        flash(sel.length === 1 ? 'Tablero eliminado junto con sus permisos.' : `${sel.length} tableros eliminados junto con sus permisos.`)
      } catch (err) { fail(err) }
      render()
      return
    }

    if (el.matches('[data-borrar-usuario]')) {
      if (!confirm(`¿Eliminar definitivamente a ${el.dataset.email} del portal?`)) return
      el.disabled = true
      try {
        await perfiles.borrar(el.dataset.borrarUsuario)
        flash(`Usuario eliminado del portal. Para borrar también su cuenta de acceso, eliminala en la consola de Firebase › Authentication.`)
      } catch (err) { fail(err) }
      render()
    }
  })

  document.addEventListener('submit', async (e) => {
    const f = e.target
    const acciones = {
      matriz: async () => { await guardarMatriz(f); render() },
      formTablero: () => guardarTablero(f),
      formAlta: crearUsuario,
      formPermisos: () => guardarPermisosUsuario(f),
      formClave: cambiarClave
    }
    const accion = acciones[f.id] || (f.dataset.editarUsuario ? () => editarUsuario(f) : null)
    if (!accion) return
    e.preventDefault()
    const btn = f.querySelector('button[type="submit"]')
    if (btn) btn.disabled = true
    try { await accion() } catch (err) { fail(err); render() } finally { if (btn) btn.disabled = false }
  })

  // Selección de tableros en Gestión: el botón «Quitar» aparece al tildar al menos uno.
  function actualizarSeleccion() {
    const todas = [...document.querySelectorAll('#matriz input[data-sel]')]
    const n = todas.filter((c) => c.checked).length
    const btn = document.querySelector('[data-quitar-sel]')
    const todos = document.querySelector('[data-sel-todos]')
    if (btn) {
      btn.classList.toggle('hidden', !n)
      btn.classList.toggle('inline-flex', n > 0)
      btn.querySelector('[data-sel-cuenta]').textContent = n > 1 ? `(${n})` : ''
    }
    if (todos) {
      todos.checked = n > 0 && n === todas.length
      todos.indeterminate = n > 0 && n < todas.length
    }
  }

  document.addEventListener('change', (e) => {
    if (e.target.id === 'colSel') return irPagina(Number(e.target.value))
    if (e.target.matches('[data-sel-todos]')) {
      document.querySelectorAll('#matriz input[data-sel]').forEach((c) => { c.checked = e.target.checked })
      return actualizarSeleccion()
    }
    if (e.target.matches('[data-sel]')) return actualizarSeleccion()
    if (e.target.name !== 'ver') return
    ui.filtro = [...document.querySelectorAll('#filtro input[name="ver"]:checked')].map((c) => c.value)
    const total = document.querySelectorAll('#filtro input[name="ver"]').length
    // Se refleja en la URL para poder compartir o recargar el filtro (ninguno tildado = no mostrar nada).
    history.replaceState(null, '', ui.filtro.length === total ? '#tableros' : `#tableros?ver=${ui.filtro.join(',')}`)
    render()
  })

  document.addEventListener('input', (e) => {
    if (e.target.id !== 'busqueda') return
    ui.busqueda = e.target.value
    const pos = e.target.selectionStart
    render().then(() => { const b = $('busqueda'); if (b) { b.focus(); b.setSelectionRange(pos, pos) } })
  })

  // Visor de ejemplos
  function abrirVisor(src, nombre) {
    $('visorImg').src = src
    $('visorImg').alt = nombre || ''
    $('visorTxt').textContent = nombre || ''
    $('visor').classList.remove('hidden')
    document.body.classList.add('overflow-hidden')
    $('visorCerrar').focus()
  }
  function cerrarVisor() {
    if ($('visor').classList.contains('hidden')) return
    $('visor').classList.add('hidden')
    $('visorImg').src = ''
    document.body.classList.remove('overflow-hidden')
  }
  $('visor').addEventListener('click', (e) => { if (e.target === $('visor')) cerrarVisor() })
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      cerrarVisor()
      document.querySelectorAll('details[data-nuevo][open]').forEach((d) => { d.open = false })
    }
    // Flechas del teclado en una colección (salvo que se esté escribiendo o eligiendo en la lista).
    if (ui.col && $('colFrame') && !e.target.closest('input, textarea, select')) {
      if (e.key === 'ArrowLeft') irPagina(ui.col.i - 1)
      if (e.key === 'ArrowRight') irPagina(ui.col.i + 1)
    }
  })

  if (!location.hash) history.replaceState(null, '', '#tableros')
  render()
}
