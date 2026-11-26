// Pruebas del viaje de ida y vuelta de un stock: teléfono → base (prepararItems) → panel (aStock).
// Uso (desde frontend/): npm run test:stocks
import { prepararItems } from '../frontend/src/app/core/nube/validacion-stock';
import { aResumenStock, aStock, FilaItemNube, FilaStockNube } from '../frontend/src/app/core/nube/stocks-nube';
import { ItemStock, Stock, calcularTotalItem } from '../frontend/src/app/core/models/producto.model';
import { isoLocal } from '../frontend/src/app/shared/fechas';
import { aplicarVista } from '../frontend/src/app/core/models/producto.model';

let ok = 0, mal = 0;
const check = (d: string, c: boolean, x = '') => { c ? ok++ : mal++; console.log(`${c ? '✔' : '✘'} ${d} ${c ? '' : x}`); };
const base = (p: Partial<ItemStock>): ItemStock => ({ producto_id: 'x', nombre: 'X', nombre_display: '', unidad: 'CAJA', equivalencia: 1, categoria: 'Insumos', cantidad: null, suelto: null, ...p });

const items: ItemStock[] = [
  base({ producto_id: 'medallon-carne', nombre: 'Medallon Carne', nombre_display: 'MedallonCarne', equivalencia: 180, cantidad: 2, suelto: 60 }),
  base({ producto_id: 'papas', nombre: 'PAPAS', unidad: 'BOLSA', tipoSuelto: 'gramos', equivalenciaKg: 2.5, cantidad: 3, suelto: 930 }),
  base({ producto_id: 'maizena', nombre: 'Maizena', unidad: 'BOLSA', tipoSuelto: 'kg', equivalenciaKg: 10, cantidad: 1, suelto: 8 }),
  base({ producto_id: 'aluminio', nombre: 'ROLLOS ALUMINIO', unidad: 'ROLLO', tipoSuelto: 'fraccion', cantidad: 2, suelto: 0.5 }),
  base({ producto_id: 'mirinda', nombre: 'MIRINDA', unidad: 'PACK', equivalencia: 24, cantidad: 0, suelto: null }),
  base({ producto_id: 'sin-tacc', nombre: 'Pan Sin Tacc', unidad: 'PAQUETE', equivalencia: 4, cantidad: null, suelto: 3 }),
  base({ producto_id: 'sin-cargar', nombre: 'Pepinos', unidad: 'FRASCO' }),
  base({ producto_id: 'viejo', nombre: 'Insumo dado de baja', cantidad: 1 }),
];
const stock: Stock = { id: '6f1e3c2a-1111-4222-8333-944455566677', fecha_hora: '2026-10-21T18:07:06.135Z', sucursal: 'Centro', encargado: 'Simulacion', tipo: 'General', items };

// La base devuelve los numeric como texto o número según el cliente: se prueban los dos.
const filas = prepararItems(stock).map((f, i) => ({
  ...f,
  equivalencia: i % 2 ? String(f.equivalencia) : f.equivalencia,
  cantidad: i % 2 && f.cantidad !== null ? String(f.cantidad) : f.cantidad,
  suelto: i % 2 && f.suelto !== null ? String(f.suelto) : f.suelto,
})) as FilaItemNube[];

const filaStock: FilaStockNube = {
  id: stock.id, tipo: 'General', origen: 'conteo', fecha_hora: '2026-10-21 18:07:06.135+00', subido_en: '2026-10-21 18:07:09+00',
  eliminado_en: null, sucursales: { nombre: 'Centro' }, usuarios: { nombre: 'Simulacion' }, stock_items: [{ count: filas.length }],
};
const resumen = aResumenStock(filaStock);
check('Resumen: fecha en ISO', resumen.fecha_hora === stock.fecha_hora, resumen.fecha_hora);
check('Resumen: sucursal, encargado y cantidad de insumos', resumen.sucursal === 'Centro' && resumen.encargado === 'Simulacion' && resumen.insumos === 8);
check('Resumen: sin borrar, conteo', !resumen.borrado && resumen.origen === 'conteo');
check('Resumen: borrado', aResumenStock({ ...filaStock, eliminado_en: '2026-10-22 10:00+00' }).borrado);
check('Resumen: sin sucursal ni usuario no rompe', aResumenStock({ ...filaStock, sucursales: null, usuarios: null }).sucursal === 'Sin sucursal');

