-- =====================================================================
-- Control de Stock, esquema v2 (PostgreSQL 15+)
--
-- Reemplaza al esquema MySQL de backend/sql/schema.sql, que es anterior a la
-- app offline y no contempla sueltos, catálogo central, stock en vivo, etc.
--
-- Es SQL estándar de Postgres a propósito: corre igual en Supabase, Neon,
-- Railway, Render o un servidor propio. Lo único que cambia según el
-- proveedor es cómo se identifica al usuario de cada request: ver
-- usuario_actual_id() más abajo.
--
-- Pensado para una app offline-first: el teléfono genera los ids (uuid) y
-- puede crear registros sin señal; al volver la conexión los sube. Por eso
-- las tablas que se sincronizan tienen actualizado_en (lo pone el servidor,
-- sirve de cursor para "traeme lo que cambió desde X") y eliminado_en (un
-- borrado es una marca, para que también llegue a los otros teléfonos).
-- =====================================================================

-- ---------------------------------------------------------------------
-- Tipos
-- ---------------------------------------------------------------------
create type rol_usuario as enum ('admin', 'encargado');
create type tipo_suelto as enum ('gramos', 'kg', 'fraccion');
create type origen_stock as enum ('conteo', 'vivo');
create type tipo_movimiento as enum ('entrada', 'consumo', 'desperdicio');
create type estado_transferencia as enum ('enviada', 'recibida', 'cancelada');
create type tipo_aviso as enum ('general', 'faltante', 'pedido', 'transferencia');

-- ---------------------------------------------------------------------
-- Empresas: todo cuelga de una. Hoy hay una sola, pero permite que la misma
-- instalación sirva a más de un negocio sin rediseñar las tablas.
-- ---------------------------------------------------------------------
create table empresas (
  id uuid primary key default gen_random_uuid(),
  nombre text not null,
  creado_en timestamptz not null default now()
);

create table sucursales (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references empresas (id),
  nombre text not null,
  direccion text,
  activa boolean not null default true,
  actualizado_en timestamptz not null default now(),
  unique (empresa_id, nombre)
);

-- ---------------------------------------------------------------------
-- Usuarios: uno por persona. El admin ve todas las sucursales; el
-- encargado solo la suya.
-- ---------------------------------------------------------------------
create table usuarios (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references empresas (id),
  nombre text not null,
  email text not null unique,
  -- Nombre de usuario para iniciar sesión (en vez del mail). Con Supabase Auth
  -- la cuenta usa un mail interno armado con este usuario (ver core/nube/usuarios.ts).
  usuario text check (usuario is null or usuario ~ '^[a-z0-9._-]{3,30}$'),
  -- Hash bcrypt si el login lo maneja un backend propio; null si lo maneja
  -- el proveedor (Supabase Auth, Google): en ese caso usuarios.id = id del proveedor.
  password_hash text,
  rol rol_usuario not null default 'encargado',
  sucursal_id uuid references sucursales (id),
  activo boolean not null default true,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  constraint encargado_con_sucursal check (rol = 'admin' or sucursal_id is not null)
);
create unique index usuarios_usuario_unico on usuarios (usuario) where usuario is not null;

-- ---------------------------------------------------------------------
-- Catálogo central: lo edita el admin una vez y baja a todos los teléfonos.
-- id = el mismo slug que usa la app hoy (ej. 'medallon-carne').
-- ---------------------------------------------------------------------
create table insumos (
  empresa_id uuid not null references empresas (id),
  id text not null,
  nombre text not null,
  nombre_display text not null default '',
  unidad text not null default '',
  equivalencia numeric(12, 4) not null default 1 check (equivalencia > 0),
  codigo_barras text not null default '',
  categoria text not null default '',
  visible boolean not null default true,
  tipo_suelto tipo_suelto,
  equivalencia_kg numeric(12, 4) check (equivalencia_kg > 0),
  info text not null default '',
  orden integer not null default 0, -- posición en el catálogo (el orden en que se cuenta al cargar un stock)
  actualizado_en timestamptz not null default now(),
  eliminado_en timestamptz,
  primary key (empresa_id, id)
);

