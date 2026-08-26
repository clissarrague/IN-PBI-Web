import { Router } from 'express'
import { supabaseAdmin } from '../lib/supabase.js'
import { requireAuth, requireAdmin } from '../middleware/auth.js'

const router = Router()

router.use(requireAuth, requireAdmin)

/** Solo aceptamos embeds servidos por Power BI. */
function normalizeEmbedUrl(raw) {
  const value = String(raw || '').trim()
  if (!value) return { error: 'La URL de embed es obligatoria.' }

  let url
  try {
    url = new URL(value)
  } catch {
    return { error: 'La URL de embed no es válida.' }
  }

  if (url.protocol !== 'https:') {
    return { error: 'La URL de embed debe usar https.' }
  }
  if (!/(^|\.)powerbi\.com$/i.test(url.hostname)) {
    return { error: 'La URL debe apuntar a un dominio de powerbi.com.' }
  }
  return { value: url.toString() }
}

/** El radio manda 'testing' o 'production'; cualquier otra cosa cae a 'testing'. */
function normalizeStatus(raw) {
  return raw === 'production' ? 'production' : 'testing'
}

// ---------------------------------------------------------------------------
// Tableros
// ---------------------------------------------------------------------------

/**
 * Matriz tableros x usuarios: una fila por tablero, una columna por usuario,
 * y un checkbox en cada cruce que representa el permiso de lectura.
 */
router.get('/dashboards', async (req, res, next) => {
  try {
    const [dashboardsRes, usersRes, permsRes] = await Promise.all([
      supabaseAdmin
        .from('dashboards')
        .select('id, name, description, category, is_active')
        .order('category', { ascending: true, nullsFirst: true })
        .order('name', { ascending: true }),
      supabaseAdmin
        .from('profiles')
        .select('id, email, full_name, role, is_active')
        .order('role', { ascending: true })
        .order('email', { ascending: true }),
      supabaseAdmin.from('dashboard_permissions').select('dashboard_id, profile_id')
    ])

    if (dashboardsRes.error) throw dashboardsRes.error
    if (usersRes.error) throw usersRes.error
    if (permsRes.error) throw permsRes.error

    const granted = new Set(
      (permsRes.data ?? []).map((p) => `${p.dashboard_id}:${p.profile_id}`)
    )

    res.render('admin/dashboards', {
      title: 'Gestión de tableros',
      dashboards: dashboardsRes.data ?? [],
      users: usersRes.data ?? [],
      granted
    })
  } catch (err) {
    next(err)
  }
})

/**
 * Guarda la matriz completa. Cada checkbox marcado llega como "dashboardId:profileId".
 * Como el formulario contiene TODOS los cruces, lo ausente es una revocacion.
 */
router.post('/permissions/matrix', async (req, res, next) => {
  try {
    const raw = req.body.perms
    const list = Array.isArray(raw) ? raw : raw ? [raw] : []
    const isPair = /^[0-9a-f-]{36}:[0-9a-f-]{36}$/i
    const submitted = new Set(list.filter((k) => isPair.test(k)))

    const { data: current, error } = await supabaseAdmin
      .from('dashboard_permissions')
      .select('dashboard_id, profile_id')
    if (error) throw error

    const currentSet = new Set((current ?? []).map((p) => `${p.dashboard_id}:${p.profile_id}`))
    const toAdd = [...submitted].filter((k) => !currentSet.has(k))
    const toRemove = [...currentSet].filter((k) => !submitted.has(k))

    if (toAdd.length) {
      const { error: insertError } = await supabaseAdmin.from('dashboard_permissions').insert(
        toAdd.map((k) => {
          const [dashboard_id, profile_id] = k.split(':')
          return { dashboard_id, profile_id, granted_by: req.session.user.id }
        })
      )
      if (insertError) throw insertError
    }

    // Agrupamos por tablero para no disparar una query por cruce.
    const removeByDashboard = new Map()
    for (const key of toRemove) {
      const [dashboardId, profileId] = key.split(':')
      if (!removeByDashboard.has(dashboardId)) removeByDashboard.set(dashboardId, [])
      removeByDashboard.get(dashboardId).push(profileId)
    }
    for (const [dashboardId, profileIds] of removeByDashboard) {
      const { error: deleteError } = await supabaseAdmin
        .from('dashboard_permissions')
        .delete()
        .eq('dashboard_id', dashboardId)
        .in('profile_id', profileIds)
      if (deleteError) throw deleteError
    }

    req.flash(
      'success',
      toAdd.length || toRemove.length
        ? `Permisos guardados: ${toAdd.length} agregado(s), ${toRemove.length} quitado(s).`
        : 'No hubo cambios en los permisos.'
    )
    res.redirect('/admin/dashboards')
  } catch (err) {
    next(err)
  }
})

