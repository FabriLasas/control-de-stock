// Arma db/supabase.sql a partir de db/schema.sql con los cambios que necesita
// Supabase, así el esquema sigue teniendo una sola fuente de verdad.
// Uso: npm run db:supabase  (desde backend/). Después se pega supabase.sql en
// el SQL Editor del proyecto (una sola vez, con la base vacía).
const fs = require('fs');
const path = require('path');

const ORIGEN = path.join(__dirname, 'schema.sql');
const DESTINO = path.join(__dirname, 'supabase.sql');

function reemplazar(sql, buscado, nuevo, descripcion) {
  if (!sql.includes(buscado)) throw new Error(`No encontré en schema.sql: ${descripcion}`);
  return sql.replace(buscado, nuevo);
}

let sql = fs.readFileSync(ORIGEN, 'utf8');

// 1. El usuario de cada request es el del login de Supabase.
sql = reemplazar(
  sql,
  "  select nullif(current_setting('app.usuario_id', true), '')::uuid",
  '  select auth.uid()',
  'cuerpo de usuario_actual_id()'
);

// 2. Supabase avisa (Security Advisor) si una función no fija su search_path.
// Reemplazo con función: en un string de reemplazo, "$$" se convertiría en un solo "$".
sql = sql.replace(
  /language (sql stable|sql immutable|plpgsql) as \$\$/g,
  (_, lenguaje) => `language ${lenguaje} set search_path = public as $$`
);

// 3. El rol app_usuario es para un backend propio; en Supabase la app entra como "authenticated".
const inicioRol = sql.indexOf('-- ---------------------------------------------------------------------\n-- Rol con el que se conecta la app.');
if (inicioRol < 0) throw new Error('No encontré el bloque del rol app_usuario en schema.sql');
sql = sql.slice(0, inicioRol);

sql += `-- =====================================================================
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
`;

fs.writeFileSync(DESTINO, sql);
console.log(`Listo: ${path.relative(process.cwd(), DESTINO)}`);
