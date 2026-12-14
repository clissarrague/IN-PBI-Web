// Botón «ojo» en todos los campos de contraseña (login, alta de usuario, cambiar contraseña):
// muestra u oculta lo escrito. Las vistas se redibujan con innerHTML, así que se agrega a cada campo
// nuevo que aparece en la página.
const ojoAbierto = '<svg viewBox="0 0 20 20" fill="currentColor" class="h-5 w-5" aria-hidden="true"><path d="M10 12.5a2.5 2.5 0 100-5 2.5 2.5 0 000 5z"/><path fill-rule="evenodd" d="M.66 10.59a1.65 1.65 0 010-1.18C2.1 5.7 5.73 3 10 3s7.9 2.7 9.34 6.41c.15.38.15.8 0 1.18C17.9 14.3 14.27 17 10 17S2.1 14.3.66 10.59zM14 10a4 4 0 11-8 0 4 4 0 018 0z" clip-rule="evenodd"/></svg>'
const ojoTachado = '<svg viewBox="0 0 20 20" fill="currentColor" class="h-5 w-5" aria-hidden="true"><path fill-rule="evenodd" d="M3.28 2.22a.75.75 0 00-1.06 1.06l14.5 14.5a.75.75 0 101.06-1.06l-1.75-1.75a10.05 10.05 0 003.31-4.38 1.65 1.65 0 000-1.18C17.9 5.7 14.27 3 10 3a9.96 9.96 0 00-4.6 1.12L3.28 2.22zM7.75 6.69l1.1 1.1a2.5 2.5 0 013.36 3.36l1.1 1.1a4 4 0 00-5.56-5.56z" clip-rule="evenodd"/><path d="M10.75 16.97l-2.62-2.62a4 4 0 01-4.48-4.48L.9 7.12A10.1 10.1 0 00.66 9.41a1.65 1.65 0 000 1.18C2.1 14.3 5.73 17 10 17c.26 0 .5 0 .75-.03z"/></svg>'

function agregar(input) {
  if (input.dataset.ojo) return
  input.dataset.ojo = '1'
  const caja = document.createElement('div')
  caja.className = 'relative'
  input.parentNode.insertBefore(caja, input)
  caja.appendChild(input)
  input.classList.add('!pr-10')
  const btn = document.createElement('button')
  btn.type = 'button'
  btn.className = 'absolute inset-y-0 right-0 flex items-center px-3 text-slate-400 hover:text-slate-700'
  btn.setAttribute('aria-label', 'Mostrar contraseña')
  btn.dataset.ojoBtn = '1'
  btn.innerHTML = ojoAbierto
  btn.addEventListener('click', (e) => {
    e.preventDefault()
    const ver = input.type === 'password'
    input.type = ver ? 'text' : 'password'
    btn.innerHTML = ver ? ojoTachado : ojoAbierto
    btn.setAttribute('aria-label', ver ? 'Ocultar contraseña' : 'Mostrar contraseña')
    input.focus()
  })
  caja.appendChild(btn)
}

export function instalarOjos() {
  const revisar = () => document.querySelectorAll('input[type="password"]:not([data-ojo])').forEach(agregar)
  revisar()
  new MutationObserver(revisar).observe(document.body, { childList: true, subtree: true })
}