-- ---------------------------------------------------------------------
-- Última versión publicada de la app: si un teléfono tiene una más vieja,
-- le aparece un aviso con el link para descargarla. Una sola fila.
-- ---------------------------------------------------------------------
create table version_app (
  id smallint primary key default 1 check (id = 1),
  ultima_version text not null check (ultima_version ~ '^\d+\.\d+\.\d+$'),
  url_descarga text not null default '',
  notas text not null default '', -- qué trae de nuevo (se muestra en el aviso)
  obligatoria boolean not null default false, -- true = el aviso no se puede posponer
  actualizado_en timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Interruptor de emergencia: con modo_emergencia = true, todos los
-- teléfonos dejan de usar la nube (no suben stocks ni bajan el catálogo) y
-- funcionan solo con lo guardado en el teléfono, como las primeras versiones.
-- Lo cargado mientras tanto se sube solo al desactivarlo. Una sola fila.
-- ---------------------------------------------------------------------
create table config_app (
  id smallint primary key default 1 check (id = 1),
  modo_emergencia boolean not null default false,
  mensaje_emergencia text not null default '',
  actualizado_por uuid references usuarios (id),
  actualizado_en timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Stocks: cada conteo (o cierre de "stock en vivo") es un registro.
-- ---------------------------------------------------------------------
create table stocks (
  id uuid primary key, -- lo genera el teléfono, para poder crearlo sin señal
  empresa_id uuid not null references empresas (id),
  sucursal_id uuid not null references sucursales (id),
  usuario_id uuid not null references usuarios (id),
  tipo text not null, -- 'General', una categoría, o el nombre de un stock personalizado
  origen origen_stock not null default 'conteo',
  -- avisos del chequeo de revisión que quien cargó dejó pasar ("Está bien así"): [{producto_id, codigo, mensaje}]
  avisos_ignorados jsonb not null default '[]',
  fecha_hora timestamptz not null,
  -- Cuándo llegó al servidor (lo fija un trigger, no el teléfono). Un stock
  -- contado sin señal puede subir días después: la ventana de edición cuenta
  -- desde el más reciente de fecha_hora y subido_en, para que pueda terminar
  -- de subir sus items.
  subido_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  eliminado_en timestamptz
);
create index stocks_sucursal_fecha on stocks (sucursal_id, fecha_hora desc);
create index stocks_sync on stocks (empresa_id, actualizado_en);

-- Cada línea guarda una copia del insumo tal como estaba al contar: si después
-- cambia el catálogo (ej. la equivalencia), los stocks viejos no se alteran.
create table stock_items (
  stock_id uuid not null references stocks (id) on delete cascade,
  insumo_id text not null,
  nombre text not null,
  nombre_display text not null default '',
  unidad text not null default '',
  categoria text not null default '',
  equivalencia numeric(12, 4) not null default 1,
  tipo_suelto tipo_suelto,
  equivalencia_kg numeric(12, 4),
  cantidad numeric(12, 4),
  suelto numeric(12, 4),
  primary key (stock_id, insumo_id)
);

-- Entradas / consumos / desperdicios de "Stock en vivo" que llevaron a un stock final.
create table stock_movimientos (
  id uuid primary key,
  stock_id uuid not null references stocks (id) on delete cascade,
  insumo_id text not null,
  tipo tipo_movimiento not null,
  cantidad numeric(12, 4) not null check (cantidad > 0),
  nota text not null default '',
  usuario_id uuid references usuarios (id),
  fecha_hora timestamptz not null
);
create index stock_movimientos_stock on stock_movimientos (stock_id);

-- sucursal_id null = lo armó el admin para todas las sucursales.
create table stocks_personalizados (
  id uuid primary key,
  empresa_id uuid not null references empresas (id),
  sucursal_id uuid references sucursales (id),
  nombre text not null,
  insumo_ids text[] not null default '{}',
  creado_por uuid references usuarios (id),
  actualizado_en timestamptz not null default now(),
  eliminado_en timestamptz
);

-- ---------------------------------------------------------------------
-- Transferencias entre sucursales: el origen la envía, el destino la recibe.
-- ---------------------------------------------------------------------
create table transferencias (
  id uuid primary key,
  empresa_id uuid not null references empresas (id),
  sucursal_origen_id uuid not null references sucursales (id),
  sucursal_destino_id uuid not null references sucursales (id),
  estado estado_transferencia not null default 'enviada',
  nota text not null default '',
  enviada_por uuid not null references usuarios (id),
  enviada_en timestamptz not null,
  recibida_por uuid references usuarios (id),
  recibida_en timestamptz,
  actualizado_en timestamptz not null default now(),
  constraint origen_distinto_de_destino check (sucursal_origen_id <> sucursal_destino_id),
  constraint recibida_completa check ((estado = 'recibida') = (recibida_por is not null and recibida_en is not null))
);
create index transferencias_sync on transferencias (empresa_id, actualizado_en);

create table transferencia_items (
  transferencia_id uuid not null references transferencias (id) on delete cascade,
  insumo_id text not null,
  cantidad numeric(12, 4),
  suelto numeric(12, 4),
  primary key (transferencia_id, insumo_id),
  constraint algo_transferido check (coalesce(cantidad, 0) > 0 or coalesce(suelto, 0) > 0)
);

-- ---------------------------------------------------------------------
-- Avisos entre usuarios (faltantes, pedidos, generales). El destino es una
-- persona, una sucursal o un rol (ej. "a todos los admins"); si no se indica
-- ninguno, es para toda la empresa.
-- ---------------------------------------------------------------------
create table avisos (
  id uuid primary key,
  empresa_id uuid not null references empresas (id),
  autor_id uuid not null references usuarios (id),
  tipo tipo_aviso not null default 'general',
  para_usuario_id uuid references usuarios (id),
  para_sucursal_id uuid references sucursales (id),
  para_rol rol_usuario,
  mensaje text not null check (length(trim(mensaje)) > 0),
  insumo_id text, -- opcional: el insumo al que se refiere un faltante o pedido
  creado_en timestamptz not null default now(),
  constraint un_solo_destino check (num_nonnulls(para_usuario_id, para_sucursal_id, para_rol) <= 1)
);
create index avisos_sync on avisos (empresa_id, creado_en);

create table avisos_leidos (
  aviso_id uuid not null references avisos (id) on delete cascade,
  usuario_id uuid not null references usuarios (id),
  leido_en timestamptz not null default now(),
  primary key (aviso_id, usuario_id)
);

-- ---------------------------------------------------------------------
-- Avisos de pedido: el admin le avisa a una sucursal qué le va a llegar (y
-- cuándo, aproximado); el encargado confirma que llegó bien o reporta qué
-- salió mal. El estado del pedido lo actualiza solo el último reporte.
-- ---------------------------------------------------------------------
create type estado_pedido as enum ('pendiente', 'recibido', 'con_problemas', 'cancelado');
create type problema_pedido as enum ('no_llego', 'incompleto', 'de_mas', 'otro_insumo', 'danado', 'otro');

create table pedidos (
  id uuid primary key,
  empresa_id uuid not null references empresas (id),
  sucursal_id uuid not null references sucursales (id),
  creado_por uuid not null references usuarios (id),
  titulo text not null check (length(trim(titulo)) > 0),
  mensaje text not null default '',
  llega_aprox date, -- fecha estimada de llegada (null = sin fecha)
  estado estado_pedido not null default 'pendiente',
  editado_en timestamptz, -- última vez que el admin lo modificó (para avisarle al encargado)
  cambios text not null default '', -- qué cambió en esa edición, en texto ("Fecha: 20/10 → 22/10 · ...")
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  eliminado_en timestamptz
);
create index pedidos_sucursal on pedidos (sucursal_id, creado_en desc);

-- Copia del insumo al momento del aviso (como en stock_items).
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
  problemas problema_pedido[] not null default '{}', -- vacío = llegó todo bien
  -- qué llegó de cada insumo: [{insumo_id, nombre, unidad, esperado, recibido}]
  items jsonb not null default '[]',
  comentario text not null default '',
  creado_en timestamptz not null default now(),
  revisado_en timestamptz, -- cuándo lo vio/resolvió el admin
  revisado_por uuid references usuarios (id),
  constraint otro_con_comentario check (not ('otro' = any (problemas)) or length(trim(comentario)) > 0)
);
create index pedido_reportes_pedido on pedido_reportes (pedido_id, creado_en desc);
create index pedido_reportes_sin_revisar on pedido_reportes (empresa_id) where revisado_en is null;

-- ---------------------------------------------------------------------
-- actualizado_en lo pone siempre el servidor: es el cursor de sincronización.
-- ---------------------------------------------------------------------
create function tocar_actualizado_en() returns trigger
language plpgsql set search_path = public as $$
begin
  new.actualizado_en := now();
  return new;
end $$;

create trigger sucursales_actualizado before update on sucursales
  for each row execute function tocar_actualizado_en();
create trigger usuarios_actualizado before update on usuarios
  for each row execute function tocar_actualizado_en();
create trigger insumos_actualizado before update on insumos
  for each row execute function tocar_actualizado_en();
create trigger version_app_actualizado before update on version_app
  for each row execute function tocar_actualizado_en();
create trigger config_app_actualizado before update on config_app
  for each row execute function tocar_actualizado_en();
create trigger pedidos_actualizado before update on pedidos
  for each row execute function tocar_actualizado_en();

-- El último reporte define el estado del pedido. security definer: el
-- encargado no puede editar pedidos, pero su reporte sí cambia el estado.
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
create trigger stocks_actualizado before update on stocks
  for each row execute function tocar_actualizado_en();
create function fijar_subido_en() returns trigger
language plpgsql set search_path = public as $$
begin
  new.subido_en := case when tg_op = 'INSERT' then now() else old.subido_en end;
  return new;
end $$;
create trigger stocks_subido_en before insert or update on stocks
  for each row execute function fijar_subido_en();
create trigger personalizados_actualizado before update on stocks_personalizados
  for each row execute function tocar_actualizado_en();
create trigger transferencias_actualizado before update on transferencias
  for each row execute function tocar_actualizado_en();

-- ---------------------------------------------------------------------
-- Total de un item: la misma cuenta que calcularTotalItem() en la app
-- (frontend/src/app/core/models/producto.model.ts). Si cambia una, cambiar la otra.
-- ---------------------------------------------------------------------
create function total_item(
  cantidad numeric, suelto numeric, unidad text, equivalencia numeric,
  tipo tipo_suelto, equivalencia_kg numeric
) returns numeric
language sql immutable set search_path = public as $$
  select case
    when cantidad is null and suelto is null then null
    when tipo = 'gramos' then coalesce(cantidad, 0) + (coalesce(suelto, 0) / 1000) / coalesce(nullif(equivalencia_kg, 0), 1)
    when tipo = 'kg' then coalesce(cantidad, 0) + coalesce(suelto, 0) / coalesce(nullif(equivalencia_kg, 0), 1)
    when tipo = 'fraccion' or unidad = 'KG' then coalesce(cantidad, 0) + coalesce(suelto, 0)
    else coalesce(cantidad, 0) * equivalencia + coalesce(suelto, 0)
  end
$$;

-- Para reportes del admin (ej. comparar sucursales). security_invoker: respeta
-- las reglas de acceso de quien consulta.
create view v_stock_items with (security_invoker = true) as
select
  si.*,
  s.empresa_id,
  s.sucursal_id,
  s.fecha_hora,
  s.tipo as tipo_stock,
  s.origen,
  total_item(si.cantidad, si.suelto, si.unidad, si.equivalencia, si.tipo_suelto, si.equivalencia_kg) as total
from stock_items si
join stocks s on s.id = si.stock_id
where s.eliminado_en is null;

-- =====================================================================
-- Seguridad por fila (RLS): la base misma decide qué ve y qué puede tocar
-- cada usuario, aunque alguien consulte la API directo.
-- =====================================================================

-- Quién es el usuario de la request. ÚNICA parte que depende del proveedor:
--  * Supabase: cambiar el cuerpo por   select auth.uid()
--  * Backend propio: al abrir cada transacción el servidor hace
--      set local app.usuario_id = '<uuid del usuario logueado>';
create function usuario_actual_id() returns uuid
language sql stable set search_path = public as $$
  select auth.uid()
$$;

-- security definer: leen usuarios sin pasar por las reglas de usuarios
-- (si no, la regla de usuarios se llamaría a sí misma).
create function mi_empresa() returns uuid
language sql stable security definer set search_path = public as $$
  select empresa_id from usuarios where id = usuario_actual_id() and activo
$$;

create function mi_sucursal() returns uuid
language sql stable security definer set search_path = public as $$
  select sucursal_id from usuarios where id = usuario_actual_id() and activo
$$;

create function soy_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select rol = 'admin' from usuarios where id = usuario_actual_id() and activo), false)
$$;

