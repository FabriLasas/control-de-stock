-- 005, Editar avisos de pedido: guarda cuándo y qué cambió, para avisarle al encargado.
-- Además cierra el detalle que marcó el Security Advisor (función de trigger llamable desde la API).
-- Correr una sola vez en el SQL Editor de Supabase.

alter table pedidos add column editado_en timestamptz;
alter table pedidos add column cambios text not null default '';

revoke execute on function estado_por_reporte() from authenticated;
