// Pruebas del motor de chequeo de la revisión (core/chequeo/chequeo-stock.ts).
// Uso (desde frontend/): npm run test:chequeo
import { chequearItem, chequearStock, leerGramos } from '../frontend/src/app/core/chequeo/chequeo-stock';
import { ItemStock, Stock, calcularTotalItem, unidadDelTotal } from '../frontend/src/app/core/models/producto.model';

let ok = 0, mal = 0;
const check = (d: string, c: boolean, x = '') => { c ? ok++ : mal++; console.log(`${c ? '✔' : '✘'} ${d} ${c ? '' : x}`); };
const base = (p: Partial<ItemStock>): ItemStock => ({ producto_id: 'x', nombre: 'X', nombre_display: '', unidad: 'CAJA', equivalencia: 1, categoria: '', cantidad: null, suelto: null, ...p });
const codigos = (i: ItemStock) => chequearItem(i).map((a) => a.codigo);

const alu = base({ producto_id: 'alu', nombre_display: 'Aluminio', unidad: 'ROLLO', tipoSuelto: 'fraccion' });
check('Aluminio fracción: total 2 + 0.5 = 2.5', calcularTotalItem({ ...alu, cantidad: 2, suelto: 0.5 }) === 2.5);
check('Aluminio 0.5: sin avisos', codigos({ ...alu, cantidad: 2, suelto: 0.5 }).length === 0);
const a50 = chequearItem({ ...alu, cantidad: 2, suelto: 50 })[0];
check('Aluminio 50: sugiere 0.5', a50?.codigo === 'fraccion-entera' && a50.sugerencia?.suelto === 0.5, JSON.stringify(a50));
check('Aluminio 150: error sin sugerencia', codigos({ ...alu, cantidad: 2, suelto: 150 })[0] === 'fraccion-mayor-a-uno');

const med = base({ producto_id: 'med', nombre_display: 'Medallón', unidad: 'CAJA', equivalencia: 180 });
const m = chequearItem({ ...med, cantidad: 2, suelto: 200 })[0];
check('Medallón 2 + 200: pasar a 3 cajas + 20', m?.sugerencia?.cantidad === 3 && m.sugerencia.suelto === 20, JSON.stringify(m));
check('Medallón 2 + 179: ok', codigos({ ...med, cantidad: 2, suelto: 179 }).length === 0);
const m360 = chequearItem({ ...med, cantidad: 0, suelto: 360 })[0];
check('Medallón 360 sueltos: 2 cajas exactas, sin resto', m360?.sugerencia?.cantidad === 2 && m360.sugerencia.suelto === null, JSON.stringify(m360));
check('Medallón 2.5 cajas: cantidad decimal', codigos({ ...med, cantidad: 2.5, suelto: 0 }).includes('cantidad-decimal'));

const levite = base({ producto_id: 'lev', nombre_display: 'Levite Pomelo', unidad: 'PACK', equivalencia: 6 });
const l8 = chequearItem({ ...levite, cantidad: 2, suelto: 8 })[0];
check('Levite (pack de 6) 2 + 8 botellas: pasar a 3 packs + 2', l8?.sugerencia?.cantidad === 3 && l8.sugerencia.suelto === 2 && l8.sugerencia.texto === 'Pasar a 3 packs + 2', JSON.stringify(l8));
check('Levite 2 + 5 botellas: ok', codigos({ ...levite, cantidad: 2, suelto: 5 }).length === 0);
const agua = base({ unidad: 'PACK', equivalencia: 12 });
check('Agua (pack de 12) 12 sueltas: pasar a 1 pack más', chequearItem({ ...agua, cantidad: 1, suelto: 12 })[0]?.sugerencia?.cantidad === 2);
const gaseosa = base({ unidad: 'PACK', equivalencia: 24 });
check('Gaseosa (pack de 24) 23 sueltas: ok', codigos({ ...gaseosa, cantidad: 1, suelto: 23 }).length === 0);
check('Gaseosa 1.5 packs: cantidad decimal', codigos({ ...gaseosa, cantidad: 1.5, suelto: null }).includes('cantidad-decimal'));

