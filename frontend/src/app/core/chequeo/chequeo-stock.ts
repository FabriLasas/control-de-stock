import {
  calcularTotalItem,
  esSueltoEnFraccion,
  esSueltoEnGramos,
  esSueltoEnKg,
  esUnidadGramos,
  formatearCantidad,
  ItemStock,
  nombreVisible,
  Stock,
} from '../models/producto.model';

/**
 * 'error': casi seguro es un error de tipeo (ej. 50 donde iba 0,50).
 * 'atipico': puede estar bien, pero conviene mirarlo (ej. un salto grande contra el stock anterior).
 */
export type NivelAviso = 'error' | 'atipico';

export interface SugerenciaChequeo {
  cantidad: number | null;
  suelto: number | null;
  texto: string; // texto del botón, ej. "Usar 0.5"
}

export interface AvisoChequeo {
  codigo: string;
  nivel: NivelAviso;
  producto_id: string;
  mensaje: string;
  sugerencia?: SugerenciaChequeo;
}

/**
 * Datos extra que algunas reglas necesitan. Hoy solo el stock anterior; cuando
 * existan consumos e ingresos (stock en vivo / base de datos) se suman acá, y
 * la regla de comparación puede descontarlos antes de decidir si algo es atípico.
 */
export interface ContextoChequeo {
  stockAnterior?: Stock | null;
}

/** Una regla mira un item ya cargado y devuelve 0 o más avisos. */
type Regla = (item: ItemStock, contexto: ContextoChequeo) => AvisoChequeo[];

const n = formatearCantidad;

const aviso = (item: ItemStock, codigo: string, nivel: NivelAviso, mensaje: string, sugerencia?: SugerenciaChequeo): AvisoChequeo => ({
  codigo,
  nivel,
  producto_id: item.producto_id,
  mensaje,
  sugerencia,
});

const redondear = (valor: number) => Math.round(valor * 1000) / 1000;

/** Unidad del catálogo en minúscula y en plural cuando corresponde (rollo → rollos, barril → barriles). */
function unidadPara(item: ItemStock, cantidad: number, porDefecto: string): string {
  const unidad = (item.unidad || porDefecto).toLowerCase();
  if (!unidad || cantidad === 1 || unidad.endsWith('s')) return unidad;
  return /[aeiouk]$/.test(unidad) ? `${unidad}s` : `${unidad}es`;
}

// ---- Reglas de forma: se pueden evaluar mientras se carga, sin historial ----

const reglaNegativos: Regla = (item) =>
  (item.cantidad ?? 0) < 0 || (item.suelto ?? 0) < 0 ? [aviso(item, 'negativo', 'error', 'Hay un valor negativo.')] : [];

/** Lo cerrado se cuenta en unidades enteras (salvo que la unidad sea KG; los gramos tienen su regla). */
const reglaCantidadEntera: Regla = (item) => {
  if (item.cantidad === null || item.unidad.toUpperCase() === 'KG' || esUnidadGramos(item) || Number.isInteger(item.cantidad)) return [];
  const unidad = unidadPara(item, 2, 'unidades');
  return [aviso(item, 'cantidad-decimal', 'error', `La cantidad de ${unidad} cerradas va en números enteros (hay ${n(item.cantidad)}).`)];
};

const reglaFraccion: Regla = (item) => {
  if (!esSueltoEnFraccion(item) || item.suelto === null || item.suelto < 1) return [];
  const unidad = unidadPara(item, 1, 'unidad');
  if (Number.isInteger(item.suelto) && item.suelto < 100) {
    const fraccion = item.suelto / 100;
    return [
      aviso(item, 'fraccion-entera', 'error', `El suelto va como fracción de ${unidad}. ¿Quisiste decir ${n(fraccion)}?`, {
        cantidad: item.cantidad,
        suelto: fraccion,
        texto: `Usar ${n(fraccion)}`,
      }),
    ];
  }
  return [aviso(item, 'fraccion-mayor-a-uno', 'error', `El suelto va como fracción de ${unidad}: tiene que ser menor a 1.`)];
};

/** Suelto que ya forma uno o más paquetes enteros: se sugiere pasarlo a la cantidad. */
function sugerirPaquetes(item: ItemStock, sueltoPorPaquete: number, codigo: string, describir: (paquetes: number, resto: number) => string): AvisoChequeo[] {
  const suelto = item.suelto ?? 0;
  if (sueltoPorPaquete <= 0 || suelto < sueltoPorPaquete) return [];
  const paquetes = Math.floor(suelto / sueltoPorPaquete);
  const resto = redondear(suelto - paquetes * sueltoPorPaquete);
  const cantidad = (item.cantidad ?? 0) + paquetes;
  return [
    aviso(item, codigo, 'error', describir(paquetes, resto), {
      cantidad,
      suelto: resto || null,
      texto: `Pasar a ${n(cantidad)} ${unidadPara(item, cantidad, 'unidades')}${resto ? ` + ${n(resto)}` : ''}`,
    }),
  ];
}

