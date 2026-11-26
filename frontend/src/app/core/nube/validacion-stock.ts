import { ItemStock, nombreVisible, Stock } from '../models/producto.model';
import { errorDeDato } from './errores';

/**
 * Revisión de un stock antes de subirlo a la base central: si un dato no
 * sirve, el error dice qué insumo y qué campo (en vez del error genérico que
 * devolvería la base). Sin dependencias de Angular, para poder probarlo solo
 * (scripts/probar-errores.ts).
 */
const TIPOS_SUELTO = ['gramos', 'kg', 'fraccion'];
const TIPOS_MOVIMIENTO = ['entrada', 'consumo', 'desperdicio'];
/** numeric(12, 4) en la base: hasta 99.999.999,9999. */
const MAXIMO_NUMERO = 1e8;
const ES_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Arma las filas de stock_items revisando cada dato; si algo no sirve, el error dice qué insumo y qué campo. */
export function prepararItems(stock: Stock) {
  const paso = 'Revisar los insumos antes de subir';
  if (!ES_UUID.test(stock.id)) throw errorDeDato(paso, `El stock tiene un identificador inválido ("${stock.id}").`);
  if (isNaN(new Date(stock.fecha_hora).getTime())) throw errorDeDato(paso, `El stock tiene una fecha inválida ("${stock.fecha_hora}").`);
  if (!Array.isArray(stock.items)) throw errorDeDato(paso, 'El stock no tiene la lista de insumos.');

  const porInsumo = new Map<string, ReturnType<typeof filaItem>>();
  stock.items.forEach((item, indice) => {
    const nombre = item?.nombre ? nombreVisible(item) : `fila ${indice + 1}`;
    if (!item?.producto_id) throw errorDeDato(paso, `El insumo "${nombre}" no tiene identificador (IdInsumo).`);
    if (!item.nombre) throw errorDeDato(paso, `El insumo "${item.producto_id}" no tiene nombre.`);
    const tipo = item.tipoSuelto ?? (item.sueltoEnGramos ? 'gramos' : null);
    if (tipo && !TIPOS_SUELTO.includes(tipo)) {
      throw errorDeDato(paso, `El insumo "${nombre}" tiene un tipo de suelto desconocido ("${tipo}").`);
    }
    // Un insumo por fila (la clave es stock + insumo): si se repitiera, gana el último.
    porInsumo.set(item.producto_id, filaItem(stock.id, item, nombre, tipo, paso));
  });
  return [...porInsumo.values()];
}

function filaItem(stockId: string, item: ItemStock, nombre: string, tipoSuelto: string | null, paso: string) {
  const equivalencia = numeroValido(item.equivalencia, nombre, 'la equivalencia', paso);
  const equivalenciaKg = numeroValido(item.equivalenciaKg, nombre, 'la equivalencia en kg', paso);
  return {
    stock_id: stockId,
    insumo_id: item.producto_id,
    nombre: item.nombre,
    nombre_display: item.nombre_display ?? '',
    unidad: item.unidad ?? '',
    categoria: item.categoria ?? '',
    equivalencia: equivalencia ?? 1,
    tipo_suelto: tipoSuelto,
    equivalencia_kg: equivalenciaKg && equivalenciaKg > 0 ? equivalenciaKg : null,
    cantidad: numeroValido(item.cantidad, nombre, 'la cantidad', paso),
    suelto: numeroValido(item.suelto, nombre, 'los sueltos', paso),
  };
}

export function prepararMovimientos(stock: Stock, usuarioId: string) {
  const paso = 'Revisar los movimientos antes de subir';
  return (stock.movimientos ?? []).map((m, indice) => {
    const cual = `El movimiento ${indice + 1} (${m?.producto_id || 'sin insumo'})`;
    if (!m?.id || !ES_UUID.test(m.id)) throw errorDeDato(paso, `${cual} tiene un identificador inválido.`);
    if (!m.producto_id) throw errorDeDato(paso, `${cual} no dice a qué insumo corresponde.`);
    if (!TIPOS_MOVIMIENTO.includes(m.tipo)) throw errorDeDato(paso, `${cual} tiene un tipo desconocido ("${m.tipo}").`);
    const cantidad = numeroValido(m.cantidad, m.producto_id, 'la cantidad del movimiento', paso);
    if (!cantidad || cantidad <= 0) throw errorDeDato(paso, `${cual} tiene cantidad ${m.cantidad}: tiene que ser mayor a 0.`);
    if (isNaN(new Date(m.fecha_hora).getTime())) throw errorDeDato(paso, `${cual} tiene una fecha inválida.`);
    return {
      id: m.id,
      stock_id: stock.id,
      insumo_id: m.producto_id,
      tipo: m.tipo,
      cantidad,
      nota: m.nota ?? '',
      usuario_id: usuarioId,
      fecha_hora: m.fecha_hora,
    };
  });
}

/**
 * null/vacío = sin cargar. Acepta números y textos numéricos (también con coma,
 * de stocks viejos o importados); cualquier otra cosa es un dato mal cargado.
 */
function numeroValido(valor: unknown, insumo: string, campo: string, paso: string): number | null {
  if (valor === null || valor === undefined || valor === '') return null;
  const numero = typeof valor === 'number' ? valor : Number(String(valor).trim().replace(',', '.'));
  if (!isFinite(numero)) throw errorDeDato(paso, `Insumo "${insumo}": en ${campo} quedó "${String(valor)}", que no es un número.`);
  if (Math.abs(numero) >= MAXIMO_NUMERO) {
    throw errorDeDato(paso, `Insumo "${insumo}": en ${campo} quedó ${numero}, un número demasiado grande. ¿Se cargó un número de más?`);
  }
  return numero;
}