router.get('/dashboards/new', (req, res) => {
  res.render('admin/dashboard-form', {
    title: 'Nuevo tablero',
    dashboard: { name: '', description: '', category: '', embed_url: '', is_active: true, status: 'testing' },
    isNew: true
  })
})

router.get('/dashboards/:id/edit', async (req, res, next) => {
  try {
    const { data: dashboard } = await supabaseAdmin
      .from('dashboards')
      .select('id, name, description, category, embed_url, is_active, status')
      .eq('id', req.params.id)
      .single()

    if (!dashboard) {
      return res.status(404).render('error', {
        title: 'No encontrado',
        code: 404,
        message: 'El tablero no existe.'
      })
    }

    res.render('admin/dashboard-form', {
      title: `Editar ${dashboard.name}`,
      dashboard,
      isNew: false
    })
  } catch (err) {
    next(err)
  }
})

router.post('/dashboards', async (req, res, next) => {
  try {
    const embed = normalizeEmbedUrl(req.body.embed_url)
    const name = String(req.body.name || '').trim()

    if (!name) {
      req.flash('error', 'El nombre es obligatorio.')
      return res.redirect('/admin/dashboards/new')
    }
    if (embed.error) {
      req.flash('error', embed.error)
      return res.redirect('/admin/dashboards/new')
    }

    const { error } = await supabaseAdmin.from('dashboards').insert({
      name,
      description: String(req.body.description || '').trim() || null,
      category: String(req.body.category || '').trim() || null,
      embed_url: embed.value,
      is_active: req.body.is_active === 'on',
      status: normalizeStatus(req.body.status),
      created_by: req.session.user.id
    })
    if (error) throw error

    req.flash('success', `Tablero "${name}" creado.`)
    res.redirect('/admin/dashboards')
  } catch (err) {
    next(err)
  }
})

router.post('/dashboards/:id', async (req, res, next) => {
  try {
    const embed = normalizeEmbedUrl(req.body.embed_url)
    const name = String(req.body.name || '').trim()

    if (!name || embed.error) {
      req.flash('error', embed.error || 'El nombre es obligatorio.')
      return res.redirect(`/admin/dashboards/${req.params.id}/edit`)
    }

    const { error } = await supabaseAdmin
      .from('dashboards')
      .update({
        name,
        description: String(req.body.description || '').trim() || null,
        category: String(req.body.category || '').trim() || null,
        embed_url: embed.value,
        is_active: req.body.is_active === 'on',
        status: normalizeStatus(req.body.status)
      })
      .eq('id', req.params.id)
    if (error) throw error

    req.flash('success', 'Tablero actualizado.')
    res.redirect('/admin/dashboards')
  } catch (err) {
    next(err)
  }
})

router.post('/dashboards/:id/delete', async (req, res, next) => {
  try {
    const { error } = await supabaseAdmin.from('dashboards').delete().eq('id', req.params.id)
    if (error) throw error
    req.flash('success', 'Tablero eliminado junto con sus permisos.')
    res.redirect('/admin/dashboards')
  } catch (err) {
    next(err)
  }
})

// ---------------------------------------------------------------------------
// Usuarios
// ---------------------------------------------------------------------------

router.get('/users', async (req, res, next) => {
  try {
    const { data: users, error } = await supabaseAdmin
      .from('profiles')
      // dashboard_permissions apunta dos veces a profiles (profile_id y granted_by),
      // asi que hay que nombrar la FK para que PostgREST sepa cual seguir.
      .select(
        'id, email, full_name, role, is_active, created_at, ' +
          'dashboard_permissions!dashboard_permissions_profile_id_fkey(count)'
      )
      .order('created_at', { ascending: false })
    if (error) throw error

    res.render('admin/users', { title: 'Administrar usuarios', users: users ?? [] })
  } catch (err) {
    next(err)
  }
})

router.post('/users', async (req, res, next) => {
  try {
    const email = String(req.body.email || '').trim().toLowerCase()
    const password = String(req.body.password || '')
    const fullName = String(req.body.full_name || '').trim()
    const role = req.body.role === 'admin' ? 'admin' : 'viewer'

    if (!email || password.length < 8) {
      req.flash('error', 'Email válido y contraseña de al menos 8 caracteres.')
      return res.redirect('/admin/users')
    }

    const { data, error } = await supabaseAdmin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { full_name: fullName, role }
    })
    if (error) {
      req.flash('error', `No se pudo crear el usuario: ${error.message}`)
      return res.redirect('/admin/users')
    }

    // El trigger crea el profile; nos aseguramos de que rol y nombre queden firmes.
    await supabaseAdmin
      .from('profiles')
      .update({ full_name: fullName, role })
      .eq('id', data.user.id)

    req.flash('success', `Usuario ${email} creado.`)
    res.redirect(`/admin/users/${data.user.id}/permissions`)
  } catch (err) {
    next(err)
  }
})

