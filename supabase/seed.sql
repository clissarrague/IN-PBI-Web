-- ============================================================================
-- PBN BI Portal — datos de ejemplo
-- Ejecutar DESPUES de schema.sql, en Supabase Studio > SQL Editor.
-- Los nombres/categorias son placeholders: renombralos desde el portal
-- (Gestion > Editar) o cambiandolos aca antes de correrlo.
-- ============================================================================

insert into public.dashboards (name, description, category, embed_url, is_active)
values
  (
    'Tablero 1',
    'Primer reporte de ejemplo cargado desde el seed.',
    'General',
    'https://app.powerbi.com/view?r=eyJrIjoiYTRkMmRlNjgtMzgyNi00MDk3LTkwZGYtYWNjNTMyMmM5YjExIiwidCI6IjQxYzYwZGNkLTE1ZjItNDNjYi04ZTFhLTU5YTMwMzAzNzk0ZCJ9',
    true
  ),
  (
    'Tablero 2',
    'Segundo reporte de ejemplo cargado desde el seed.',
    'General',
    'https://app.powerbi.com/view?r=eyJrIjoiMWI4ZDNlMWItYjdlNS00ZTA0LWJlMTYtZDc2YjUxZTM2MDY1IiwidCI6IjQxYzYwZGNkLTE1ZjItNDNjYi04ZTFhLTU5YTMwMzAzNzk0ZCJ9',
    true
  ),
  (
    'Tablero 3',
    'Tercer reporte de ejemplo cargado desde el seed.',
    'General',
    'https://app.powerbi.com/view?r=eyJrIjoiNDg2ZmJkOGEtNTZiMy00ZDM5LWE1ZTktOGMxZjI1ZDgyNGFmIiwidCI6IjQxYzYwZGNkLTE1ZjItNDNjYi04ZTFhLTU5YTMwMzAzNzk0ZCJ9',
    true
  )
on conflict do nothing;