// Lomo: se pesa todo y va entero en gramos (unidad GRAMOS). Los casos reales del 18/10.
const lomo = base({ producto_id: 'lomo', nombre_display: 'Lomo', unidad: 'GRAMOS' });
check('Lomo 1296 g (Norte): ok', codigos({ ...lomo, cantidad: 1296 }).length === 0);
check('Lomo 2800 + 560 g sueltos (Oeste): total 3360 g, ok', calcularTotalItem({ ...lomo, cantidad: 2800, suelto: 560 }) === 3360 && codigos({ ...lomo, cantidad: 2800, suelto: 560 }).length === 0);
const l1276 = chequearItem({ ...lomo, cantidad: 1.276 });
check('Lomo 1.276 (Centro, en kilos): sugiere 1276 g', l1276.length === 1 && l1276[0].codigo === 'gramos-como-kilos' && l1276[0].sugerencia?.cantidad === 1276, JSON.stringify(l1276));
check('Lomo 2 (kilos): sugiere 2000 g', chequearItem({ ...lomo, cantidad: 2 })[0]?.sugerencia?.cantidad === 2000);
check('Lomo 1296.4: sin decimales', chequearItem({ ...lomo, cantidad: 1296.4 })[0]?.sugerencia?.cantidad === 1296);
check('Lomo 0 ("No hay"): sin avisos', codigos({ ...lomo, cantidad: 0 }).length === 0);
check('Unidad GR también cuenta como gramos', chequearItem({ ...lomo, unidad: 'gr', cantidad: 1.3 })[0]?.codigo === 'gramos-como-kilos');
check('Unidad KG no dispara el aviso de gramos', codigos(base({ unidad: 'KG', cantidad: 1.3 })).length === 0);

// Panceta: piezas enteras de 1,5 kg + gramos de la abierta (desde el 22/10).
const panceta = base({ producto_id: 'panceta', nombre_display: 'FetasBacon', unidad: 'PIEZA', tipoSuelto: 'gramos', equivalenciaKg: 1.5 });
check('Panceta 16 piezas + 750 g: ok, total 16.5 piezas', codigos({ ...panceta, cantidad: 16, suelto: 750 }).length === 0 && calcularTotalItem({ ...panceta, cantidad: 16, suelto: 750 }) === 16.5);
const p1600 = chequearItem({ ...panceta, cantidad: 16, suelto: 1600 })[0];
check('Panceta 1600 g sueltos: pasar a 17 piezas + 100 g', p1600?.sugerencia?.cantidad === 17 && p1600.sugerencia.suelto === 100, JSON.stringify(p1600));
check('Panceta 0.75 en sueltos (kilos): sugiere 750 g', chequearItem({ ...panceta, cantidad: 16, suelto: 0.75 })[0]?.sugerencia?.suelto === 750);
check('Panceta 16.5 piezas: cantidad decimal', codigos({ ...panceta, cantidad: 16.5, suelto: null }).includes('cantidad-decimal'));

const papas = base({ producto_id: 'pap', unidad: 'BOLSA', tipoSuelto: 'gramos', equivalenciaKg: 2.5 });
check('Papas 0.5 g: sugiere 500 g', chequearItem({ ...papas, cantidad: 1, suelto: 0.5 })[0]?.sugerencia?.suelto === 500);
check('Papas 800 g: ok', codigos({ ...papas, cantidad: 1, suelto: 800 }).length === 0);
const p3000 = chequearItem({ ...papas, cantidad: 1, suelto: 3000 })[0];
check('Papas 3000 g: pasar a 2 bolsas + 500 g', p3000?.sugerencia?.cantidad === 2 && p3000.sugerencia.suelto === 500, JSON.stringify(p3000));

const maiz = base({ producto_id: 'mai', unidad: 'BOLSA', tipoSuelto: 'kg', equivalenciaKg: 10 });
check('Maizena 5 kg: ok', codigos({ ...maiz, cantidad: 1, suelto: 5 }).length === 0);
check('Maizena 500 (gramos): sugiere 0.5 kg', chequearItem({ ...maiz, cantidad: 1, suelto: 500 })[0]?.sugerencia?.suelto === 0.5);
const m12 = chequearItem({ ...maiz, cantidad: 1, suelto: 12 })[0];
check('Maizena 12 kg: pasar a 2 bolsas + 2 kg', m12?.sugerencia?.cantidad === 2 && m12.sugerencia.suelto === 2, JSON.stringify(m12));

const kgConGramos = base({ producto_id: 'kg', unidad: 'KG', tipoSuelto: 'gramos', equivalenciaKg: 1 });
check('Unidad KG con sueltos en gramos: decimales permitidos', !codigos({ ...kgConGramos, cantidad: 2.5, suelto: 300 }).includes('cantidad-decimal'));

