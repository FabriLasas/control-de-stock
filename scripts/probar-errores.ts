// Pruebas de la conexión con la base central: cómo se explican los errores
// (core/nube/errores.ts), la revisión de datos antes de subir un stock
// (core/nube/validacion-stock.ts), el catálogo central (core/nube/catalogo-central.ts)
// y la comparación de versiones (version.ts).
// Uso (desde frontend/): npm run test:errores
import { ErrorNube, interpretarError } from '../frontend/src/app/core/nube/errores';
import { prepararItems, prepararMovimientos } from '../frontend/src/app/core/nube/validacion-stock';
import { ItemCatalogo, ItemStock, Stock } from '../frontend/src/app/core/models/producto.model';
import { aItemCatalogo, firmaCatalogo, prepararCatalogo } from '../frontend/src/app/core/nube/catalogo-central';
import { compararVersiones } from '../frontend/src/app/version';
import { emailParaIniciarSesion, generarClave, normalizarUsuario, revisarClave, revisarUsuario, sugerirUsuario } from '../frontend/src/app/core/nube/usuarios';
import { describirCambios, diferencias, itemsParaReporte, resumirReporte, revisarPedido, revisarReporte } from '../frontend/src/app/core/nube/pedidos';

let ok = 0, mal = 0;
const check = (d: string, c: boolean, x = '') => { c ? ok++ : mal++; console.log(`${c ? '✔' : '✘'} ${d} ${c ? '' : x}`); };

console.log('Clasificación de errores de la base');
const casos: [string, unknown, number | undefined, string][] = [
  ['Sin señal (fetch falla)', new TypeError('Failed to fetch'), undefined, 'conexion'],
  ['PostgREST sin respuesta (status 0)', { message: 'TypeError: Failed to fetch', code: '' }, 0, 'conexion'],
  ['Login: contraseña incorrecta', { name: 'AuthApiError', message: 'Invalid login credentials', code: 'invalid_credentials', status: 400 }, undefined, 'sesion'],
  ['Token vencido (401)', { message: 'JWT expired', code: 'PGRST303' }, 401, 'sesion'],
  ['Reglas RLS (403 / 42501)', { message: 'new row violates row-level security policy for table "stocks"', code: '42501' }, 403, 'permiso'],
  ['Tabla que no existe (404)', { message: "Could not find the table 'public.insumos' in the schema cache", code: 'PGRST205' }, 404, 'base-desactualizada'],
  ['Columna que no existe (falta migración)', { message: "Could not find the 'subido_en' column of 'stocks'", code: 'PGRST204' }, 400, 'base-desactualizada'],
  ['Número demasiado grande (22003)', { message: 'numeric field overflow', code: '22003', details: 'A field with precision 12, scale 4 must round to an absolute value less than 10^8.' }, 400, 'dato-invalido'],
  ['Duplicado (23505)', { message: 'duplicate key value violates unique constraint', code: '23505' }, 409, 'dato-invalido'],
  ['Regla de la base (23514)', { message: 'new row for relation "stock_movimientos" violates check constraint "stock_movimientos_cantidad_check"', code: '23514' }, 400, 'dato-invalido'],
  ['Servidor caído (503)', { message: 'Service Unavailable' }, 503, 'servidor'],
  ['Demasiados intentos (429)', { message: 'Too Many Requests' }, 429, 'servidor'],
  ['Algo nunca visto (418)', { message: "I'm a teapot", code: 'XYZ' }, 418, 'desconocido'],
];
for (const [desc, error, status, tipo] of casos) {
  const d = interpretarError(error, 'Paso de prueba', status);
  check(`${desc} → ${tipo}`, d.tipo === tipo, `(dio ${d.tipo}: ${d.tecnico})`);
}
const tec = interpretarError({ message: 'numeric field overflow', code: '22003', details: 'precision 12' }, 'Subir los insumos del stock', 400);
check('El detalle técnico dice el paso, el HTTP, el código y el mensaje',
  ['Paso: Subir los insumos del stock', 'HTTP 400', 'Código: 22003', 'numeric field overflow', 'precision 12'].every((t) => tec.tecnico.includes(t)), tec.tecnico);
