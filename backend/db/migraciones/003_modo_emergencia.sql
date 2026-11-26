-- 003, Modo emergencia: un interruptor que hace que todos los teléfonos dejen
-- de usar la nube y funcionen solo con lo guardado en el teléfono.
-- Correr una sola vez en el SQL Editor de Supabase.

create table config_app (
  id smallint primary key default 1 check (id = 1),
  modo_emergencia boolean not null default false,
  mensaje_emergencia text not null default '',
  actualizado_por uuid references usuarios (id),
  actualizado_en timestamptz not null default now()
);
create trigger config_app_actualizado before update on config_app
  for each row execute function tocar_actualizado_en();

alter table config_app enable row level security;
create policy ver_config on config_app for select using (true);
create policy admin_cambia_config on config_app for all
  using (soy_admin()) with check (soy_admin());

revoke all on config_app from anon;
grant select on config_app to anon;
grant select, insert, update, delete on config_app to authenticated;

insert into config_app default values;

-- ---------------------------------------------------------------------
-- Si alguna vez la app no deja entrar y hay que activarlo desde acá
-- (SQL Editor de Supabase), estas son las dos líneas:
--
--   update config_app set modo_emergencia = true,  mensaje_emergencia = 'Motivo';
--   update config_app set modo_emergencia = false, mensaje_emergencia = '';
-- ---------------------------------------------------------------------
