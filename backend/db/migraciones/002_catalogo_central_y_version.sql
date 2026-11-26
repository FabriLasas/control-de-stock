-- 002, Catálogo central (orden de los insumos) y aviso de versión nueva.
-- Correr una sola vez en el SQL Editor de Supabase.

-- 1) Orden de los insumos en el catálogo central (el orden en que se cuenta).
alter table insumos add column orden integer not null default 0;

-- 2) Última versión publicada de la app (una sola fila).
create table version_app (
  id smallint primary key default 1 check (id = 1),
  ultima_version text not null check (ultima_version ~ '^\d+\.\d+\.\d+$'),
  url_descarga text not null default '',
  notas text not null default '',
  obligatoria boolean not null default false,
  actualizado_en timestamptz not null default now()
);
create trigger version_app_actualizado before update on version_app
  for each row execute function tocar_actualizado_en();

alter table version_app enable row level security;
create policy ver_version on version_app for select using (true);
create policy admin_publica_version on version_app for all
  using (soy_admin()) with check (soy_admin());

revoke all on version_app from anon;
grant select on version_app to anon;
grant select, insert, update, delete on version_app to authenticated;

insert into version_app (ultima_version, url_descarga, notas) values (
  '1.1.0',
  'https://TU-PROYECTO.supabase.co/storage/v1/object/public/apk/ControlDeStock.apk',
  'Catálogo central y aviso de versiones nuevas.'
);

-- 3) Carpeta pública para el APK (link de descarga fijo). Solo un admin sube o reemplaza.
insert into storage.buckets (id, name, public) values ('apk', 'apk', true) on conflict (id) do nothing;
create policy admin_lee_apk on storage.objects for select to authenticated
  using (bucket_id = 'apk' and public.soy_admin());
create policy admin_sube_apk on storage.objects for insert to authenticated
  with check (bucket_id = 'apk' and public.soy_admin());
create policy admin_reemplaza_apk on storage.objects for update to authenticated
  using (bucket_id = 'apk' and public.soy_admin());
create policy admin_borra_apk on storage.objects for delete to authenticated
  using (bucket_id = 'apk' and public.soy_admin());