check('Contraseña incorrecta no dice "la sesión venció"', interpretarError(casos[2][1], 'Iniciar sesión').titulo === 'No se pudo iniciar sesión');
const anidado = new ErrorNube(interpretarError({ code: '42501', message: 'x' }, 'Subir los datos generales del stock', 403));
check('Un error ya explicado conserva su paso original', interpretarError(anidado, 'Subir el stock').tecnico.startsWith('Paso: Subir los datos generales del stock'));

console.log('\nRevisión de datos antes de subir');
const ID = '0449aa0a-9d1a-4824-a920-47644b703ec4';
const item = (p: Partial<ItemStock>): ItemStock => ({ producto_id: 'med', nombre: 'Medallon Carne', nombre_display: 'Medallón', unidad: 'CAJA', equivalencia: 180, categoria: '', cantidad: 2, suelto: 20, ...p });
const stock = (items: ItemStock[], extra: Partial<Stock> = {}): Stock => ({ id: ID, fecha_hora: '2026-10-08T16:31:31.446Z', sucursal: 'Centro', encargado: 'X', tipo: 'General', items, ...extra });
const falla = (fn: () => unknown): string => {
  try { fn(); return ''; } catch (e) { return e instanceof ErrorNube ? `${e.detalle.tipo}|${e.detalle.mensaje}` : `OTRO|${e}`; }
};

check('Stock normal: pasa', falla(() => prepararItems(stock([item({})]))) === '');
const filas = prepararItems(stock([item({ cantidad: '3' as unknown as number, suelto: '1,5' as unknown as number })]));
check('Números guardados como texto ("3", "1,5") se convierten', filas[0].cantidad === 3 && filas[0].suelto === 1.5, JSON.stringify(filas[0]));
check('Sin cargar (null / vacío) queda vacío', prepararItems(stock([item({ cantidad: null, suelto: '' as unknown as number })]))[0].cantidad === null);
const texto = falla(() => prepararItems(stock([item({ cantidad: 'dos' as unknown as number })])));
check('Cantidad "dos": dato inválido que nombra insumo y campo', texto.startsWith('dato-invalido') && texto.includes('Medallón') && texto.includes('la cantidad') && texto.includes('"dos"'), texto);
const grande = falla(() => prepararItems(stock([item({ suelto: 250000000 })])));
check('Sueltos 250.000.000: demasiado grande, nombra el insumo', grande.includes('demasiado grande') && grande.includes('Medallón') && grande.includes('los sueltos'), grande);
check('Infinito / NaN: inválido', falla(() => prepararItems(stock([item({ cantidad: NaN })]))).startsWith('dato-invalido'));
check('Insumo sin IdInsumo: inválido', falla(() => prepararItems(stock([item({ producto_id: '' })]))).includes('no tiene identificador'));
check('Tipo de suelto desconocido: inválido', falla(() => prepararItems(stock([item({ tipoSuelto: 'litros' as never })]))).includes('"litros"'));
check('Fecha inválida: inválido', falla(() => prepararItems(stock([item({})], { fecha_hora: 'ayer' }))).includes('fecha inválida'));
check('Id de stock que no es uuid: inválido', falla(() => prepararItems(stock([item({})], { id: 'abc' }))).includes('identificador inválido'));
check('Insumo repetido: queda uno solo (el último)', prepararItems(stock([item({ cantidad: 1 }), item({ cantidad: 9 })])).map((f) => f.cantidad).join() === '9');
check('sueltoEnGramos viejo → tipo "gramos"', prepararItems(stock([item({ sueltoEnGramos: true })]))[0].tipo_suelto === 'gramos');

const mov = (p: object) => ({ id: '7c3e1a7e-1111-4222-8333-444455556666', producto_id: 'med', tipo: 'entrada', cantidad: 2, nota: '', fecha_hora: '2026-10-08T16:00:00Z', ...p });
check('Movimiento normal: pasa', prepararMovimientos(stock([], { movimientos: [mov({}) as never] }), 'u').length === 1);
check('Movimiento con cantidad 0: inválido', falla(() => prepararMovimientos(stock([], { movimientos: [mov({ cantidad: 0 }) as never] }), 'u')).includes('mayor a 0'));
check('Movimiento de tipo desconocido: inválido', falla(() => prepararMovimientos(stock([], { movimientos: [mov({ tipo: 'robo' }) as never] }), 'u')).includes('"robo"'));