create function puedo_ver_sucursal(sucursal uuid) returns boolean
language sql stable set search_path = public as $$
  select soy_admin() or sucursal = mi_sucursal()
$$;

-- Un stock se puede corregir hasta 24 hs después (misma regla que la app,
-- HORAS_LIMITE_EDICION); el admin siempre. Cuenta desde que llegó al servidor
-- si eso fue después del conteo (ver subido_en).
create function puedo_editar_stock(s stocks) returns boolean
language sql stable set search_path = public as $$
  select s.empresa_id = mi_empresa()
     and (soy_admin()
          or (s.usuario_id = usuario_actual_id()
              and greatest(s.fecha_hora, s.subido_en) > now() - interval '24 hours'))
$$;

alter table empresas enable row level security;
alter table sucursales enable row level security;
alter table usuarios enable row level security;
alter table insumos enable row level security;
alter table stocks enable row level security;
alter table stock_items enable row level security;
alter table stock_movimientos enable row level security;
alter table stocks_personalizados enable row level security;
alter table transferencias enable row level security;
alter table transferencia_items enable row level security;
alter table avisos enable row level security;
alter table avisos_leidos enable row level security;
alter table version_app enable row level security;

-- La versión la puede leer cualquiera (también sin iniciar sesión: el aviso
-- tiene que llegar a todos); la publica un admin.
create policy ver_version on version_app for select using (true);
create policy admin_publica_version on version_app for all
  using (soy_admin()) with check (soy_admin());

