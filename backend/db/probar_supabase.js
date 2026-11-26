// Prueba que db/supabase.sql corre y que las reglas funcionan con el login de
// Supabase, simulando en PGlite lo que Supabase trae de fábrica (auth.users,
// auth.uid(), los roles anon/authenticated y la publicación de realtime).
// Uso: npm run test:supabase  (desde backend/)
const fs = require('fs');
const path = require('path');
const { PGlite } = require('@electric-sql/pglite');

let ok = 0;
let fallas = 0;
function check(descripcion, condicion, detalle = '') {
  if (condicion) {
    ok++;
    console.log(`  ✔ ${descripcion}`);
  } else {
    fallas++;
    console.log(`  ✘ ${descripcion} ${detalle}`);
  }
}

(async () => {
  const db = new PGlite();
  await db.exec(`
    create role anon nologin;
    create role authenticated nologin;
    create schema auth;
    create table auth.users (id uuid primary key, email text);
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
    $$;
    grant usage on schema auth to anon, authenticated;
    grant execute on function auth.uid() to anon, authenticated;
    create publication supabase_realtime;
    create schema storage;
    create table storage.buckets (id text primary key, name text, public boolean);
    create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text);
    alter table storage.objects enable row level security;
    grant usage on schema storage to anon, authenticated;
    grant select, insert, update, delete on storage.objects to anon, authenticated;
  `);
  await db.exec(fs.readFileSync(path.join(__dirname, 'supabase.sql'), 'utf8'));
  console.log('supabase.sql cargado sin errores.\n');

  const ADMIN = 'a0000000-0000-0000-0000-0000000000a1';
  const ENC_BEL = 'a0000000-0000-0000-0000-0000000000b1';
  const SIN_FILA = 'a0000000-0000-0000-0000-0000000000f1';
  const STOCK_CAL = '50000000-0000-0000-0000-00000000000c';

  const sucursales = (await db.query(`select nombre from sucursales order by nombre`)).rows.map((r) => r.nombre);
  check('Crea la empresa con sus 4 sucursales', sucursales.join(',') === 'Centro,Norte,Oeste,Sur', sucursales.join(','));

  let error = '';
  try {
    await db.exec(`insert into usuarios (id, empresa_id, nombre, email, rol)
                   select '${SIN_FILA}', id, 'X', 'x@x', 'admin' from empresas`);
  } catch (e) {
    error = e.message;
  }
  check('No se puede crear un usuario sin cuenta de login', error.includes('usuarios_cuenta_auth'), error);

  await db.exec(`
    insert into auth.users (id, email) values ('${ADMIN}', 'admin@x'), ('${ENC_BEL}', 'bel@x'), ('${SIN_FILA}', 'nuevo@x');
    insert into usuarios (id, empresa_id, nombre, email, rol, sucursal_id)
    select '${ADMIN}', e.id, 'Admin', 'admin@x', 'admin', null from empresas e;
    insert into usuarios (id, empresa_id, nombre, email, rol, sucursal_id)
    select '${ENC_BEL}', e.id, 'Bel', 'bel@x', 'encargado', s.id from empresas e join sucursales s on s.nombre = 'Centro';
    insert into stocks (id, empresa_id, sucursal_id, usuario_id, tipo, fecha_hora)
    select '${STOCK_CAL}', e.id, s.id, '${ADMIN}', 'General', now() from empresas e join sucursales s on s.nombre = 'Norte';
  `);

  const como = async (rol, usuario, fn) => {
    await db.exec(`set role ${rol}; select set_config('request.jwt.claim.sub', '${usuario}', false);`);
    try {
      return await fn();
    } finally {
      await db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false);`);
    }
  };
  const contar = async (tabla) => Number((await db.query(`select count(*) as n from ${tabla}`)).rows[0].n);
  const falla = async (sql) => {
    try {
      await db.exec(sql);
      return false;
    } catch {
      return true;
    }
  };

  check('Sin login (anon) no puede leer sucursales', await como('anon', '', () => falla('select * from sucursales')));
  check('Logueado sin fila en usuarios no ve nada', (await como('authenticated', SIN_FILA, () => contar('sucursales'))) === 0);
  check('El admin ve las 4 sucursales', (await como('authenticated', ADMIN, () => contar('sucursales'))) === 4);
  check('El admin ve el stock de Norte', (await como('authenticated', ADMIN, () => contar('stocks'))) === 1);
  check('El encargado de Centro no ve el stock de Norte', (await como('authenticated', ENC_BEL, () => contar('stocks'))) === 0);

  const columnas = (await db.query(`select column_name from information_schema.columns where table_name = 'usuarios'`)).rows.map((r) => r.column_name);
  check('usuarios ya no tiene password_hash', !columnas.includes('password_hash'));

  const realtime = (await db.query(`select tablename from pg_publication_tables where pubname = 'supabase_realtime' order by 1`)).rows.map((r) => r.tablename);
  check('Realtime publica avisos, transferencias, pedidos y reportes', realtime.join(',') === 'avisos,pedido_reportes,pedidos,transferencias', realtime.join(','));

  // ---- Versión de la app ----
  await db.exec(`insert into version_app (ultima_version, url_descarga) values ('1.1.0', 'https://x/apk')`);
  const versionAnon = await como('anon', '', () => db.query('select ultima_version from version_app'));
  check('Sin login se puede leer la última versión', versionAnon.rows[0]?.ultima_version === '1.1.0');
  check('Sin login NO se puede publicar una versión', await como('anon', '', () => falla(`update version_app set ultima_version = '9.9.9'`)));
  const r1 = await como('authenticated', ENC_BEL, () => db.query(`update version_app set ultima_version = '9.9.9'`));
  check('Un encargado NO puede publicar una versión', r1.affectedRows === 0);
  const r2 = await como('authenticated', ADMIN, () => db.query(`update version_app set ultima_version = '1.2.0', notas = 'x'`));
  check('El admin publica una versión nueva', r2.affectedRows === 1);
  check('Una versión con formato inválido se rechaza', await falla(`update version_app set ultima_version = 'uno'`));
  check('Solo puede haber una fila de versión', await falla(`insert into version_app (id, ultima_version) values (2, '1.0.0')`));

  // ---- Modo emergencia ----
  const emergenciaAnon = await como('anon', '', () => db.query('select modo_emergencia from config_app'));
  check('Sin login se puede leer el modo emergencia (arranca apagado)', emergenciaAnon.rows[0]?.modo_emergencia === false);
  check('Sin login NO se puede activar', await como('anon', '', () => falla(`update config_app set modo_emergencia = true`)));
  const e1 = await como('authenticated', ENC_BEL, () => db.query(`update config_app set modo_emergencia = true`));
  check('Un encargado NO puede activarlo', e1.affectedRows === 0);
  const e2 = await como('authenticated', ADMIN, () =>
    db.query(`update config_app set modo_emergencia = true, mensaje_emergencia = 'Prueba', actualizado_por = '${ADMIN}'`));
  check('El admin lo activa', e2.affectedRows === 1);
  await como('authenticated', ADMIN, () => db.query(`update config_app set modo_emergencia = false`));

  // ---- Carpeta del APK ----
  check('Existe la carpeta pública "apk"', (await db.query(`select public from storage.buckets where id = 'apk'`)).rows[0]?.public === true);
  check('El admin puede subir el APK', !(await como('authenticated', ADMIN, () => falla(`insert into storage.objects (bucket_id, name) values ('apk', 'ControlDeStock.apk')`))));
  check('Un encargado NO puede subir un APK', await como('authenticated', ENC_BEL, () => falla(`insert into storage.objects (bucket_id, name) values ('apk', 'otro.apk')`)));
  check('Sin login NO se puede subir un APK', await como('anon', '', () => falla(`insert into storage.objects (bucket_id, name) values ('apk', 'otro.apk')`)));

  // ---- Catálogo central ----
  const EMP = (await db.query('select id from empresas')).rows[0].id;
  await como('authenticated', ADMIN, () => db.exec(`insert into insumos (empresa_id, id, nombre, orden) values ('${EMP}', 'pan', 'Pan', 1)`));
  check('El admin publica un insumo en el catálogo central', (await db.query(`select orden from insumos where id = 'pan'`)).rows[0]?.orden === 1);
  check('El encargado lee el catálogo central', (await como('authenticated', ENC_BEL, () => contar('insumos'))) === 1);
  check('El encargado NO puede tocar el catálogo central', await como('authenticated', ENC_BEL, () => falla(`insert into insumos (empresa_id, id, nombre) values ('${EMP}', 'x', 'X')`)));

  console.log(`\n${ok} ok, ${fallas} con fallas`);
  process.exit(fallas ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