console.log('\nCatálogo central');
const ins = (p: Partial<ItemCatalogo>): ItemCatalogo => ({ id: 'pan', nombre: 'Pan golden liso', nombre_display: '', unidad: 'CAJA', equivalencia: 48, codigo_barras: '', categoria: 'Panes', visible: true, ...p });
const filasCat = prepararCatalogo([ins({}), ins({ id: 'alu', nombre: 'Aluminio', tipoSuelto: 'fraccion' }), ins({ id: 'pap', nombre: 'Papas', sueltoEnGramos: true, equivalenciaKg: 2.5 })], 'emp');
check('Publica con el orden del Excel', filasCat.map((f) => `${f.orden}:${f.id}`).join() === '0:pan,1:alu,2:pap');
check('Lleva la empresa y convierte sueltoEnGramos viejo', filasCat[0].empresa_id === 'emp' && filasCat[2].tipo_suelto === 'gramos');
const ida = aItemCatalogo(filasCat[1]);
check('Ida y vuelta (app → base → app) da el mismo insumo', firmaCatalogo([ida]) === firmaCatalogo([ins({ id: 'alu', nombre: 'Aluminio', tipoSuelto: 'fraccion' })]), JSON.stringify(ida));
check('Numéricos que la base devuelve como texto se leen bien', aItemCatalogo({ ...filasCat[2], equivalencia: '48.0000' as unknown as number, equivalencia_kg: '2.5000' as unknown as number }).equivalenciaKg === 2.5);
const falloCat = (c: ItemCatalogo[]) => falla(() => prepararCatalogo(c, 'emp'));
check('Catálogo vacío: no se publica', falloCat([]).includes('vacío'));
check('IdInsumo repetido: nombra los dos insumos', (() => { const t = falloCat([ins({}), ins({ nombre: 'Pan sesamo' })]); return t.includes('Pan golden liso') && t.includes('Pan sesamo'); })());
check('Equivalencia 0: inválida', falloCat([ins({ equivalencia: 0 })]).includes('mayor a 0'));
check('EquivalenciaKg negativa: inválida', falloCat([ins({ equivalenciaKg: -1 })]).includes('EquivalenciaKg'));
check('Sin nombre: inválido', falloCat([ins({ nombre: ' ' })]).includes('no tiene nombre'));
check('Firma distinta si cambia la equivalencia', firmaCatalogo([ins({})]) !== firmaCatalogo([ins({ equivalencia: 24 })]));

console.log('\nAvisos de pedido');
const itemsPed = [{ insumo_id: 'pan', nombre: 'Pan golden', unidad: 'CAJA', cantidad: 4, orden: 0 }, { insumo_id: 'med', nombre: 'Medallón', unidad: 'CAJA', cantidad: 2, orden: 1 }];
const rec = itemsParaReporte(itemsPed);
check('El reporte arranca con lo avisado', rec.every((i) => i.recibido === i.esperado));
check('Sin elegir qué salió mal: no se manda', revisarReporte([], rec, '').errores.length === 1);
check('"Otro" sin comentario: no se manda', revisarReporte(['otro'], rec, ' ').errores.some((e) => e.includes('comentario')));
check('"Llegó otra cosa" sin decir qué: no se manda', revisarReporte(['otro_insumo'], rec, '').errores.some((e) => e.includes('qué llegó')));
check('"Llegó otra cosa" contando qué: se manda', revisarReporte(['otro_insumo'], rec, 'Llegó pan de papa').errores.length === 0);
check('"Otro" con comentario: se manda', revisarReporte(['otro'], rec, 'La caja vino abierta').errores.length === 0);
check('"Incompleto" con cantidades iguales: advierte', revisarReporte(['incompleto'], rec, '').advertencias.length === 1);
const incompleto = rec.map((i) => (i.insumo_id === 'pan' ? { ...i, recibido: 3 } : i));
check('"Incompleto" con una cantidad menor: sin advertencia', revisarReporte(['incompleto'], incompleto, '').advertencias.length === 0);
check('Diferencias en texto', diferencias(incompleto).join() === 'Pan golden: llegaron 3 de 4 CAJA', diferencias(incompleto).join());
check('Cantidad recibida negativa: error', revisarReporte(['incompleto'], [{ ...rec[0], recibido: -1 }], '').errores.length === 1);
const resumen = resumirReporte({ sucursal: 'Norte', titulo: 'Pedido semanal' }, { problemas: ['incompleto', 'danado'], items: incompleto, comentario: 'Una caja abierta' });
check('Notificación al admin: sucursal, problemas, diferencias y comentario',
  resumen.titulo === 'Norte: problema con "Pedido semanal"' && resumen.cuerpo === 'Llegó incompleto, Llegó dañado o vencido · Pan golden: llegaron 3 de 4 CAJA · "Una caja abierta"', JSON.stringify(resumen));