-- El modo emergencia lo lee cualquiera (también sin sesión); lo cambia un admin.
alter table config_app enable row level security;
create policy ver_config on config_app for select using (true);
create policy admin_cambia_config on config_app for all
  using (soy_admin()) with check (soy_admin());

create policy ver_mi_empresa on empresas for select using (id = mi_empresa());

create policy ver_sucursales on sucursales for select using (empresa_id = mi_empresa());
create policy admin_gestiona_sucursales on sucursales for all
  using (empresa_id = mi_empresa() and soy_admin())
  with check (empresa_id = mi_empresa() and soy_admin());

-- Todos ven a sus compañeros (para mandar avisos); solo el admin da de alta,
-- cambia roles o desactiva. password_hash nunca debe salir en la API.
create policy ver_usuarios on usuarios for select using (empresa_id = mi_empresa());
create policy admin_gestiona_usuarios on usuarios for all
  using (empresa_id = mi_empresa() and soy_admin())
  with check (empresa_id = mi_empresa() and soy_admin());

create policy ver_catalogo on insumos for select using (empresa_id = mi_empresa());
create policy admin_gestiona_catalogo on insumos for all
  using (empresa_id = mi_empresa() and soy_admin())
  with check (empresa_id = mi_empresa() and soy_admin());

create policy ver_stocks on stocks for select
  using (empresa_id = mi_empresa() and puedo_ver_sucursal(sucursal_id));