const barril = base({ producto_id: 'bar', unidad: 'BARRIL', categoria: 'Barriles' });
check('Barril 2 + 0.9: sin avisos', codigos({ ...barril, cantidad: 2, suelto: 0.9 }).length === 0);
check('Negativo: error', codigos({ ...med, cantidad: -1, suelto: 0 }).includes('negativo'));
check('Sin cargar: sin avisos de item', chequearItem(med).length === 0);

const coca = base({ producto_id: 'coca', unidad: 'PACK', equivalencia: 24 });
const anterior: Stock = { id: 'a', fecha_hora: '', sucursal: '', encargado: '', tipo: 'General', items: [{ ...coca, cantidad: 2, suelto: 0 }, { ...papas, cantidad: 4, suelto: 0 }] };
const r = chequearStock([{ ...coca, cantidad: 20, suelto: 0 }, { ...papas, cantidad: 0, suelto: null }, med], { stockAnterior: anterior });
check('Con stock anterior: Coca 48 → 480 atípico', r.avisos.some((a) => a.producto_id === 'coca' && a.codigo === 'variacion-grande' && a.mensaje.includes('+900%')), JSON.stringify(r.avisos));
check('Con stock anterior: Papas quedó en 0', r.avisos.some((a) => a.producto_id === 'pap' && a.codigo === 'variacion-a-cero'), JSON.stringify(r.avisos));
check('Medallón sin cargar va a la lista aparte', r.sinCargar.length === 1 && r.sinCargar[0].producto_id === 'med');
const sinCtx = chequearStock([{ ...coca, cantidad: 20, suelto: 0 }]);
check('Sin contexto (función apagada): no compara', sinCtx.avisos.length === 0);
const orden = chequearStock([{ ...coca, cantidad: 20, suelto: 0 }, { ...alu, cantidad: 1, suelto: 50 }], { stockAnterior: anterior }).avisos.map((a) => a.nivel);
check('Errores antes que atípicos', orden.join() === 'error,atipico', orden.join());

// Gramos sin punto ni coma
const lg = (t: string) => leerGramos(t);
check('Gramos "1500": ok', lg('1500').valor === 1500 && !lg('1500').problema);
check('Gramos vacío: sin cargar', lg('').valor === null && !lg('').problema);
check('Gramos "1.500": problema, sugiere 1500', lg('1.500').valor === null && !!lg('1.500').problema && lg('1.500').sugerido === 1500, JSON.stringify(lg('1.500')));
check('Gramos "12,500": sugiere 12500', lg('12,500').sugerido === 12500);
check('Gramos "1,5" (pensado en kg): sugiere 1500', lg('1,5').sugerido === 1500, JSON.stringify(lg('1,5')));
check('Gramos "0.75": sugiere 750', lg('0.75').sugerido === 750);
check('Gramos "1.2.3": problema sin sugerencia', !!lg('1.2.3').problema && lg('1.2.3').sugerido === undefined);
check('Gramos "abc": problema', lg('abc').valor === null && !!lg('abc').problema);
const papasG = base({ producto_id: 'pap', nombre_display: 'Papas', unidad: 'BOLSA', tipoSuelto: 'gramos', equivalenciaKg: 2.5 });
const dec = chequearItem({ ...papasG, cantidad: 3, suelto: 1.5 })[0];
check('Revisión: 1,5 g (de un Excel) → error, sugiere 1500 g', dec?.codigo === 'gramos-con-decimales' && dec.sugerencia?.suelto === 1500, JSON.stringify(dec));
check('Revisión: 800 g → sin avisos', codigos({ ...papasG, cantidad: 3, suelto: 800 }).length === 0);
check('Revisión: 0,5 sigue con su aviso de siempre', codigos({ ...papasG, cantidad: 3, suelto: 0.5 })[0] === 'gramos-como-kg');

// Stock en vivo: el total de un insumo con equivalencia está en unidades sueltas; al cerrar se guarda con esa unidad.
const bolsa = base({ producto_id: 'bolsa', unidad: 'BOLSA', equivalencia: 8 });
check('En vivo: Bolsa (1 = 8) totaliza en unidades', unidadDelTotal({ ...bolsa, cantidad: 21, suelto: 0 }) === 'unidades');
const cerrada = base({ unidad: unidadDelTotal(bolsa), equivalencia: 1, suelto: 168 });
check('En vivo cerrado: 168 unidades (no 168 BOLSA)', calcularTotalItem(cerrada) === 168 && unidadDelTotal(cerrada) === 'unidades', unidadDelTotal(cerrada));

console.log(`\n${ok} OK, ${mal} fallidas`);
