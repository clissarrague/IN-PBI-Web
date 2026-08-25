import { Router } from 'express'
import { supabaseAdmin } from '../lib/supabase.js'
import { requireAuth } from '../middleware/auth.js'

const router = Router()

router.use(requireAuth)

router.get('/password', (req, res) => {
  res.render('account/password', { title: 'Cambiar contraseña' })
})

router.post('/password', async (req, res) => {
  const password = String(req.body.password || '')
  const passwordConfirm = String(req.body.password_confirm || '')

  if (password.length < 8) {
    req.flash('error', 'La contraseña debe tener al menos 8 caracteres.')
    return res.redirect('/account/password')
  }
  if (password !== passwordConfirm) {
    req.flash('error', 'Las contraseñas no coinciden.')
    return res.redirect('/account/password')
  }

  const { error } = await supabaseAdmin.auth.admin.updateUserById(req.session.user.id, { password })
  if (error) {
    req.flash('error', `No se pudo cambiar la contraseña: ${error.message}`)
    return res.redirect('/account/password')
  }

  req.flash('success', 'Contraseña actualizada.')
  res.redirect('/dashboards')
})

export default router
