import { Router } from 'express'
import { supabasePublic, supabaseAdmin } from '../lib/supabase.js'

const router = Router()

router.get('/login', (req, res) => {
  if (req.session.user) return res.redirect('/dashboards')
  res.render('login', {
    title: 'Ingresar',
    revoked: req.query.revoked === '1'
  })
})

router.post('/login', async (req, res) => {
  const email = String(req.body.email || '').trim().toLowerCase()
  const password = String(req.body.password || '')

  if (!email || !password) {
    req.flash('error', 'Completá email y contraseña.')
    return res.redirect('/login')
  }

  const { data, error } = await supabasePublic.auth.signInWithPassword({ email, password })

  if (error || !data?.user) {
    req.flash('error', 'Email o contraseña incorrectos.')
    return res.redirect('/login')
  }

  const { data: profile } = await supabaseAdmin
    .from('profiles')
    .select('id, email, full_name, role, is_active')
    .eq('id', data.user.id)
    .single()

  if (!profile) {
    req.flash('error', 'Tu usuario no tiene un perfil asociado. Contactá al administrador.')
    return res.redirect('/login')
  }

  if (!profile.is_active) {
    req.flash('error', 'Tu cuenta está desactivada. Contactá al administrador.')
    return res.redirect('/login')
  }

  // regenerate() descarta la sesion vieja, asi que guardamos el destino antes.
  const target = req.session.returnTo || '/dashboards'

  // Regenerar la sesion evita session fixation.
  req.session.regenerate((err) => {
    if (err) {
      req.flash('error', 'No se pudo iniciar la sesión. Probá de nuevo.')
      return res.redirect('/login')
    }
    req.session.user = profile
    req.session.save(() => res.redirect(target))
  })
})

router.post('/logout', (req, res) => {
  req.session.destroy(() => res.redirect('/login'))
})

export default router