check('Aviso sin título ni sucursal: errores', revisarPedido(' ', [], []).length === 2);
check('Aviso con un insumo sin cantidad: error que lo nombra', revisarPedido('Pedido', ['s1'], [{ nombre: 'Pan', cantidad: null }])[0].includes('Pan'));
check('Aviso completo: sin errores', revisarPedido('Pedido', ['s1'], [{ nombre: 'Pan', cantidad: 4 }]).length === 0);

console.log('\nEditar avisos');
const antes = { titulo: 'Pedido', mensaje: '', llega_aprox: '2026-10-20', items: [{ insumo_id: 'pap', nombre: 'PorcionPapas', unidad: 'BOLSA', cantidad: 15 }, { insumo_id: 'pan', nombre: 'Pan', unidad: 'CAJA', cantidad: 4 }] };
check('Sin cambios: nada que avisar', describirCambios(antes, structuredClone(antes)).length === 0);
const despues = { ...antes, llega_aprox: '2026-10-22', items: [{ insumo_id: 'pap', nombre: 'PorcionPapas', unidad: 'BOLSA', cantidad: 12 }, { insumo_id: 'med', nombre: 'Medallón', unidad: 'CAJA', cantidad: 2 }] };
const cambiosAviso = describirCambios(antes, despues);
check('Fecha, cantidad, insumo nuevo y quitado, en frases cortas',
  cambiosAviso.join(' | ') === 'Fecha: 20/10 → 22/10 | PorcionPapas: 15 → 12 BOLSA | + Medallón: 2 CAJA | Se quitó Pan', cambiosAviso.join(' | '));
check('Sacar la fecha', describirCambios(antes, { ...antes, llega_aprox: null })[0] === 'Fecha: 20/10 → sin fecha');
check('Título y mensaje', describirCambios(antes, { ...antes, titulo: 'Pedido grande', mensaje: 'Viene temprano' }).join(' | ') === 'Título: "Pedido grande" | Mensaje nuevo');

console.log('\nUsuarios por nombre');
check('Normaliza: "  Juan Pérez " → "juan.perez"', normalizarUsuario('  Juan Pérez ') === 'juan.perez', normalizarUsuario('  Juan Pérez '));
check('Sugiere desde el nombre', sugerirUsuario('Encargado Norte') === 'encargado.norte');
check('Usuario válido', revisarUsuario('norte') === null);
check('Muy corto: error', revisarUsuario('ab') !== null);
check('Con espacios o mayúsculas: error', revisarUsuario('Juan Perez') !== null);
check('Contraseña corta: error', revisarClave('12345') !== null && revisarClave('123456') === null);
check('Login con usuario → mail interno', emailParaIniciarSesion(' Norte ') === 'norte@usuarios.controlstock.invalid', emailParaIniciarSesion(' Norte '));
check('Login con mail (cuentas viejas) → el mail tal cual', emailParaIniciarSesion('encargado@ejemplo.com') === 'encargado@ejemplo.com');
const clave = generarClave();
check('Contraseña generada: 8 caracteres, sin letras que se confunden', clave.length === 8 && !/[lo01]/.test(clave), clave);

console.log('\nVersiones');
check('1.2.0 es más nueva que 1.1.0', compararVersiones('1.2.0', '1.1.0') > 0);
check('1.10.0 es más nueva que 1.9.3 (no compara como texto)', compararVersiones('1.10.0', '1.9.3') > 0);
check('1.1.0 = 1.1.0', compararVersiones('1.1.0', '1.1.0') === 0);
check('1.0.9 es más vieja que 1.1.0', compararVersiones('1.0.9', '1.1.0') < 0);

console.log(`\n${ok} OK, ${mal} fallidas`);
if (mal) process.exit(1);
