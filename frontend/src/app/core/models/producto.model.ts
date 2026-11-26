/** "Tipo de stock" que agrupa todos los insumos, sin filtrar por categoría. */
export const TIPO_GENERAL = 'General';

/**
 * Cómo se carga la unidad menor ("sueltos") de un insumo:
 *  - 'gramos': en gramos, convertidos a paquetes con equivalenciaKg (ej. Papas, Nuggets).
 *  - 'kg': en kilos, convertidos a paquetes con equivalenciaKg (ej. Maizena).
 *  - 'fraccion': como parte de la unidad mayor, entre 0 y 1 (ej. Aluminio: 0,50 = medio rollo).
 */
export type TipoSuelto = 'gramos' | 'kg' | 'fraccion';

/** Insumo del catálogo maestro (lista fija que compone cada "stock"). */
export interface ItemCatalogo {
  id: string;
  nombre: string; // nombre técnico/original (ej. de la planilla de origen)
  nombre_display: string; // alias corto para mostrar al usuario; '' = usar `nombre`
  unidad: string; // puede ser '' si el insumo no usa unidad
  equivalencia: number; // unidades sueltas que contiene 1 paquete/caja completo (ej. 1 CAJA = 180 unidades)
  codigo_barras: string; // '' hasta que se cargue la lista real con códigos
  categoria: string; // ej. "Bebidas", "Frescos" — '' si todavía no se categorizó
  visible: boolean; // false = insumo de reemplazo/no usado; no aparece al cargar un stock
  tipoSuelto?: TipoSuelto; // undefined = "suelto" en unidades sueltas normales (ver TipoSuelto)
  equivalenciaKg?: number; // solo si tipoSuelto es gramos o kg: kg que pesa 1 paquete/bolsa completa, para convertir el suelto a paquetes
  info?: string; // aclaración para el que carga el stock (ej. "contar solo las cerradas"); se muestra con el ícono ⓘ al lado del insumo
  /** @deprecated usar `tipoSuelto: 'gramos'`. Se sigue leyendo en catálogos viejos que todavía no se reimportaron. */
  sueltoEnGramos?: boolean;
}

/** Línea de un stock: un insumo del catálogo con la cantidad contada. */
export interface ItemStock {
  producto_id: string;
  nombre: string;
  nombre_display: string;
  unidad: string;
  equivalencia: number;
  categoria: string;
  tipoSuelto?: TipoSuelto;
  equivalenciaKg?: number;
  info?: string;
  /** @deprecated usar `tipoSuelto: 'gramos'`. */
  sueltoEnGramos?: boolean;
  cantidad: number | null; // unidades/paquetes completos (ej. 2 cajas; en Barriles = barriles cerrados)
  suelto: number | null; // sueltos fuera de un paquete completo (ej. 176 unidades; en Barriles = barriles pinchados; si tipoSuelto, en gramos o kg según corresponda)
}

/** Nombre a mostrarle al usuario: el alias si existe, si no el nombre técnico. */
export function nombreVisible(item: { nombre: string; nombre_display: string }): string {
  return item.nombre_display?.trim() || item.nombre;
}

/** Un "stock" = un conteo completo de un tipo (ej. "Bebidas", o "General" = todos los insumos). */
export interface Stock {
  id: string;
  fecha_hora: string; // ISO string
  sucursal: string;
  encargado: string;
  tipo: string; // ej. "Bebidas", "Frescos", "General" — TIPO_GENERAL en stocks viejos sin este campo
  items: ItemStock[];
  origen?: 'vivo'; // presente solo si este stock se cerró desde una sesión de "Stock en vivo"
  movimientos?: MovimientoEnVivo[]; // historial de entradas/consumos/desperdicios que llevaron al total final (solo origen 'vivo')
  avisosIgnorados?: AvisoIgnorado[]; // avisos del chequeo que quien cargó marcó como "Está bien así"
}

/** Aviso del chequeo de revisión que se dejó pasar a propósito; queda guardado para auditar. */
export interface AvisoIgnorado {
  producto_id: string;
  codigo: string;
  mensaje: string;
}

export interface Perfil {
  nombre: string;
  sucursal: string;
}

/** Stock armado por el usuario con una lista específica de insumos (ej. "Stock LDT jueves"). */
export interface StockPersonalizado {
  id: string;
  nombre: string;
  productoIds: string[];
}

/** Motivo de un movimiento en "Stock en vivo": entrada suma, consumo/desperdicio restan. */
export type TipoMovimientoEnVivo = 'entrada' | 'consumo' | 'desperdicio';

/** Registro individual de un ajuste sobre un insumo dentro de una sesión de Stock en vivo. */
export interface MovimientoEnVivo {
  id: string;
  producto_id: string;
  tipo: TipoMovimientoEnVivo;
  cantidad: number; // siempre positivo; el signo lo define `tipo`
  nota: string;
  fecha_hora: string; // ISO string
}

/** Insumo dentro de una sesión de Stock en vivo, con su total inicial y el total corriente. */
export interface ItemEnVivo {
  producto_id: string;
  nombre: string;
  nombre_display: string;
  unidad: string;
  categoria: string;
  unidadTotal?: string; // en qué se expresan cantidadBase/cantidadActual (ver unidadDelTotal); sesiones viejas no lo traen
  cantidadBase: number; // total al momento de elegir el stock de partida
  cantidadActual: number; // cantidadBase + entradas - consumos - desperdicios
}

