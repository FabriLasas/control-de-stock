import { ItemStock, Stock, TIPO_GENERAL, TipoSuelto } from '../models/producto.model';

/** Columnas de `stocks` que lee el panel (con la sucursal, quién lo cargó y cuántos insumos tiene). */
export const COLUMNAS_STOCK = 'id, tipo, origen, fecha_hora, subido_en, eliminado_en, sucursales(nombre), usuarios(nombre), stock_items(count)';

export interface FilaStockNube {
  id: string;
  tipo: string;
  origen: 'conteo' | 'vivo';
  fecha_hora: string;
  subido_en: string;
  eliminado_en: string | null;
  sucursales: { nombre: string } | null;
  usuarios: { nombre: string } | null;
  stock_items?: { count: number }[];
}

export interface FilaItemNube {
  stock_id: string;
  insumo_id: string;
  nombre: string;
  nombre_display: string | null;
  unidad: string | null;
  categoria: string | null;
  equivalencia: number | string;
  tipo_suelto: TipoSuelto | null;
  equivalencia_kg: number | string | null;
  cantidad: number | string | null;
  suelto: number | string | null;
}

/** Un stock de la base, como lo lista el panel (sin los insumos). */
export interface ResumenStock {
  id: string;
  tipo: string;
  origen: 'conteo' | 'vivo';
  fecha_hora: string;
  subido_en: string;
  borrado: boolean;
  sucursal: string;
  encargado: string;
  insumos: number;
}

export function aResumenStock(f: FilaStockNube): ResumenStock {
  return {
    id: f.id,
    tipo: f.tipo || TIPO_GENERAL,
    origen: f.origen === 'vivo' ? 'vivo' : 'conteo',
    fecha_hora: new Date(f.fecha_hora).toISOString(),
    subido_en: new Date(f.subido_en).toISOString(),
    borrado: !!f.eliminado_en,
    sucursal: f.sucursales?.nombre ?? 'Sin sucursal',
    encargado: f.usuarios?.nombre ?? 'Sin dato',
    insumos: f.stock_items?.[0]?.count ?? 0,
  };
}

/** Número de la base (numeric puede llegar como texto) → número, o null si no se cargó. */
function numero(valor: number | string | null | undefined): number | null {
  if (valor === null || valor === undefined || valor === '') return null;
  const n = Number(valor);
  return isNaN(n) ? null : n;
}

/** La fila de `stock_items` vuelta al formato del teléfono: lo inverso de prepararItems(). */
export function aItemStock(f: FilaItemNube): ItemStock {
  const equivalenciaKg = numero(f.equivalencia_kg);
  return {
    producto_id: f.insumo_id,
    nombre: f.nombre,
    nombre_display: f.nombre_display ?? '',
    unidad: f.unidad ?? '',
    categoria: f.categoria ?? '',
    equivalencia: numero(f.equivalencia) || 1,
    ...(f.tipo_suelto ? { tipoSuelto: f.tipo_suelto } : {}),
    ...(equivalenciaKg ? { equivalenciaKg } : {}),
    cantidad: numero(f.cantidad),
    suelto: numero(f.suelto),
  };
}

/**
 * Arma el Stock completo (el mismo formato que exporta el teléfono). La base
 * no guarda el orden de los insumos: se ordenan como el catálogo central y los
 * que ya no están en el catálogo van al final, por nombre.
 */
export function aStock(resumen: ResumenStock, filas: FilaItemNube[], ordenCatalogo: Map<string, number>): Stock {
  const lugar = (id: string) => ordenCatalogo.get(id) ?? Number.MAX_SAFE_INTEGER;
  const items = filas
    .map(aItemStock)
    .sort((a, b) => lugar(a.producto_id) - lugar(b.producto_id) || a.nombre.localeCompare(b.nombre));
  return {
    id: resumen.id,
    fecha_hora: resumen.fecha_hora,
    sucursal: resumen.sucursal,
    encargado: resumen.encargado,
    tipo: resumen.tipo,
    items,
    ...(resumen.origen === 'vivo' ? { origen: 'vivo' as const } : {}),
  };
}