create policy crear_stock on stocks for insert
  with check (empresa_id = mi_empresa() and usuario_id = usuario_actual_id() and puedo_ver_sucursal(sucursal_id));
create policy editar_stock on stocks for update
  using (puedo_editar_stock(stocks))
  with check (empresa_id = mi_empresa() and puedo_ver_sucursal(sucursal_id));
-- Borrar = marcar eliminado_en (un update). El borrado físico, solo el admin.
create policy admin_borra_stock on stocks for delete using (empresa_id = mi_empresa() and soy_admin());

create policy ver_items on stock_items for select
  using (exists (select 1 from stocks s where s.id = stock_id));
create policy editar_items on stock_items for all
  using (exists (select 1 from stocks s where s.id = stock_id and puedo_editar_stock(s)))
  with check (exists (select 1 from stocks s where s.id = stock_id and puedo_editar_stock(s)));

create policy ver_movimientos on stock_movimientos for select
  using (exists (select 1 from stocks s where s.id = stock_id));
create policy editar_movimientos on stock_movimientos for all
  using (exists (select 1 from stocks s where s.id = stock_id and puedo_editar_stock(s)))
  with check (exists (select 1 from stocks s where s.id = stock_id and puedo_editar_stock(s)));

create policy ver_personalizados on stocks_personalizados for select
  using (empresa_id = mi_empresa() and (sucursal_id is null or puedo_ver_sucursal(sucursal_id)));