// Orden del catálogo central, salvo "viejo" que ya no está: tiene que ir al final.
const orden = new Map(['sin-cargar', 'mirinda', 'medallon-carne', 'papas', 'maizena', 'aluminio', 'sin-tacc'].map((id, i) => [id, i]));
const vuelto = aStock(resumen, [...filas].reverse(), orden);
check('Ordenado como el catálogo', vuelto.items.map((i) => i.producto_id).join() === 'sin-cargar,mirinda,medallon-carne,papas,maizena,aluminio,sin-tacc,viejo', vuelto.items.map((i) => i.producto_id).join());

for (const original of items) {
  const v = vuelto.items.find((i) => i.producto_id === original.producto_id)!;
  const igual = v.cantidad === original.cantidad && v.suelto === original.suelto && v.tipoSuelto === original.tipoSuelto
    && v.equivalencia === original.equivalencia && (v.equivalenciaKg ?? null) === (original.equivalenciaKg ?? null) && v.unidad === original.unidad && v.nombre_display === original.nombre_display;
  check(`${original.nombre}: vuelve igual`, igual, JSON.stringify(v));
  check(`${original.nombre}: mismo total`, calcularTotalItem(v) === calcularTotalItem(original), `${calcularTotalItem(v)} vs ${calcularTotalItem(original)}`);
}
check('"No hay" (0) no se confunde con sin cargar', vuelto.items.find((i) => i.producto_id === 'mirinda')!.cantidad === 0);
check('Sin cargar sigue sin cargar', calcularTotalItem(vuelto.items.find((i) => i.producto_id === 'sin-cargar')!) === null);
check('Stock en vivo conserva el origen', aStock({ ...resumen, origen: 'vivo' }, filas, orden).origen === 'vivo');
check('Conteo no lleva origen', !('origen' in vuelto));

// Vista de prueba del admin: solo cambia qué se ve, nunca el resto del insumo ni el orden.
const catalogo = [
  { id: 'a', nombre: 'A', nombre_display: '', unidad: 'CAJA', equivalencia: 10, codigo_barras: '', categoria: 'Insumos', visible: true },
  { id: 'b', nombre: 'B', nombre_display: '', unidad: 'PACK', equivalencia: 6, codigo_barras: '', categoria: 'Bebidas', visible: false },
  { id: 'c', nombre: 'C', nombre_display: '', unidad: 'KG', equivalencia: 1, codigo_barras: '', categoria: 'Almacen', visible: true, tipoSuelto: 'kg' as const, equivalenciaKg: 1 },
];
const conVista = aplicarVista(catalogo, new Set(['b']));
check('Vista: muestra un oculto y oculta los demás', conVista.map((i) => i.visible).join() === 'false,true,false');
check('Vista: no toca el catálogo original', catalogo.map((i) => i.visible).join() === 'true,false,true');
check('Vista: mismo orden y mismos datos', conVista.map((i) => i.id).join() === 'a,b,c' && conVista[2].tipoSuelto === 'kg' && conVista[1].equivalencia === 6);
check('Vista vacía: no queda nada para contar', aplicarVista(catalogo, new Set()).every((i) => !i.visible));

// Fecha de los Excel: hora de Argentina con desfase, mismo instante.
process.env.TZ = 'America/Argentina/Buenos_Aires';
const domingoNoche = '2026-10-19T01:30:00.000Z'; // domingo 18/10 22:30 en Argentina
check('isoLocal: el domingo 22:30 sigue siendo domingo', isoLocal(domingoNoche) === '2026-10-18T22:30:00-03:00', isoLocal(domingoNoche));
check('isoLocal: es el mismo instante', new Date(isoLocal(domingoNoche)).toISOString() === domingoNoche);
check('isoLocal: texto inválido queda igual', isoLocal('sin fecha') === 'sin fecha');

console.log(`\n${ok} OK, ${mal} fallidas`);
process.exit(mal ? 1 : 0);
