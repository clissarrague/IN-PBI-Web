import { createClient } from '@supabase/supabase-js'

const { SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY } = process.env

if (!SUPABASE_URL || !SUPABASE_ANON_KEY || !SUPABASE_SERVICE_ROLE_KEY) {
  console.error(
    '\n[config] Faltan variables de entorno de Supabase.\n' +
      '         Copiá .env.example a .env y completá SUPABASE_URL, SUPABASE_ANON_KEY y SUPABASE_SERVICE_ROLE_KEY.\n'
  )
  process.exit(1)
}

/**
 * Cliente publico: se usa unicamente para validar credenciales contra Supabase Auth
 * (signInWithPassword). No persiste sesion: la sesion la maneja Express.
 */
export const supabasePublic = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: { persistSession: false, autoRefreshToken: false }
})

/**
 * Cliente administrativo: hace bypass de RLS. Vive solo en el servidor.
 * Toda lectura/escritura de profiles, dashboards y permisos pasa por aca.
 */
export const supabaseAdmin = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false }
})
