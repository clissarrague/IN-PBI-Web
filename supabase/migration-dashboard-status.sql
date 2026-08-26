-- ============================================================================
-- Migracion: estado del tablero (testing / produccion)
-- Se usa para la etiqueta de color en la esquina del reporte embebido.
-- Default 'production' porque los tableros que ya existen estan en uso real;
-- el formulario de "Nuevo tablero" elige 'testing' como default propio.
-- Ejecutar en Supabase Studio > SQL Editor.
-- ============================================================================

alter table public.dashboards
  add column if not exists status text not null default 'production'
    check (status in ('testing', 'production'));
