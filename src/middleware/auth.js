import { supabaseAdmin } from '../lib/supabase.js'

/**
 * Expone el usuario de la sesion a todas las vistas.
 */
export function exposeUser(req, res, next) {
  res.locals.currentUser = req.session.user || null
  res.locals.currentPath = req.path
  next()
}

/**
 * Exige sesion activa. Revalida contra la base en cada request para que
 * desactivar o borrar un usuario tenga efecto inmediato, sin esperar a que
 * expire la cookie.
 */
export async function requireAuth(req, res, next) {
  if (!req.session.user) {
    req.session.returnTo = req.originalUrl
    return res.redirect('/login')
  }

  const { data: profile, error } = await supabaseAdmin
    .from('profiles')
    .select('id, email, full_name, role, is_active')
    .eq('id', req.session.user.id)
    .single()

  if (error || !profile || !profile.is_active) {
    return req.session.destroy(() => res.redirect('/login?revoked=1'))
  }

  req.session.user = profile
  res.locals.currentUser = profile
  next()
}

export function requireAdmin(req, res, next) {
  if (req.session.user?.role !== 'admin') {
    return res.status(403).render('error', {
      title: 'Sin permisos',
      code: 403,
      message: 'Necesitás una cuenta de administrador para acceder a esta sección.'
    })
  }
  next()
}
