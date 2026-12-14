// Consola de Clientes: solo para el superadministrador. Alta y edición de clientes (nombre, sigla, color,
// logo, activo) y acceso a cada uno. Al guardar un cliente sin base, la Cloud Function crearBaseCliente
// (functions/index.js) crea su base Firestore y le publica las reglas; si falla, se puede reintentar desde acá
// o correr scripts/alta-cliente.js en la PC.
import { esc, insignia, logoMarca, aplicarColor, company } from './marca.js'
import { menuUsuario } from './menu.js'

export function iniciarConsola({ usuario, control, salir, entrar }) {
  const $ = (id) => document.getElementById(id)
  let C = null
  let flashMsg = null
  let logoNuevo = null // data URL del logo elegido en el formulario (o '' para quitarlo)
  const creando = new Set() // clientes cuya base se está creando
  const errorBase = {} // id -> último error al crear la base
  const listas = new Set() // bases creadas en esta sesión (por si la respuesta llega antes que el cambio del documento)
  const conBase = (c) => c.baseLista === true || listas.has(c.id)

  const flash = (texto, tipo = 'ok') => { flashMsg = { texto, tipo } }
  const flashHtml = () => {
    if (!flashMsg) return ''
    const cls = flashMsg.tipo === 'error' ? 'border-rose-200 bg-rose-50 text-rose-800' : 'border-emerald-200 bg-emerald-50 text-emerald-800'
    const h = `<div class="mb-6 rounded-lg border px-4 py-3 text-sm ${cls}" role="status">${esc(flashMsg.texto)}</div>`
    flashMsg = null
    return h
  }
  const fail = (e) => {
    if (!(e && e.mensaje)) console.error(e)
    flash(e && e.code === 'permission-denied' ? 'No tenés permiso para hacer este cambio.' : (e && e.mensaje) || 'No se pudo guardar el cambio. Probá de nuevo.', 'error')
  }
  const ruta = () => (location.hash.replace(/^#/, '') || 'consola').split('/')
  const ir = (hash) => { if (location.hash === hash) render(); else location.hash = hash }
  const comando = (id) => `node scripts/alta-cliente.js ${id}`
  const slug = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').replace(/^[^a-z]+/, '').slice(0, 30)

  function renderNav() {
    $('nav').className = 'sticky top-0 z-40 border-b border-slate-200 bg-white/85 backdrop-blur'
    $('nav').innerHTML = `
      <div class="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        <a href="#consola" class="flex items-center gap-2.5">
          ${logoMarca ? `<img src="${esc(logoMarca)}" alt="${esc(company.provider.name)}" class="h-9 w-9 rounded-lg object-cover">` : ''}
          <span class="text-sm font-semibold tracking-tight text-slate-900">${esc(company.app.name)} · Consola de clientes</span>
        </a>
        ${menuUsuario({ nombre: usuario.displayName || usuario.email, email: usuario.email, rol: 'Superadministrador' })}
      </div>`
  }

  const spinner = '<svg class="h-4 w-4 shrink-0 animate-spin" viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle cx="12" cy="12" r="10" stroke="currentColor" stroke-width="3" class="opacity-25"/><path d="M22 12a10 10 0 00-10-10" stroke="currentColor" stroke-width="3" stroke-linecap="round"/></svg>'

  const avisoBase = (c) => creando.has(c.id) ? `
    <div class="flex items-start gap-3 rounded-lg border border-sky-200 bg-sky-50 px-4 py-3 text-sm text-sky-800" data-creando>
      ${spinner}
      <div>
        <p class="font-medium">Creando la base de datos <code>${esc(c.baseDatos)}</code>…</p>
        <p class="mt-1 text-xs">Tarda alrededor de un minuto. Cuando termine se habilita el botón «Entrar».</p>
      </div>
    </div>` : `
    <div class="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
      <p class="font-medium">Falta crear la base de datos de este cliente.</p>
      ${errorBase[c.id] ? `<p class="mt-1 text-rose-700">${esc(errorBase[c.id])}</p>` : ''}
      <button type="button" class="btn-primary mt-3 !px-3 !py-1.5 text-xs" data-crear-base="${esc(c.id)}">${errorBase[c.id] ? 'Reintentar' : 'Crear base de datos'}</button>
      <p class="mt-3 text-xs">También se puede crear desde la PC: <code>${esc(comando(c.id))}</code></p>
    </div>`

  // La consola llama a la Cloud Function y muestra el avance; la lista se actualiza sola al quedar baseLista.
  function mensajeBase(e) {
    const code = String(e && e.code || '')
    if (code === 'functions/internal' && /^internal$/i.test(e.message)) {
      return 'No se pudo hablar con la función que crea las bases. ¿Está publicada? (firebase deploy --only functions)'
    }
    if (code === 'functions/deadline-exceeded') return 'La creación tardó demasiado. Esperá un minuto y tocá «Reintentar».'
    return (e && e.message) || 'No se pudo crear la base de datos.'
  }
  function redibujar(id) {
    const r = ruta()
    if (r.length === 1 || (r[1] === 'cliente' && r[2] === id)) render()
  }
  async function crearBase(id) {
    if (creando.has(id)) return
    creando.add(id)
    delete errorBase[id]
    redibujar(id)
    try {
      await control.crearBase(id)
      listas.add(id)
      const c = C && C.find((x) => x.id === id)
      flash(`La base de datos de «${c ? c.nombre : id}» está lista. Ya podés entrar.`)
    } catch (e) {
      console.error(e)
      errorBase[id] = mensajeBase(e)
    } finally {
      creando.delete(id)
      redibujar(id)
    }
  }

  // ---------------------------------------------------------------------------
  // Listado
  // ---------------------------------------------------------------------------
  function vListado() {
    if (!C) return '<main data-cargando class="mx-auto max-w-7xl px-4 py-10 text-sm text-slate-500 sm:px-6 lg:px-8">Cargando…</main>'
    const lista = [...C].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'))
    return `
    <main class="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      ${flashHtml()}
      <div class="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 class="text-2xl font-semibold tracking-tight text-slate-900">Clientes</h1>
          <p class="mt-1 text-sm text-slate-500">Cada cliente tiene su propia base de datos con sus usuarios, tableros y permisos.</p>
        </div>
        <a href="#consola/cliente/nuevo" class="btn-primary">+ Nuevo cliente</a>
      </div>
      ${!lista.length ? `
      <div class="card flex flex-col items-center justify-center px-6 py-20 text-center">
        <div class="mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-slate-100 text-2xl">🏢</div>
        <h2 class="text-lg font-medium text-slate-900">Todavía no hay clientes</h2>
        <p class="mt-1 max-w-sm text-sm text-slate-500">Creá el primero: nombre, sigla, color y logo.</p>
        <a href="#consola/cliente/nuevo" class="btn-primary mt-6">+ Nuevo cliente</a>
      </div>` : `
      <div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        ${lista.map((c) => `
        <div class="card flex flex-col p-5">
          <div class="flex items-start gap-3">
            ${insignia(c, 'h-11 w-11 text-sm')}
            <div class="min-w-0 flex-1">
              <h3 class="truncate font-medium text-slate-900">${esc(c.nombre)}</h3>
              <p class="truncate font-mono text-xs text-slate-500">${esc(c.baseDatos)}</p>
            </div>
            ${!c.activo ? '<span class="badge bg-rose-50 text-rose-700 ring-1 ring-inset ring-rose-100">Suspendido</span>'
              : creando.has(c.id) ? '<span class="badge bg-sky-50 text-sky-700 ring-1 ring-inset ring-sky-100">Creando base…</span>'
              : !conBase(c) ? '<span class="badge bg-amber-50 text-amber-700 ring-1 ring-inset ring-amber-100">Sin base</span>'
              : '<span class="badge bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-100">Activo</span>'}
          </div>
          ${!conBase(c) ? `<div class="mt-3">${avisoBase(c)}</div>` : ''}
          <div class="mt-5 flex items-center justify-end gap-2">
            <a href="#consola/cliente/${esc(c.id)}" class="btn-ghost !px-3 !py-1.5 text-xs">Editar</a>
            <button type="button" class="btn-primary !px-3 !py-1.5 text-xs" data-entrar="${esc(c.id)}" ${conBase(c) ? '' : 'disabled title="Primero hay que crear su base de datos"'}>Entrar →</button>
          </div>
        </div>`).join('')}
      </div>`}
    </main>`
  }

  // ---------------------------------------------------------------------------
  // Nuevo / editar cliente
  // ---------------------------------------------------------------------------
  function vForm(id) {
    if (!C) return vListado()
    const esNuevo = id === 'nuevo'
    const c = esNuevo
      ? { id: '', nombre: '', sigla: '', color: company.theme.brandColor, logo: '', activo: true, baseLista: false }
      : C.find((x) => x.id === id)
    if (!c) return `<main class="mx-auto max-w-2xl px-4 py-10"><p class="text-sm text-slate-500">El cliente no existe.</p><a href="#consola" class="btn-ghost mt-4">Volver</a></main>`
    const logo = logoNuevo !== null ? logoNuevo : c.logo
    return `
    <main class="mx-auto max-w-2xl px-4 py-10 sm:px-6 lg:px-8">
      ${flashHtml()}
      <a href="#consola" class="text-xs font-medium text-slate-500 hover:text-slate-900">← Volver a clientes</a>
      <h1 class="mb-8 mt-1 text-2xl font-semibold tracking-tight text-slate-900">${esNuevo ? 'Nuevo cliente' : esc(c.nombre)}</h1>
      ${!esNuevo && !conBase(c) ? `<div class="mb-6">${avisoBase(c)}</div>` : ''}
      <form id="formCliente" data-id="${esc(c.id)}" class="card space-y-5 p-6">
        <div>
          <label class="label" for="kNombre">Nombre</label>
          <input class="input" id="kNombre" required maxlength="80" value="${esc(c.nombre)}" placeholder="Petroban S.R.L">
        </div>
        <div class="grid gap-5 sm:grid-cols-2">
          <div>
            <label class="label" for="kId">Identificador</label>
            <input class="input font-mono text-xs" id="kId" required pattern="[a-z][a-z0-9\\-]{1,29}" maxlength="30" value="${esc(c.id)}" placeholder="petroban" ${esNuevo ? '' : 'disabled'}>
            <p class="mt-1.5 text-xs text-slate-500">${esNuevo ? 'Minúsculas, números y guiones. No se puede cambiar después: su base será <code>cli-&lt;identificador&gt;</code>.' : `Base de datos: <code>${esc(c.baseDatos)}</code>`}</p>
          </div>
          <div>
            <label class="label" for="kSigla">Sigla</label>
            <input class="input" id="kSigla" maxlength="4" value="${esc(c.sigla)}" placeholder="PBN">
            <p class="mt-1.5 text-xs text-slate-500">Hasta 4 letras. Se usa si no hay logo.</p>
          </div>
        </div>
        <div>
          <span class="label">Color principal</span>
          <div class="flex items-center gap-3">
            <input type="color" id="kColor" value="${esc(c.color)}" class="h-10 w-14 cursor-pointer rounded border border-slate-300 bg-white p-1">
            <input class="input !w-32 font-mono text-xs" id="kColorTxt" value="${esc(c.color)}" pattern="#[0-9a-fA-F]{6}" maxlength="7">
            <span class="btn-primary pointer-events-none !px-3 !py-1.5 text-xs" id="kMuestra" style="background:${esc(c.color)}">Botón de ejemplo</span>
          </div>
          <p class="mt-1.5 text-xs text-slate-500">Botones, links y detalles del portal de este cliente.</p>
        </div>
        <div>
          <span class="label">Logo</span>
          <div class="flex items-center gap-4">
            <div id="kLogoPrev">${insignia({ ...c, logo }, 'h-14 w-14 text-sm')}</div>
            <label class="btn-ghost cursor-pointer !px-3 !py-1.5 text-xs">
              Elegir imagen…
              <input type="file" id="kLogo" accept="image/png,image/jpeg,image/webp,image/svg+xml" class="hidden">
            </label>
            ${logo ? '<button type="button" class="text-xs font-medium text-rose-600 hover:underline" data-quitar-logo>Quitar</button>' : ''}
          </div>
          <p class="mt-1.5 text-xs text-slate-500">PNG, JPG, WEBP o SVG. Se achica a 256 px y se guarda con el cliente.</p>
        </div>
        <label class="flex items-center gap-3 rounded-lg border border-slate-200 bg-slate-50 px-4 py-3">
          <input type="checkbox" id="kActivo" class="checkbox" ${c.activo ? 'checked' : ''}>
          <span class="text-sm">
            <span class="font-medium text-slate-900">Activo</span>
            <span class="block text-xs text-slate-500">Si lo suspendés, nadie de este cliente puede entrar (sus datos no se borran).</span>
          </span>
        </label>
        <div class="flex justify-end gap-3 border-t border-slate-200 pt-5">
          <a href="#consola" class="btn-ghost">Cancelar</a>
          <button type="submit" class="btn-primary">${esNuevo ? 'Crear cliente' : 'Guardar cambios'}</button>
        </div>
      </form>
    </main>`
  }

  // Achica la imagen a 256 px como máximo y la devuelve como data URL (se guarda dentro del documento).
  function leerLogo(archivo) {
    return new Promise((resolve, reject) => {
      const r = new FileReader()
      r.onerror = () => reject(new Error('No se pudo leer la imagen.'))
      r.onload = () => {
        const img = new Image()
        img.onerror = () => reject(new Error('El archivo no es una imagen válida.'))
        img.onload = () => {
          const k = Math.min(1, 256 / Math.max(img.width, img.height))
          const canvas = document.createElement('canvas')
          canvas.width = Math.max(1, Math.round(img.width * k))
          canvas.height = Math.max(1, Math.round(img.height * k))
          canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height)
          const png = canvas.toDataURL('image/png')
          resolve(png.length < 280000 ? png : canvas.toDataURL('image/jpeg', 0.85))
        }
        img.src = r.result
      }
      r.readAsDataURL(archivo)
    })
  }

  async function guardar(form) {
    const esNuevo = !form.dataset.id
    const id = esNuevo ? $('kId').value.trim() : form.dataset.id
    const nombre = $('kNombre').value.trim()
    const color = $('kColorTxt').value.trim()
    if (!nombre) throw { mensaje: 'El nombre es obligatorio.' }
    if (!/^[a-z][a-z0-9-]{1,29}$/.test(id)) throw { mensaje: 'El identificador tiene que empezar con una letra y llevar solo minúsculas, números y guiones (2 a 30 caracteres).' }
    if (!/^#[0-9a-fA-F]{6}$/.test(color)) throw { mensaje: 'El color tiene que tener el formato #RRGGBB.' }
    const previo = C.find((x) => x.id === id)
    if (esNuevo && previo) throw { mensaje: `Ya existe un cliente con el identificador «${id}».` }
    const ahora = new Date().toISOString()
    await control.guardarCliente(id, {
      nombre,
      sigla: $('kSigla').value.trim().toUpperCase().slice(0, 4),
      color,
      logo: logoNuevo !== null ? logoNuevo : (previo && previo.logo) || '',
      activo: $('kActivo').checked,
      baseDatos: `cli-${id}`,
      baseLista: previo ? previo.baseLista === true : false,
      creado: (previo && previo.creado) || ahora,
      actualizado: ahora
    })
    logoNuevo = null
    const sinBase = !(previo && previo.baseLista === true)
    flash(esNuevo ? `Cliente «${nombre}» creado.` : 'Cliente actualizado.')
    ir(esNuevo ? `#consola/cliente/${id}` : '#consola')
    // Al guardar un cliente sin base, se crea sola (Cloud Function).
    if (sinBase) crearBase(id)
  }

  // ---------------------------------------------------------------------------
  // Router y eventos
  // ---------------------------------------------------------------------------
  function render() {
    const r = ruta()
    renderNav()
    aplicarColor(company.theme.brandColor)
    $('view').innerHTML = r[1] === 'cliente' && r[2] ? vForm(r[2]) : vListado()
    document.title = `Consola · ${company.app.name}`
  }

  control.escucharClientes((lista) => {
    C = lista
    // Se redibuja solo el listado (en el formulario borraría lo que se está editando).
    if (ruta().length === 1 || $('view').querySelector('[data-cargando]')) render()
  }, (e) => { console.error(e); C = []; render() })

  window.addEventListener('hashchange', () => { logoNuevo = null; window.scrollTo(0, 0); render() })

  document.addEventListener('click', (e) => {
    const el = e.target.closest('button')
    if (!el) return
    if (el.matches('[data-salir]')) return salir()
    if (el.matches('[data-entrar]')) return entrar(el.dataset.entrar)
    if (el.matches('[data-crear-base]')) return crearBase(el.dataset.crearBase)
    if (el.matches('[data-quitar-logo]')) {
      logoNuevo = ''
      $('kLogoPrev').innerHTML = insignia({ sigla: $('kSigla').value, nombre: $('kNombre').value, color: $('kColorTxt').value }, 'h-14 w-14 text-sm')
      el.remove()
    }
  })

  document.addEventListener('input', (e) => {
    const t = e.target
    if (t.id === 'kColor' || t.id === 'kColorTxt') {
      const v = t.value
      if (/^#[0-9a-fA-F]{6}$/.test(v)) {
        $('kColor').value = v
        $('kColorTxt').value = v
        $('kMuestra').style.background = v
      }
    }
    // Sugiere el identificador a partir del nombre mientras no lo hayan tocado a mano.
    if (t.id === 'kNombre' && $('kId') && !$('kId').disabled && !$('kId').dataset.tocado) $('kId').value = slug(t.value)
    if (t.id === 'kId') t.dataset.tocado = '1'
  })

  document.addEventListener('change', async (e) => {
    if (e.target.id !== 'kLogo' || !e.target.files[0]) return
    try {
      logoNuevo = await leerLogo(e.target.files[0])
      $('kLogoPrev').innerHTML = insignia({ logo: logoNuevo, nombre: $('kNombre').value }, 'h-14 w-14 text-sm')
    } catch (err) {
      alert(err.message)
    }
  })

  document.addEventListener('submit', async (e) => {
    if (e.target.id !== 'formCliente') return
    e.preventDefault()
    const btn = e.target.querySelector('button[type="submit"]')
    btn.disabled = true
    try {
      await guardar(e.target)
    } catch (err) {
      // Sin redibujar: así no se pierde lo que se cargó en el formulario.
      fail(err)
      const main = $('view').querySelector('main')
      main.querySelector('[role="status"]')?.remove()
      main.insertAdjacentHTML('afterbegin', flashHtml())
      window.scrollTo(0, 0)
    } finally { btn.disabled = false }
  })

  if (!location.hash.startsWith('#consola')) history.replaceState(null, '', '#consola')
  render()
}