router.post('/users/:id', async (req, res, next) => {
  try {
    const isSelf = req.params.id === req.session.user.id
    const role = req.body.role === 'admin' ? 'admin' : 'viewer'
    const isActive = req.body.is_active === 'on'

    if (isSelf && (role !== 'admin' || !isActive)) {
      req.flash('error', 'No podés quitarte a vos mismo el rol de admin ni desactivarte.')
      return res.redirect('/admin/users')
    }

    const { error } = await supabaseAdmin
      .from('profiles')
      .update({
        full_name: String(req.body.full_name || '').trim() || null,
        role,
        is_active: isActive
      })
      .eq('id', req.params.id)
    if (error) throw error

    req.flash('success', 'Usuario actualizado.')
    res.redirect('/admin/users')
  } catch (err) {
    next(err)
  }
})

router.post('/users/:id/delete', async (req, res, next) => {
  try {
    if (req.params.id === req.session.user.id) {
      req.flash('error', 'No podés eliminar tu propia cuenta.')
      return res.redirect('/admin/users')
    }
    // Borrar de auth.users cascadea a profiles y a dashboard_permissions.
    const { error } = await supabaseAdmin.auth.admin.deleteUser(req.params.id)
    if (error) throw error

    req.flash('success', 'Usuario eliminado.')
    res.redirect('/admin/users')
  } catch (err) {
    next(err)
  }
})

// ---------------------------------------------------------------------------
// Permisos: que tableros ve cada usuario
// ---------------------------------------------------------------------------

router.get('/users/:id/permissions', async (req, res, next) => {
  try {
    const [{ data: profile }, { data: dashboards }, { data: granted }] = await Promise.all([
      supabaseAdmin
        .from('profiles')
        .select('id, email, full_name, role, is_active')
        .eq('id', req.params.id)
        .single(),
      supabaseAdmin
        .from('dashboards')
        .select('id, name, description, category, is_active')
        .order('category', { ascending: true })
        .order('name', { ascending: true }),
      supabaseAdmin
        .from('dashboard_permissions')
        .select('dashboard_id')
        .eq('profile_id', req.params.id)
    ])

    if (!profile) {
      return res.status(404).render('error', {
        title: 'No encontrado',
        code: 404,
        message: 'El usuario no existe.'
      })
    }

    const grantedIds = new Set((granted ?? []).map((g) => g.dashboard_id))
    const groups = (dashboards ?? []).reduce((acc, d) => {
      const key = d.category?.trim() || 'General'
      ;(acc[key] ||= []).push({ ...d, granted: grantedIds.has(d.id) })
      return acc
    }, {})

    res.render('admin/permissions', {
      title: `Permisos de ${profile.email}`,
      profile,
      groups,
      grantedCount: grantedIds.size
    })
  } catch (err) {
    next(err)
  }
})

router.post('/users/:id/permissions', async (req, res, next) => {
  try {
    const profileId = req.params.id
    const raw = req.body.dashboard_ids
    const selected = new Set(Array.isArray(raw) ? raw : raw ? [raw] : [])

    const { data: current } = await supabaseAdmin
      .from('dashboard_permissions')
      .select('dashboard_id')
      .eq('profile_id', profileId)

    const currentIds = new Set((current ?? []).map((r) => r.dashboard_id))
    const toAdd = [...selected].filter((id) => !currentIds.has(id))
    const toRemove = [...currentIds].filter((id) => !selected.has(id))

    if (toAdd.length) {
      const { error } = await supabaseAdmin.from('dashboard_permissions').insert(
        toAdd.map((dashboard_id) => ({
          dashboard_id,
          profile_id: profileId,
          granted_by: req.session.user.id
        }))
      )
      if (error) throw error
    }

    if (toRemove.length) {
      const { error } = await supabaseAdmin
        .from('dashboard_permissions')
        .delete()
        .eq('profile_id', profileId)
        .in('dashboard_id', toRemove)
      if (error) throw error
    }

    req.flash(
      'success',
      `Permisos actualizados: ${toAdd.length} agregado(s), ${toRemove.length} quitado(s).`
    )
    res.redirect(`/admin/users/${profileId}/permissions`)
  } catch (err) {
    next(err)
  }
})

export default router
