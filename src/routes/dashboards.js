import { Router } from 'express'
import { supabaseAdmin } from '../lib/supabase.js'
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
      .select('id, name, description, category')
      .eq('is_active', true)
      .order('category', { ascending: true })
      .order('name', { ascending: true })
    if (error) throw error
    return data ?? []
  }

  const { data, error } = await supabaseAdmin
    .from('dashboard_permissions')
    .select('dashboards!inner(id, name, description, category, is_active)')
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

router.get('/', async (req, res, next) => {
  try {
    const dashboards = await listAccessibleDashboards(req.session.user)
    const groups = dashboards.reduce((acc, d) => {
      const key = d.category?.trim() || 'General'
      ;(acc[key] ||= []).push(d)
      return acc
    }, {})
    res.render('dashboards/index', { title: 'Mis tableros', groups, total: dashboards.length })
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