/**
 * Lo que se tipeó en un campo de gramos. Los gramos van sin punto ni coma: con
 * un separador, "1.500" se leería como 1,5 g y el total quedaría mil veces más
 * chico. Si hay separador no se adivina en silencio: se devuelve el problema y,
 * si se puede deducir, la corrección para que la elija quien carga.
 */
export interface LecturaGramos {
  valor: number | null; // null = vacío o con problema
  problema?: string;
  sugerido?: number; // gramos que probablemente quiso poner
}

export function leerGramos(texto: string | number | null | undefined): LecturaGramos {
  const t = String(texto ?? '').trim();
  if (!t) return { valor: null };
  if (/^\d+$/.test(t)) return { valor: Number(t) };
  if (!/^[\d.,\s]+$/.test(t)) return { valor: null, problema: 'Los gramos van solo con números.' };

  const problema = 'Los gramos van sin punto ni coma (ej. 1500, no 1.500).';
  // "1.500" / "12,500": separador de miles → son 1500 / 12500 g.
  if (/^\d{1,3}([.,]\d{3})+$/.test(t)) return { valor: null, problema, sugerido: Number(t.replace(/[.,]/g, '')) };
  // "1,5" / "0.75": casi seguro lo pensó en kilos → 1500 / 750 g.
  if (/^\d+[.,]\d{1,2}$/.test(t)) return { valor: null, problema, sugerido: Math.round(Number(t.replace(',', '.')) * 1000) };
  return { valor: null, problema };
}

const reglaGramos: Regla = (item) => {
  if (!esSueltoEnGramos(item) || item.suelto === null || item.suelto <= 0) return [];
  // Gramos con decimales (stocks importados de Excel o cargados antes de esta regla):
  // 1,5 g no se pesa; casi seguro eran 1500 g (o 1,5 kg).
  if (item.suelto >= 1 && !Number.isInteger(item.suelto)) {
    // 1,5 → 1500 g (separador mal puesto); 1500,5 ya es grande: solo se le saca el decimal.
    const gramos = item.suelto < 1000 ? Math.round(item.suelto * 1000) : Math.round(item.suelto);
    return [
      aviso(item, 'gramos-con-decimales', 'error', `Los gramos van sin punto ni coma: quedó ${n(item.suelto)} g. ¿Son ${n(gramos)} g?`, {
        cantidad: item.cantidad,
        suelto: gramos,
        texto: `Usar ${n(gramos)} g`,
      }),
    ];
  }
  if (item.suelto < 1) {
    const gramos = redondear(item.suelto * 1000);
    return [aviso(item, 'gramos-como-kg', 'error', `El suelto va en gramos. ¿Son ${n(gramos)} g?`, { cantidad: item.cantidad, suelto: gramos, texto: `Usar ${n(gramos)} g` })];
  }
  const gramosPorPaquete = (item.equivalenciaKg || 1) * 1000;
  return sugerirPaquetes(item, gramosPorPaquete, 'gramos-completan-paquete', (p, r) =>
    `${n(item.suelto)} g ya son ${n(p)} ${unidadPara(item, p, 'paquete')} de ${n(item.equivalenciaKg || 1)} kg${r ? ` + ${n(r)} g` : ''}.`
  );
};

/**
 * Insumos que se cuentan enteros en gramos (ej. Lomo: 1296). Menos de 50 casi
 * seguro se pensó en kilos (1,296 o 1.296 → 1296 g): sin este aviso el total
 * queda mil veces más chico y en las sumas de stock aparece 0,001296 kg.
 */
const MINIMO_GRAMOS = 50;

const reglaUnidadGramos: Regla = (item) => {
  if (!esUnidadGramos(item) || item.cantidad === null || item.cantidad <= 0) return [];
  if (item.cantidad < MINIMO_GRAMOS) {
    const gramos = Math.round(item.cantidad * 1000);
    return [
      aviso(item, 'gramos-como-kilos', 'error', `Va en gramos, sin punto ni coma: quedó ${n(item.cantidad)} g. ¿Son ${n(gramos)} g?`, {
        cantidad: gramos,
        suelto: item.suelto,
        texto: `Usar ${n(gramos)} g`,
      }),
    ];
  }
  if (!Number.isInteger(item.cantidad)) {
    const gramos = Math.round(item.cantidad);
    return [aviso(item, 'gramos-con-decimales', 'error', `Los gramos van sin punto ni coma. ¿Son ${n(gramos)} g?`, { cantidad: gramos, suelto: item.suelto, texto: `Usar ${n(gramos)} g` })];
  }
  return [];
};

const reglaKilos: Regla = (item) => {
  if (!esSueltoEnKg(item) || item.suelto === null || item.suelto <= 0) return [];
  const kgPorPaquete = item.equivalenciaKg || 1;
  // Un número muy grande en un campo de kilos casi seguro se cargó en gramos.
  if (item.suelto >= 100 && item.suelto / 1000 < kgPorPaquete) {
    const kilos = redondear(item.suelto / 1000);
    return [aviso(item, 'kg-como-gramos', 'error', `El suelto va en kilos. ¿Son ${n(kilos)} kg?`, { cantidad: item.cantidad, suelto: kilos, texto: `Usar ${n(kilos)} kg` })];
  }
  return sugerirPaquetes(item, kgPorPaquete, 'kg-completan-paquete', (p, r) =>
    `${n(item.suelto)} kg ya son ${n(p)} ${unidadPara(item, p, 'paquete')} de ${n(kgPorPaquete)} kg${r ? ` + ${n(r)} kg` : ''}.`
  );
};

