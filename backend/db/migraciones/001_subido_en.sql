-- 001, subido_en en stocks (para bases creadas con una versión anterior de supabase.sql).
-- Un stock contado sin señal puede llegar al servidor días después: la ventana de
-- edición de 24 hs ahora cuenta desde que llegó, para que pueda terminar de subir sus items.
-- Correr una sola vez en el SQL Editor de Supabase.

alter table stocks add column subido_en timestamptz not null default now();

create function fijar_subido_en() returns trigger
language plpgsql set search_path = public as $$
begin
  new.subido_en := case when tg_op = 'INSERT' then now() else old.subido_en end;
  return new;
end $$;
create trigger stocks_subido_en before insert or update on stocks
  for each row execute function fijar_subido_en();

create or replace function puedo_editar_stock(s stocks) returns boolean
language sql stable set search_path = public as $$
  select s.empresa_id = mi_empresa()
     and (soy_admin()
          or (s.usuario_id = usuario_actual_id()
              and greatest(s.fecha_hora, s.subido_en) > now() - interval '24 hours'))
$$;

revoke execute on function fijar_subido_en() from anon, public;
grant execute on function fijar_subido_en() to authenticated;
