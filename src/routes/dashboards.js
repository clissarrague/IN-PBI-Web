import { Router } from 'express'
import { supabaseAdmin } from '../lib/supabase.js'
import { listDemoImages } from '../lib/drive.js'
import { requireAuth } from '../middleware/auth.js'

const router = Router()

router.use(requireAuth)

/**
 * Devuelve los tableros activos que el usuario tiene asignados.
 * Un admin ve todos. Nota: `embed_url` NO se selecciona aca — el listado
 * nunca debe contener el link de publish-to-web.
 */
async function listAccessibleDashboards(user) {
  if (user.role === 'admin') {
    const { data, error } = await supabaseAdmin
      .from('dashboards')
      .select('id, name, description, category, status')
      .eq('is_active', true)
      .order('category', { ascending: true })
      .order('name', { ascending: true })
    if (error) throw error
    return data ?? []
  }

  const { data, error } = await supabaseAdmin
    .from('dashboard_permissions')
    .select('dashboards!inner(id, name, description, category, is_active, status)')
    .eq('profile_id', user.id)
    .eq('dashboards.is_active', true)
  if (error) throw error

  return (data ?? [])
    .map((row) => row.dashboards)
    .sort(
      (a, b) =>
        (a.category || '').localeCompare(b.category || '') || a.name.localeCompare(b.name)
    )
}

/** Chequea el permiso puntual sobre un tablero y devuelve el registro completo. */
async function getDashboardForUser(user, dashboardId) {
  const { data: dashboard } = await supabaseAdmin
    .from('dashboards')
    .select('id, name, description, category, embed_url, is_active, status')
    .eq('id', dashboardId)
    .single()

  if (!dashboard || !dashboard.is_active) return null
  if (user.role === 'admin') return dashboard

  const { count } = await supabaseAdmin
    .from('dashboard_permissions')
    .select('*', { count: 'exact', head: true })
    .eq('dashboard_id', dashboardId)
    .eq('profile_id', user.id)

  return count ? dashboard : null
}

/** Los tres tipos de tarjeta que el filtro puede prender o apagar. */
const FILTER_KEYS = ['production', 'testing', 'demo']

router.get('/', async (req, res, next) => {
  try {
    // Los demos no dependen de permisos (son material de muestra) y si Drive
    // falla vuelve [], asi que no puede romper el listado.
    const [all, demos] = await Promise.all([
      listAccessibleDashboards(req.session.user),
      listDemoImages()
    ])

    // Filtro multiple via ?status=production,testing.
    // Ojo con la diferencia entre "sin parametro" y "parametro vacio": sin
    // parametro se ven todos, pero `?status=` (que es lo que deja el cliente al
    // destildar todo) tiene que seguir mostrando nada al recargar, no todo.
    const pedidos =
      req.query.status === undefined
        ? null
        : String(req.query.status)
            .split(',')
            .map((s) => s.trim())
            .filter((s) => FILTER_KEYS.includes(s))
    const activos = pedidos === null ? FILTER_KEYS : pedidos

    // Se mandan SIEMPRE todas las tarjetas; la vista oculta las que no matchean
    // el filtro. Asi el filtro del cliente puede mostrarlas/ocultarlas al
    // instante sin volver a pedir nada, y sin JS el server ya las manda ocultas.
    const groups = all.reduce((acc, d) => {
      const key = d.category?.trim() || 'General'
      ;(acc[key] ||= []).push(d)
      return acc
    }, {})

    const visiblesTableros = all.filter((d) =>
      activos.includes(d.status === 'production' ? 'production' : 'testing')
    ).length
    const visiblesDemos = activos.includes('demo') ? demos.length : 0

    res.render('dashboards/index', {
      title: 'Mis tableros',
      groups,
      demos,
      activos,
      totalVisible: visiblesTableros + visiblesDemos,
      totalSinFiltrar: all.length + demos.length,
      totalTableros: all.length
    })
  } catch (err) {
    next(err)
  }
})

router.get('/:id', async (req, res, next) => {
  try {
    const dashboard = await getDashboardForUser(req.session.user, req.params.id)
    if (!dashboard) {
      return res.status(404).render('error', {
        title: 'Tablero no disponible',
        code: 404,
        message: 'El tablero no existe o no tenés permiso para verlo.'
      })
    }

    // embed_url NUNCA llega a la vista: el iframe apunta a /frame (mas abajo),
    // que hace el redirect server-side. Asi la URL de Power BI no queda escrita
    // en el HTML — solo aparece en la respuesta 302, no en el documento.
    const { embed_url, ...dashboardForView } = dashboard
    res.render('dashboards/show', { title: dashboard.name, dashboard: dashboardForView })
  } catch (err) {
    next(err)
  }
})

/**
 * El iframe del tablero apunta aca, no directo a Power BI: asi el link real
 * (con el parametro `r` de publish-to-web, que da acceso al reporte sin login
 * a cualquiera que lo tenga) nunca queda escrito en el HTML. Sigue pasando por
 * el mismo chequeo de permisos que /:id.
 *
 * Esto no lo esconde de una inspeccion activa de la pestaña Network — el
 * navegador tiene que conocer la URL real para pedirsela a Power BI, y el
 * header Location del 302 la va a mostrar ahi. Lo que si evita es que quede
 * a la vista con "Ver codigo fuente" o el panel Elements, que es el caso mas
 * comun. Ocultarla tambien de Network requeriria un proxy completo del
 * embed (reescribiendo cada JS/CSS/websocket que carga Power BI), demasiado
 * fragil para lo que vale ganar aca.
 */
router.get('/:id/frame', async (req, res, next) => {
  try {
    const dashboard = await getDashboardForUser(req.session.user, req.params.id)
    if (!dashboard) return res.status(404).end()

    res.set('Cache-Control', 'no-store')
    res.redirect(dashboard.embed_url)
  } catch (err) {
    next(err)
  }
})

export default router
