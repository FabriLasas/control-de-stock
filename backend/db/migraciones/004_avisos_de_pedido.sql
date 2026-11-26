-- 004, Avisos de pedido: el admin le avisa a una sucursal qué le va a llegar;
-- el encargado confirma que llegó bien o reporta qué salió mal.
-- Correr una sola vez en el SQL Editor de Supabase.

create type estado_pedido as enum ('pendiente', 'recibido', 'con_problemas', 'cancelado');
create type problema_pedido as enum ('no_llego', 'incompleto', 'de_mas', 'otro_insumo', 'danado', 'otro');

create table pedidos (
  id uuid primary key,
  empresa_id uuid not null references empresas (id),
  sucursal_id uuid not null references sucursales (id),
  creado_por uuid not null references usuarios (id),
  titulo text not null check (length(trim(titulo)) > 0),
  mensaje text not null default '',
  llega_aprox date,
  estado estado_pedido not null default 'pendiente',
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  eliminado_en timestamptz
);
create index pedidos_sucursal on pedidos (sucursal_id, creado_en desc);

create table pedido_items (
  pedido_id uuid not null references pedidos (id) on delete cascade,
  insumo_id text not null,
  nombre text not null,
  unidad text not null default '',
  cantidad numeric(12, 4) not null check (cantidad > 0),
  orden integer not null default 0,
  primary key (pedido_id, insumo_id)
);

create table pedido_reportes (
  id uuid primary key,
  pedido_id uuid not null references pedidos (id) on delete cascade,
  empresa_id uuid not null references empresas (id),
  sucursal_id uuid not null references sucursales (id),
  reportado_por uuid not null references usuarios (id),
  problemas problema_pedido[] not null default '{}',
  items jsonb not null default '[]',
  comentario text not null default '',
  creado_en timestamptz not null default now(),
  revisado_en timestamptz,
  revisado_por uuid references usuarios (id),
  constraint otro_con_comentario check (not ('otro' = any (problemas)) or length(trim(comentario)) > 0)
);
create index pedido_reportes_pedido on pedido_reportes (pedido_id, creado_en desc);
create index pedido_reportes_sin_revisar on pedido_reportes (empresa_id) where revisado_en is null;

create trigger pedidos_actualizado before update on pedidos
  for each row execute function tocar_actualizado_en();

create function estado_por_reporte() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update pedidos
     set estado = case when cardinality(new.problemas) = 0 then 'recibido' else 'con_problemas' end::estado_pedido
   where id = new.pedido_id;
  return new;
end $$;
create trigger pedido_reportes_estado after insert on pedido_reportes
  for each row execute function estado_por_reporte();

alter table pedidos enable row level security;
alter table pedido_items enable row level security;
alter table pedido_reportes enable row level security;

create policy ver_pedidos on pedidos for select
  using (empresa_id = mi_empresa() and puedo_ver_sucursal(sucursal_id));
create policy admin_gestiona_pedidos on pedidos for all
  using (empresa_id = mi_empresa() and soy_admin())
  with check (empresa_id = mi_empresa() and soy_admin());

create policy ver_items_pedido on pedido_items for select
  using (exists (select 1 from pedidos p where p.id = pedido_id));
create policy admin_gestiona_items_pedido on pedido_items for all
  using (soy_admin() and exists (select 1 from pedidos p where p.id = pedido_id))
  with check (soy_admin() and exists (select 1 from pedidos p where p.id = pedido_id));

create policy ver_reportes on pedido_reportes for select
  using (empresa_id = mi_empresa() and puedo_ver_sucursal(sucursal_id));
create policy reportar_pedido on pedido_reportes for insert
  with check (empresa_id = mi_empresa()
              and reportado_por = usuario_actual_id()
              and revisado_en is null
              and puedo_ver_sucursal(sucursal_id)
              and exists (select 1 from pedidos p
                          where p.id = pedido_id and p.sucursal_id = pedido_reportes.sucursal_id
                            and p.eliminado_en is null and p.estado <> 'cancelado'));
create policy admin_revisa_reporte on pedido_reportes for update
  using (empresa_id = mi_empresa() and soy_admin())
  with check (empresa_id = mi_empresa() and soy_admin());

revoke all on pedidos, pedido_items, pedido_reportes from anon;
grant select, insert, update, delete on pedidos, pedido_items, pedido_reportes to authenticated;
revoke execute on function estado_por_reporte() from anon, public;

-- Para que los avisos y los reportes lleguen al instante a quien tenga la app abierta.
alter publication supabase_realtime add table pedidos, pedido_reportes;
