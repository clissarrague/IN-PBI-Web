-- ============================================================================
-- Rollback: paginas por tablero
-- Se saco la navegacion propia de paginas: el portal muestra el reporte en un
-- solo iframe y recorta la barra nativa por CSS. La tabla queda sin uso.
-- Ejecutar en Supabase Studio > SQL Editor cuando quieras limpiarla.
-- OJO: borra las paginas cargadas. No se puede deshacer.
-- ============================================================================

drop table if exists public.dashboard_pages;