-- El encargado arma los de su sucursal; los generales (sucursal null), solo el admin.
create policy gestionar_personalizados on stocks_personalizados for all
  using (empresa_id = mi_empresa() and (soy_admin() or sucursal_id = mi_sucursal()))
  with check (empresa_id = mi_empresa() and (soy_admin() or sucursal_id = mi_sucursal()));

create policy ver_transferencias on transferencias for select
  using (empresa_id = mi_empresa()
         and (soy_admin() or mi_sucursal() in (sucursal_origen_id, sucursal_destino_id)));
create policy enviar_transferencia on transferencias for insert
  with check (empresa_id = mi_empresa() and enviada_por = usuario_actual_id()
              and estado = 'enviada' and puedo_ver_sucursal(sucursal_origen_id));
-- Recibe el destino; cancela el origen. El admin puede ambas.
create policy actualizar_transferencia on transferencias for update
  using (empresa_id = mi_empresa()
         and (soy_admin() or mi_sucursal() in (sucursal_origen_id, sucursal_destino_id)))
  with check (soy_admin()
              or (estado = 'recibida' and sucursal_destino_id = mi_sucursal() and recibida_por = usuario_actual_id())
              or (estado = 'cancelada' and sucursal_origen_id = mi_sucursal()));

create policy ver_items_transferencia on transferencia_items for select
  using (exists (select 1 from transferencias t where t.id = transferencia_id));
create policy cargar_items_transferencia on transferencia_items for insert
  with check (exists (select 1 from transferencias t
                      where t.id = transferencia_id and t.estado = 'enviada'
                        and t.enviada_por = usuario_actual_id()));

