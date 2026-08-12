-- ============================================================================
-- Migracion: tabla de sesiones
-- Reemplaza el MemoryStore por defecto de express-session (no sobrevive entre
-- invocaciones serverless) por un store persistente sobre esta tabla, leido y
-- escrito por src/lib/session-store.js via el cliente admin (bypass RLS).
-- Ejecutar en Supabase Studio > SQL Editor.
-- ============================================================================

create table if not exists public.sessions (
  sid    text primary key,
  sess   jsonb not null,
  expire timestamptz not null
);

create index if not exists sessions_expire_idx on public.sessions (expire);

alter table public.sessions enable row level security;
revoke all on public.sessions from anon, authenticated;