/** Unidades sueltas que ya completan una caja/pack (ej. 200 medallones con cajas de 180). */
const reglaUnidades: Regla = (item) => {
  if (item.tipoSuelto || esSueltoEnGramos(item) || item.unidad.toUpperCase() === 'KG' || item.equivalencia <= 1) return [];
  return sugerirPaquetes(item, item.equivalencia, 'sueltos-completan-paquete', (p, r) =>
    `${n(item.suelto)} sueltos ya son ${n(p)} ${unidadPara(item, p, 'paquete')} (${n(item.equivalencia)} c/u)${r ? ` + ${n(r)}` : ''}.`
  );
};

// ---- Reglas con historial (necesitan contexto) ----

/**
 * Compara el total contra el stock anterior del mismo tipo. Queda desactivada
 * por defecto (Funciones adicionales → "Comparar con el stock anterior") hasta
 * que se registren consumos e ingresos: sin ellos, una compra grande o un día
 * de mucha venta se verían como errores.
 */
const FACTOR_ATIPICO = 3;

const reglaVariacion: Regla = (item, contexto) => {
  const anterior = contexto.stockAnterior?.items.find((i) => i.producto_id === item.producto_id);
  if (!anterior) return [];
  const antes = calcularTotalItem(anterior);
  const ahora = calcularTotalItem(item);
  if (antes === null || ahora === null || antes <= 0) return [];

  if (ahora === 0) {
    return [aviso(item, 'variacion-a-cero', 'atipico', `Quedó en 0 y el stock anterior tenía un total de ${n(antes)}.`)];
  }
  const cambio = ahora / antes;
  if (cambio < FACTOR_ATIPICO && cambio > 1 / FACTOR_ATIPICO) return [];
  const porcentaje = Math.round((cambio - 1) * 100);
  const sufijo = cambio >= 10 ? ' ¿Un cero de más?' : '';
  return [
    aviso(item, 'variacion-grande', 'atipico', `Total antes: ${n(antes)} · ahora: ${n(ahora)} (${porcentaje > 0 ? '+' : ''}${porcentaje}%).${sufijo}`),
  ];
};

const REGLAS_DE_FORMA: Regla[] = [reglaNegativos, reglaCantidadEntera, reglaFraccion, reglaGramos, reglaUnidadGramos, reglaKilos, reglaUnidades];

/** Chequeo de un solo insumo mientras se carga: solo reglas de forma. */
export function chequearItem(item: ItemStock): AvisoChequeo[] {
  if (item.cantidad === null && item.suelto === null) return [];
  return REGLAS_DE_FORMA.flatMap((regla) => regla(item, {}));
}

export interface ResultadoChequeo {
  avisos: AvisoChequeo[];
  sinCargar: ItemStock[];
}

/** Chequeo completo para la revisión final. Las reglas de historial corren solo si hay contexto. */
export function chequearStock(items: ItemStock[], contexto: ContextoChequeo = {}): ResultadoChequeo {
  const reglas = contexto.stockAnterior ? [...REGLAS_DE_FORMA, reglaVariacion] : REGLAS_DE_FORMA;
  const avisos: AvisoChequeo[] = [];
  const sinCargar: ItemStock[] = [];

  for (const item of items) {
    if (item.cantidad === null && item.suelto === null) {
      sinCargar.push(item);
      continue;
    }
    for (const regla of reglas) avisos.push(...regla(item, contexto));
  }
  // Primero los errores, después lo atípico; dentro de cada grupo, en el orden de la lista.
  avisos.sort((a, b) => (a.nivel === b.nivel ? 0 : a.nivel === 'error' ? -1 : 1));
  return { avisos, sinCargar };
}

/** Clave estable de un aviso, para recordar cuáles se marcaron como "Está bien así". */
export function claveAviso(aviso: Pick<AvisoChequeo, 'codigo' | 'producto_id'>): string {
  return `${aviso.codigo}:${aviso.producto_id}`;
}

/** Descripción corta del item para el encabezado de un aviso (ej. "Aluminio · 2 rollo + 50"). */
export function describirCarga(item: ItemStock): string {
  const partes: string[] = [];
  if (item.cantidad !== null) partes.push(`${n(item.cantidad)} ${unidadPara(item, item.cantidad, '')}`.trim());
  if (item.suelto !== null) {
    const sufijo = esSueltoEnGramos(item) ? ' g' : esSueltoEnKg(item) ? ' kg' : '';
    partes.push(`${n(item.suelto)}${sufijo}`);
  }
  return `${nombreVisible(item)} · ${partes.join(' + ') || 'sin cargar'}`;
}