create policy ver_avisos on avisos for select
  using (empresa_id = mi_empresa()
         and (autor_id = usuario_actual_id()
              or para_usuario_id = usuario_actual_id()
              or para_sucursal_id = mi_sucursal()
              or para_rol = (select rol from usuarios where id = usuario_actual_id())
              or num_nonnulls(para_usuario_id, para_sucursal_id, para_rol) = 0
              or soy_admin()));
create policy mandar_aviso on avisos for insert
  with check (empresa_id = mi_empresa() and autor_id = usuario_actual_id());

create policy mis_lecturas on avisos_leidos for all
  using (usuario_id = usuario_actual_id())
  with check (usuario_id = usuario_actual_id());

-- Avisos de pedido: el encargado ve los de su sucursal; el admin, todos y es el único que los crea.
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
-- Reporta quien está en la sucursal del pedido (o el admin), a su nombre, sobre un pedido vigente.
create policy reportar_pedido on pedido_reportes for insert
  with check (empresa_id = mi_empresa()
              and reportado_por = usuario_actual_id()
              and revisado_en is null
              and puedo_ver_sucursal(sucursal_id)
              and exists (select 1 from pedidos p
                          where p.id = pedido_id and p.sucursal_id = pedido_reportes.sucursal_id
                            and p.eliminado_en is null and p.estado <> 'cancelado'));
-- Marcarlo como revisado: solo el admin.
create policy admin_revisa_reporte on pedido_reportes for update
  using (empresa_id = mi_empresa() and soy_admin())
  with check (empresa_id = mi_empresa() and soy_admin());

-- =====================================================================
-- Específico de Supabase (generado por db/generar_supabase.js)
-- =====================================================================

-- Cada fila de usuarios es una cuenta del login de Supabase (mismo id).
-- La contraseña la guarda Supabase Auth: password_hash no se usa.
alter table usuarios drop column password_hash;
alter table usuarios
  add constraint usuarios_cuenta_auth foreign key (id) references auth.users (id) on delete cascade;

-- Sin login no se ve ni se toca nada (las reglas ya lo impiden; esto es una
-- segunda barrera). Con login, las reglas RLS de arriba deciden.
revoke all on all tables in schema public from anon;
revoke execute on all functions in schema public from anon, public;
grant usage on schema public to authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant execute on all functions in schema public to authenticated;
-- Función de trigger: no tiene que poder llamarse desde la API (lo marca el Security Advisor).
revoke execute on function estado_por_reporte() from authenticated;
-- Excepción: la última versión de la app se puede leer sin sesión, para que
-- el aviso de "hay una versión nueva" llegue también al que no inició sesión.
grant select on version_app to anon;
grant select on config_app to anon;
insert into config_app default values;

-- Carpeta pública donde se sube el APK: el link de descarga queda fijo
-- (.../storage/v1/object/public/apk/ControlDeStock.apk). Solo un admin sube o reemplaza.
insert into storage.buckets (id, name, public) values ('apk', 'apk', true) on conflict (id) do nothing;
create policy admin_lee_apk on storage.objects for select to authenticated
  using (bucket_id = 'apk' and public.soy_admin());
create policy admin_sube_apk on storage.objects for insert to authenticated
  with check (bucket_id = 'apk' and public.soy_admin());
create policy admin_reemplaza_apk on storage.objects for update to authenticated
  using (bucket_id = 'apk' and public.soy_admin());
create policy admin_borra_apk on storage.objects for delete to authenticated
  using (bucket_id = 'apk' and public.soy_admin());

-- Avisos y transferencias llegan al instante a los otros teléfonos / la web.
alter publication supabase_realtime add table avisos, transferencias, pedidos, pedido_reportes;

-- ---------------------------------------------------------------------
-- Datos iniciales: la empresa y sus sucursales.
-- ---------------------------------------------------------------------
insert into empresas (nombre) values ('Empresa Demo');
insert into sucursales (empresa_id, nombre)
select e.id, s.nombre
from empresas e
cross join (values ('Centro'), ('Norte'), ('Sur'), ('Oeste')) as s (nombre);
