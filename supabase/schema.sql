-- ============================================================================
-- PBN BI Portal — schema
-- Ejecutar en Supabase Studio > SQL Editor (una sola vez).
-- ============================================================================

create extension if not exists "pgcrypto";

-- ---------------------------------------------------------------------------
-- profiles: espejo de auth.users con el rol de aplicacion
-- ---------------------------------------------------------------------------
create table if not exists public.profiles (
  id          uuid primary key references auth.users(id) on delete cascade,
  email       text not null unique,
  full_name   text,
  role        text not null default 'viewer' check (role in ('admin', 'viewer')),
  is_active   boolean not null default true,
  created_at  timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- dashboards: cada link de Power BI (publish to web)
-- ---------------------------------------------------------------------------
create table if not exists public.dashboards (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  description text,
  category    text,
  embed_url   text not null,
  is_active   boolean not null default true,
  created_at  timestamptz not null default now(),
  created_by  uuid references public.profiles(id) on delete set null
);

create index if not exists dashboards_active_idx on public.dashboards (is_active);

-- ---------------------------------------------------------------------------
-- dashboard_permissions: asignacion directa usuario <-> tablero
-- ---------------------------------------------------------------------------
create table if not exists public.dashboard_permissions (
  dashboard_id uuid not null references public.dashboards(id) on delete cascade,
  profile_id   uuid not null references public.profiles(id)   on delete cascade,
  granted_at   timestamptz not null default now(),
  granted_by   uuid references public.profiles(id) on delete set null,
  primary key (dashboard_id, profile_id)
);

create index if not exists dashboard_permissions_profile_idx
  on public.dashboard_permissions (profile_id);

-- ---------------------------------------------------------------------------
-- Alta automatica de profile al crear un usuario en auth.users
-- ---------------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  insert into public.profiles (id, email, full_name, role)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data ->> 'full_name', ''),
    coalesce(new.raw_user_meta_data ->> 'role', 'viewer')
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- RLS activado SIN politicas: la anon key no puede leer ni escribir nada.
-- Todo el acceso pasa por el backend Express con la service_role key,
-- que hace bypass de RLS. Esto no tiene nada que ver con el RLS de Power BI.
-- ---------------------------------------------------------------------------
alter table public.profiles              enable row level security;
alter table public.dashboards            enable row level security;
alter table public.dashboard_permissions enable row level security;

revoke all on public.profiles              from anon, authenticated;
revoke all on public.dashboards            from anon, authenticated;
revoke all on public.dashboard_permissions from anon, authenticated;
