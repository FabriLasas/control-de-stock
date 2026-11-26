// Prueba las reglas de acceso de schema.sql contra un Postgres real embebido (PGlite).
// Uso: npm run test:db  (desde backend/)
const fs = require('fs');
const { PGlite } = require('@electric-sql/pglite');

const ESQUEMA = require('path').join(__dirname, 'schema.sql');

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
  await db.exec(fs.readFileSync(ESQUEMA, 'utf8'));
  console.log('Esquema cargado sin errores.\n');

  // ---- Datos de prueba (como dueño de la base) ----
  const E1 = 'e1000000-0000-0000-0000-000000000001';
  const E2 = 'e2000000-0000-0000-0000-000000000002';
  const BEL = 'b0000000-0000-0000-0000-00000000000b';
  const CAL = 'c0000000-0000-0000-0000-00000000000c';
  const OTRA = 'd0000000-0000-0000-0000-00000000000d';
  const ADMIN = 'a0000000-0000-0000-0000-0000000000a1';
  const ENC_BEL = 'a0000000-0000-0000-0000-0000000000b1';
  const ENC_CAL = 'a0000000-0000-0000-0000-0000000000c1';
  const AJENO = 'a0000000-0000-0000-0000-0000000000e2';

  await db.exec(`
    insert into empresas (id, nombre) values ('${E1}', 'Empresa Demo'), ('${E2}', 'Otra empresa');
    insert into sucursales (id, empresa_id, nombre) values
      ('${BEL}', '${E1}', 'Centro'), ('${CAL}', '${E1}', 'Norte'), ('${OTRA}', '${E2}', 'Otra');
    insert into usuarios (id, empresa_id, nombre, email, rol, sucursal_id) values
      ('${ADMIN}', '${E1}', 'Admin', 'admin@demo', 'admin', null),
      ('${ENC_BEL}', '${E1}', 'Encargado Centro', 'centro@demo', 'encargado', '${BEL}'),
      ('${ENC_CAL}', '${E1}', 'Encargado Norte', 'norte@demo', 'encargado', '${CAL}'),
      ('${AJENO}', '${E2}', 'Ajeno', 'x@otra', 'admin', null);
    insert into insumos (empresa_id, id, nombre, unidad, equivalencia, tipo_suelto, equivalencia_kg) values
      ('${E1}', 'panceta', 'Panceta', 'PIEZA', 1, 'kg', 1.5),
      ('${E1}', 'medallon-carne', 'Medallon Carne', 'CAJA', 180, null, null);
  `);

  const como = async (usuario, fn) => {
    await db.exec(`set role app_usuario; select set_config('app.usuario_id', '${usuario}', false);`);
    try {
      return await fn();
    } finally {
      await db.exec(`reset role; select set_config('app.usuario_id', '', false);`);
    }
  };
  const falla = async (sql) => {
    try {
      await db.exec(sql);
      return false;
    } catch {
      return true;
    }
  };
  const filas = async (sql) => (await db.query(sql)).rows;

  console.log('Restricciones básicas');
  check('un encargado sin sucursal se rechaza',
    await falla(`insert into usuarios (empresa_id, nombre, email, rol) values ('${E1}', 'X', 'x@x', 'encargado')`));

  console.log('\nStocks por sucursal');
  const STOCK_BEL = '51000000-0000-0000-0000-000000000001';
  const STOCK_VIEJO = '51000000-0000-0000-0000-000000000002';
  await como(ENC_BEL, async () => {
    await db.exec(`insert into stocks (id, empresa_id, sucursal_id, usuario_id, tipo, fecha_hora)
                   values ('${STOCK_BEL}', '${E1}', '${BEL}', '${ENC_BEL}', 'General', now())`);
    await db.exec(`insert into stock_items (stock_id, insumo_id, nombre, unidad, equivalencia, tipo_suelto, equivalencia_kg, cantidad, suelto)
                   values ('${STOCK_BEL}', 'panceta', 'Panceta', 'PIEZA', 1, 'kg', 1.5, 2, 0.5),
                          ('${STOCK_BEL}', 'medallon-carne', 'Medallon Carne', 'CAJA', 180, null, null, 2, 5)`);
  });
  check('el encargado carga un stock de su sucursal', (await filas(`select 1 from stocks where id = '${STOCK_BEL}'`)).length === 1);

  check('el encargado NO puede cargar un stock de otra sucursal', await como(ENC_BEL, () =>
    falla(`insert into stocks (id, empresa_id, sucursal_id, usuario_id, tipo, fecha_hora)
           values (gen_random_uuid(), '${E1}', '${CAL}', '${ENC_BEL}', 'General', now())`)));

  check('el encargado NO puede cargar un stock a nombre de otro usuario', await como(ENC_BEL, () =>
    falla(`insert into stocks (id, empresa_id, sucursal_id, usuario_id, tipo, fecha_hora)
           values (gen_random_uuid(), '${E1}', '${BEL}', '${ENC_CAL}', 'General', now())`)));

  check('el encargado de Norte NO ve el stock de Centro', (await como(ENC_CAL, () => filas('select id from stocks'))).length === 0);
  check('ni sus items', (await como(ENC_CAL, () => filas('select * from stock_items'))).length === 0);
  check('el admin ve el stock de Centro', (await como(ADMIN, () => filas('select id from stocks'))).length === 1);
  check('otra empresa no ve nada', (await como(AJENO, () => filas('select id from stocks'))).length === 0);

  console.log('\nVentana de edición (24 hs)');
  // Contado y subido hace 25 hs: subido_en lo fija un trigger, así que para
  // simular que llegó al servidor hace rato hay que apagarlo un momento.
  await db.exec(`alter table stocks disable trigger stocks_subido_en;
                 insert into stocks (id, empresa_id, sucursal_id, usuario_id, tipo, fecha_hora, subido_en)
                 values ('${STOCK_VIEJO}', '${E1}', '${BEL}', '${ENC_BEL}', 'General', now() - interval '25 hours', now() - interval '25 hours');
                 alter table stocks enable trigger stocks_subido_en;`);
  const r1 = await como(ENC_BEL, () => db.query(`update stocks set tipo = 'Corregido' where id = '${STOCK_BEL}'`));
  check('el encargado corrige su stock de hace un rato', r1.affectedRows === 1);
  const r2 = await como(ENC_BEL, () => db.query(`update stocks set tipo = 'Corregido' where id = '${STOCK_VIEJO}'`));
  check('el encargado NO corrige un stock de hace 25 hs', r2.affectedRows === 0);
  const r3 = await como(ENC_BEL, () => db.query(`update stock_items set cantidad = 99 where stock_id = '${STOCK_VIEJO}'`));
  check('ni sus items', r3.affectedRows === 0);
  const r4 = await como(ADMIN, () => db.query(`update stocks set tipo = 'Corregido por admin' where id = '${STOCK_VIEJO}'`));
  check('el admin sí puede corregirlo', r4.affectedRows === 1);
  const r5 = await como(ENC_CAL, () => db.query(`update stocks set tipo = 'X' where id = '${STOCK_BEL}'`));
  check('el encargado de otra sucursal no puede corregirlo', r5.affectedRows === 0);

  const STOCK_OFFLINE = '51000000-0000-0000-0000-000000000003';
  await como(ENC_BEL, () =>
    db.exec(`insert into stocks (id, empresa_id, sucursal_id, usuario_id, tipo, fecha_hora, subido_en)
             values ('${STOCK_OFFLINE}', '${E1}', '${BEL}', '${ENC_BEL}', 'General', now() - interval '3 days', now() - interval '3 days');
             insert into stock_items (stock_id, insumo_id, nombre, cantidad)
             values ('${STOCK_OFFLINE}', 'panceta', 'Panceta', 1);`));
  check('un stock contado sin señal hace 3 días sube completo (con sus items)',
    (await filas(`select 1 from stock_items where stock_id = '${STOCK_OFFLINE}'`)).length === 1);
  const subido = (await filas(`select subido_en > now() - interval '1 minute' as reciente from stocks where id = '${STOCK_OFFLINE}'`))[0];
  check('subido_en lo pone el servidor aunque el teléfono mande otro', subido.reciente === true);
  await db.exec(`update stocks set subido_en = now() - interval '9 days' where id = '${STOCK_OFFLINE}'`);
  const subido2 = (await filas(`select subido_en > now() - interval '1 minute' as reciente from stocks where id = '${STOCK_OFFLINE}'`))[0];
  check('y no se puede cambiar después', subido2.reciente === true);

  const antes = (await filas(`select actualizado_en from stocks where id = '${STOCK_BEL}'`))[0].actualizado_en;
  await new Promise((r) => setTimeout(r, 20));
  await db.exec(`update stocks set tipo = 'Tocar' where id = '${STOCK_BEL}'`);
  const despues = (await filas(`select actualizado_en from stocks where id = '${STOCK_BEL}'`))[0].actualizado_en;
  check('actualizado_en se renueva solo al editar (cursor de sincronización)', despues > antes);

  console.log('\nCatálogo central');
  check('el encargado NO puede tocar el catálogo', await como(ENC_BEL, () =>
    falla(`insert into insumos (empresa_id, id, nombre) values ('${E1}', 'nuevo', 'Nuevo')`)));
  const r6 = await como(ENC_BEL, () => db.query(`update insumos set equivalencia = 1 where id = 'medallon-carne'`));
  check('ni editar un insumo existente', r6.affectedRows === 0);
  check('el encargado sí lee el catálogo', (await como(ENC_BEL, () => filas('select id from insumos'))).length === 2);
  await como(ADMIN, () => db.exec(`insert into insumos (empresa_id, id, nombre) values ('${E1}', 'nuevo', 'Nuevo')`));
  check('el admin agrega un insumo', (await filas(`select 1 from insumos where id = 'nuevo'`)).length === 1);

  console.log('\nTotales (misma cuenta que la app)');
  const totales = await como(ADMIN, () => filas(`select insumo_id, round(total, 2) as total from v_stock_items where stock_id = '${STOCK_BEL}' order by insumo_id`));
  const t = Object.fromEntries(totales.map((f) => [f.insumo_id, Number(f.total)]));
  check('Panceta: 2 piezas + 0,5 kg con 1,5 kg/pieza = 2,33 piezas', t['panceta'] === 2.33, JSON.stringify(t));
  check('Medallón: 2 cajas × 180 + 5 sueltos = 365', t['medallon-carne'] === 365, JSON.stringify(t));
  const casos = await filas(`select
      total_item(1, 500, 'BOLSA', 1, 'gramos', 2.5) as papas,
      total_item(2, 0.5, 'KG', 1, null, null) as kg,
      total_item(null, null, 'CAJA', 10, null, null) as vacio,
      total_item(2, 0.5, 'ROLLO', 1, 'fraccion', null) as aluminio`);
  check('Papas: 1 bolsa + 500 g con 2,5 kg/bolsa = 1,2 bolsas', Number(casos[0].papas) === 1.2, JSON.stringify(casos[0]));
  check('Unidad KG sin tipo de suelto: 2 + 0,5 = 2,5', Number(casos[0].kg) === 2.5);
  check('Sin nada cargado = sin total', casos[0].vacio === null);
  check('Aluminio en fracción: 2 rollos + 0,50 = 2,5', Number(casos[0].aluminio) === 2.5, JSON.stringify(casos[0]));
  check('la vista de reportes también respeta la sucursal',
    (await como(ENC_CAL, () => filas('select * from v_stock_items'))).length === 0);

  console.log('\nTransferencias');
  const TR = '7a000000-0000-0000-0000-000000000001';
  await como(ENC_BEL, async () => {
    await db.exec(`insert into transferencias (id, empresa_id, sucursal_origen_id, sucursal_destino_id, enviada_por, enviada_en)
                   values ('${TR}', '${E1}', '${BEL}', '${CAL}', '${ENC_BEL}', now())`);
    await db.exec(`insert into transferencia_items (transferencia_id, insumo_id, cantidad) values ('${TR}', 'panceta', 1)`);
  });
  check('Centro envía una transferencia a Norte', (await filas(`select estado from transferencias where id = '${TR}'`))[0]?.estado === 'enviada');
  check('Norte la ve', (await como(ENC_CAL, () => filas('select id from transferencias'))).length === 1);
  check('una transferencia sin cantidades se rechaza', await como(ENC_BEL, () =>
    falla(`insert into transferencia_items (transferencia_id, insumo_id) values ('${TR}', 'medallon-carne')`)));
  check('Centro NO puede marcarla como recibida', await como(ENC_BEL, () =>
    falla(`update transferencias set estado = 'recibida', recibida_por = '${ENC_BEL}', recibida_en = now() where id = '${TR}'`)));
  const r7 = await como(ENC_CAL, () =>
    db.query(`update transferencias set estado = 'recibida', recibida_por = '${ENC_CAL}', recibida_en = now() where id = '${TR}'`));
  check('Norte la recibe', r7.affectedRows === 1);
  check('no se puede transferir a la misma sucursal', await como(ENC_BEL, () =>
    falla(`insert into transferencias (id, empresa_id, sucursal_origen_id, sucursal_destino_id, enviada_por, enviada_en)
           values (gen_random_uuid(), '${E1}', '${BEL}', '${BEL}', '${ENC_BEL}', now())`)));

  console.log('\nAvisos');
  await como(ENC_BEL, () => db.exec(`
    insert into avisos (id, empresa_id, autor_id, tipo, para_rol, mensaje, insumo_id)
      values (gen_random_uuid(), '${E1}', '${ENC_BEL}', 'faltante', 'admin', 'Nos quedamos sin panceta', 'panceta');
    insert into avisos (id, empresa_id, autor_id, mensaje)
      values (gen_random_uuid(), '${E1}', '${ENC_BEL}', 'Mañana cerramos temprano');`));
  const avisosAdmin = await como(ADMIN, () => filas('select mensaje from avisos'));
  const avisosCal = await como(ENC_CAL, () => filas('select mensaje from avisos'));
  check('el admin recibe el aviso de faltante dirigido a admins', avisosAdmin.some((a) => a.mensaje.includes('panceta')));
  check('el encargado de Norte NO ve un aviso dirigido a admins', !avisosCal.some((a) => a.mensaje.includes('panceta')));
  check('pero sí el aviso para toda la empresa', avisosCal.some((a) => a.mensaje.includes('cerramos')));
  check('nadie puede mandar un aviso firmado por otro', await como(ENC_CAL, () =>
    falla(`insert into avisos (id, empresa_id, autor_id, mensaje) values (gen_random_uuid(), '${E1}', '${ENC_BEL}', 'trucho')`)));
  check('otra empresa no ve los avisos', (await como(AJENO, () => filas('select * from avisos'))).length === 0);

  console.log('\nUsuarios');
  check('un encargado NO puede darse rol de admin', await como(ENC_BEL, async () => {
    const r = await db.query(`update usuarios set rol = 'admin' where id = '${ENC_BEL}'`);
    return r.affectedRows === 0;
  }));
  check('ve a sus compañeros para mandarles avisos', (await como(ENC_BEL, () => filas('select id from usuarios'))).length === 3);
  const ru = await como(ADMIN, () => db.query(`update usuarios set usuario = 'centro', nombre = 'Encargado Centro' where id = '${ENC_BEL}'`));
  check('el admin le pone nombre de usuario a un encargado', ru.affectedRows === 1);
  check('no puede haber dos usuarios iguales', await como(ADMIN, () => falla(`update usuarios set usuario = 'centro' where id = '${ENC_CAL}'`)));
  check('el usuario va en minúsculas y sin espacios', await como(ADMIN, () => falla(`update usuarios set usuario = 'Norte Centro' where id = '${ENC_CAL}'`)));
  const ru2 = await como(ENC_BEL, () => db.query(`update usuarios set usuario = 'jefe' where id = '${ENC_BEL}'`));
  check('un encargado NO puede cambiarse el usuario', ru2.affectedRows === 0);
  const rc = await como(ENC_BEL, () => db.query(`update insumos set visible = false where id = 'panceta'`));
  check('un encargado NO puede ocultar un insumo', rc.affectedRows === 0);
  const rc2 = await como(ADMIN, () => db.query(`update insumos set visible = false, eliminado_en = now() where id = 'panceta'`));
  check('el admin oculta / quita un insumo del catálogo', rc2.affectedRows === 1);

  console.log('\nAvisos de pedido');
  const PED = '70000000-0000-0000-0000-000000000001';
  const PED_CANCELADO = '70000000-0000-0000-0000-000000000002';
  const reporte = (id, usuario, sucursal, pedido, problemas, comentario = '') =>
    `insert into pedido_reportes (id, pedido_id, empresa_id, sucursal_id, reportado_por, problemas, items, comentario)
     values ('${id}', '${pedido}', '${E1}', '${sucursal}', '${usuario}', '${problemas}', '[{"insumo_id":"panceta","esperado":4,"recibido":3}]', '${comentario}')`;
  check('un encargado NO puede crear un aviso de pedido', await como(ENC_BEL, () =>
    falla(`insert into pedidos (id, empresa_id, sucursal_id, creado_por, titulo) values (gen_random_uuid(), '${E1}', '${BEL}', '${ENC_BEL}', 'X')`)));
  await como(ADMIN, () => db.exec(`
    insert into pedidos (id, empresa_id, sucursal_id, creado_por, titulo, mensaje, llega_aprox)
      values ('${PED}', '${E1}', '${BEL}', '${ADMIN}', 'Pedido semanal', 'Llega el jueves', current_date + 3),
             ('${PED_CANCELADO}', '${E1}', '${BEL}', '${ADMIN}', 'Cancelado', '', null);
    insert into pedido_items (pedido_id, insumo_id, nombre, unidad, cantidad) values ('${PED}', 'panceta', 'Panceta', 'PIEZA', 4);
    update pedidos set estado = 'cancelado' where id = '${PED_CANCELADO}';`));
  check('el admin crea un aviso de pedido para Centro', (await filas(`select 1 from pedidos where id = '${PED}'`)).length === 1);
  check('el encargado de Centro lo ve con sus insumos', (await como(ENC_BEL, () => filas('select * from pedido_items'))).length === 1);
  check('el encargado de Norte NO lo ve', (await como(ENC_CAL, () => filas('select * from pedidos'))).length === 0);
  check('el encargado de Norte NO puede reportar un pedido de Centro', await como(ENC_CAL, () =>
    falla(reporte('71000000-0000-0000-0000-000000000009', ENC_CAL, BEL, PED, '{incompleto}'))));
  check('nadie reporta a nombre de otro', await como(ENC_BEL, () =>
    falla(reporte('71000000-0000-0000-0000-000000000008', ENC_CAL, BEL, PED, '{incompleto}'))));
  check('"Otro" sin comentario se rechaza', await como(ENC_BEL, () =>
    falla(reporte('71000000-0000-0000-0000-000000000007', ENC_BEL, BEL, PED, '{otro}'))));
  check('no se reporta un pedido cancelado', await como(ENC_BEL, () =>
    falla(reporte('71000000-0000-0000-0000-000000000006', ENC_BEL, BEL, PED_CANCELADO, '{no_llego}'))));
  await como(ENC_BEL, () => db.exec(reporte('71000000-0000-0000-0000-000000000001', ENC_BEL, BEL, PED, '{incompleto,danado}', 'Faltó una pieza')));
  check('el encargado reporta "incompleto + dañado"', (await filas(`select estado from pedidos where id = '${PED}'`))[0].estado === 'con_problemas');
  check('el admin ve el reporte', (await como(ADMIN, () => filas('select problemas from pedido_reportes'))).length === 1);
  check('el encargado de Norte NO ve el reporte', (await como(ENC_CAL, () => filas('select * from pedido_reportes'))).length === 0);
  const rv = await como(ENC_BEL, () => db.query(`update pedido_reportes set revisado_en = now()`));
  check('el encargado NO puede marcarlo como revisado', rv.affectedRows === 0);
  const ra = await como(ADMIN, () => db.query(`update pedido_reportes set revisado_en = now(), revisado_por = '${ADMIN}'`));
  check('el admin lo marca como revisado', ra.affectedRows === 1);
  await como(ENC_BEL, () => db.exec(reporte('71000000-0000-0000-0000-000000000002', ENC_BEL, BEL, PED, '{}')));
  check('un reporte "llegó bien" deja el pedido como recibido', (await filas(`select estado from pedidos where id = '${PED}'`))[0].estado === 'recibido');
  const re = await como(ENC_BEL, () => db.query(`update pedidos set titulo = 'Cambiado' where id = '${PED}'`));
  check('el encargado NO puede editar un aviso', re.affectedRows === 0);
  check('ni sus insumos', await como(ENC_BEL, async () => (await db.query(`update pedido_items set cantidad = 99 where pedido_id = '${PED}'`)).affectedRows === 0));
  await como(ADMIN, () => db.exec(`
    update pedidos set llega_aprox = current_date + 5, editado_en = now(), cambios = 'Fecha: antes → después' where id = '${PED}';
    update pedido_items set cantidad = 3 where pedido_id = '${PED}' and insumo_id = 'panceta';
    insert into pedido_items (pedido_id, insumo_id, nombre, unidad, cantidad) values ('${PED}', 'pan', 'Pan', 'CAJA', 2);`));
  const editado = await como(ENC_BEL, () => filas(`select cambios, editado_en is not null as editado, (select count(*) from pedido_items where pedido_id = '${PED}') as items from pedidos where id = '${PED}'`));
  check('el admin edita el aviso y el encargado ve qué cambió', editado[0]?.editado === true && editado[0].cambios.includes('Fecha') && Number(editado[0].items) === 2, JSON.stringify(editado));
  check('el admin quita un insumo del aviso', !(await como(ADMIN, () => falla(`delete from pedido_items where pedido_id = '${PED}' and insumo_id = 'pan'`))));
  check('otra empresa no ve pedidos ni reportes', (await como(AJENO, () => filas('select id from pedidos union all select id from pedido_reportes'))).length === 0);

  console.log(`\n${ok} pruebas OK, ${fallas} fallidas`);
  process.exit(fallas ? 1 : 0);
})().catch((e) => {
  console.error('ERROR:', e.message);
  process.exit(2);
});