/**
 * Sesión activa de "Stock en vivo": parte de un stock ya finalizado del
 * historial como punto de partida, y va acumulando movimientos (entradas,
 * consumos, desperdicios) que se reflejan al instante en `cantidadActual`.
 */
export interface StockEnVivo {
  id: string;
  stockOrigenId: string;
  stockOrigenFecha: string;
  tipo: string;
  sucursal: string;
  encargado: string;
  inicio: string; // ISO string
  items: ItemEnVivo[];
  movimientos: MovimientoEnVivo[];
}

/**
 * Cantidad lista para mostrar: redondeada a 2 decimales y sin separador de
 * miles (con separador, 1800 se vería "1,800", que acá se lee como 1,8).
 */
export function formatearCantidad(valor: number | null | undefined): string {
  if (valor === null || valor === undefined || isNaN(valor)) return '—';
  return String(Math.round(valor * 100) / 100);
}

type ConTipoSuelto = Pick<ItemStock, 'tipoSuelto' | 'sueltoEnGramos'>;

/** true si el "suelto" de este item se carga en gramos, incluye catálogos viejos con el flag `sueltoEnGramos`. */
export function esSueltoEnGramos(item: ConTipoSuelto): boolean {
  return item.tipoSuelto === 'gramos' || item.sueltoEnGramos === true;
}

/** true si el "suelto" de este item se carga directamente en kilos (ej. Maizena: bolsas + kg sueltos). */
export function esSueltoEnKg(item: ConTipoSuelto): boolean {
  return item.tipoSuelto === 'kg';
}

/**
 * true si el insumo entero se cuenta en gramos (unidad GRAMOS/GR/G, ej. Lomo:
 * se pesa todo y se carga 1296). Distinto de esSueltoEnGramos, donde solo lo
 * abierto va en gramos y lo cerrado en bolsas.
 */
export function esUnidadGramos(item: { unidad: string }): boolean {
  return ['G', 'GR', 'GRS', 'GRAMO', 'GRAMOS'].includes((item.unidad ?? '').trim().toUpperCase());
}

/**
 * El catálogo con la visibilidad de una "vista de prueba" (ver VistaCatalogoService):
 * solo cambia `visible`, nunca el resto del insumo ni el orden.
 */
export function aplicarVista(catalogo: ItemCatalogo[], ids: Set<string>): ItemCatalogo[] {
  return catalogo.map((item) => (item.visible === ids.has(item.id) ? item : { ...item, visible: ids.has(item.id) }));
}

/** true si el "suelto" es una fracción de la unidad mayor (ej. Aluminio: 0,50 = medio rollo). */
export function esSueltoEnFraccion(item: ConTipoSuelto): boolean {
  return item.tipoSuelto === 'fraccion';
}

/**
 * En qué unidad queda expresado calcularTotalItem: en la unidad mayor si el suelto se
 * convierte a paquetes (gramos, kg, fracción), si todo va en KG o si no hay equivalencia;
 * si hay equivalencia (ej. 1 CAJA = 180), el total está en unidades sueltas.
 */
export function unidadDelTotal(item: ItemStock): string {
  const enUnidadMayor =
    esSueltoEnGramos(item) || esSueltoEnKg(item) || esSueltoEnFraccion(item) || item.unidad === 'KG' || item.equivalencia <= 1;
  return enUnidadMayor ? item.unidad || 'unidades' : 'unidades';
}

/**
 * Total real de un item: paquetes completos convertidos a unidades sueltas, más lo suelto.
 * Si el suelto se carga en gramos o en kg (`tipoSuelto`), el total se expresa en paquetes
 * equivalentes usando `equivalenciaKg` (kg que pesa 1 paquete) para la conversión, ej. 33
 * bolsas + 1500g con equivalenciaKg 3 = 33.5 bolsas; o 1 bolsa + 5kg con equivalenciaKg 10 =
 * 1.5 bolsas si el suelto ya viene en kg.
 * Si el suelto es una fracción (0,50 = media unidad) o la unidad es "KG" (y no hay tipoSuelto),
 * cantidad y suelto ya están en la misma unidad: se suman directo, sin multiplicar por equivalencia.
 */
export function calcularTotalItem(item: ItemStock): number | null {
  if (item.cantidad === null && item.suelto === null) return null;

  if (esSueltoEnGramos(item) || esSueltoEnKg(item)) {
    const sueltoEnKg = esSueltoEnGramos(item) ? (item.suelto ?? 0) / 1000 : item.suelto ?? 0;
    // Si el catálogo activo no tiene equivalenciaKg cargado (ej. quedó un catálogo importado
    // antes de que existiera esta columna), no hay que perder el suelto: se usa 1kg de
    // respaldo en vez de descartarlo silenciosamente.
    return (item.cantidad ?? 0) + sueltoEnKg / (item.equivalenciaKg || 1);
  }
  if (esSueltoEnFraccion(item) || item.unidad === 'KG') {
    return (item.cantidad ?? 0) + (item.suelto ?? 0);
  }
  return (item.cantidad ?? 0) * item.equivalencia + (item.suelto ?? 0);
}
