import { ItemCatalogo, nombreVisible, TipoSuelto } from '../models/producto.model';
import { errorDeDato } from './errores';

/**
 * Conversión entre el catálogo de la app (ItemCatalogo) y la tabla `insumos`
 * de la base central, con la revisión de datos antes de publicar. Sin
 * dependencias de Angular, para poder probarlo solo (scripts/probar-errores.ts).
 */

export interface FilaInsumo {
  empresa_id: string;
  id: string;
  nombre: string;
  nombre_display: string;
  unidad: string;
  equivalencia: number;
  codigo_barras: string;
  categoria: string;
  visible: boolean;
  tipo_suelto: TipoSuelto | null;
  equivalencia_kg: number | null;
  info: string;
  orden: number;
}

/** Columnas que se leen al descargar (las mismas que se publican, sin empresa). */
export const COLUMNAS_INSUMO =
  'id, nombre, nombre_display, unidad, equivalencia, codigo_barras, categoria, visible, tipo_suelto, equivalencia_kg, info, orden';

const TIPOS_SUELTO: TipoSuelto[] = ['gramos', 'kg', 'fraccion'];
const MAXIMO_NUMERO = 1e8; // numeric(12, 4)
const QUE_HACER = 'Corregilo en el Excel del catálogo y volvé a importarlo.';

function errorCatalogo(paso: string, mensaje: string) {
  return errorDeDato(paso, mensaje, QUE_HACER);
}

/** Revisa el catálogo entero y arma las filas para publicar; el error dice qué insumo y qué está mal. */
export function prepararCatalogo(catalogo: ItemCatalogo[], empresaId: string): FilaInsumo[] {
  const paso = 'Revisar el catálogo antes de publicarlo';
  if (!catalogo.length) throw errorCatalogo(paso, 'El catálogo está vacío: no se publica un catálogo sin insumos.');

  const vistos = new Map<string, string>(); // id → "nombre (fila N)"
  return catalogo.map((item, orden) => {
    const nombre = item?.nombre ? nombreVisible(item) : `fila ${orden + 2}`;
    if (!item?.id?.trim()) throw errorCatalogo(paso, `El insumo "${nombre}" no tiene IdInsumo.`);
    // Fila del Excel (la 1 es la de títulos): sirve para ubicarlo aunque dos insumos tengan el mismo nombre.
    const ubicado = `"${nombre}" (fila ${orden + 2} del Excel)`;
    if (vistos.has(item.id)) {
      throw errorCatalogo(paso, `${vistos.get(item.id)} y ${ubicado} tienen el mismo IdInsumo ("${item.id}"). Cada insumo tiene que tener uno distinto.`);
    }
    vistos.set(item.id, ubicado);
    if (!item.nombre?.trim()) throw errorCatalogo(paso, `El insumo "${item.id}" no tiene nombre.`);

    const equivalencia = numero(item.equivalencia, nombre, 'Equivalencia', paso) ?? 1;
    if (equivalencia <= 0) throw errorCatalogo(paso, `"${nombre}": la Equivalencia es ${equivalencia}; tiene que ser mayor a 0.`);
    const equivalenciaKg = numero(item.equivalenciaKg, nombre, 'EquivalenciaKg', paso);
    if (equivalenciaKg !== null && equivalenciaKg <= 0) {
      throw errorCatalogo(paso, `"${nombre}": la EquivalenciaKg es ${equivalenciaKg}; tiene que ser mayor a 0 (o quedar vacía).`);
    }
    const tipoSuelto = item.tipoSuelto ?? (item.sueltoEnGramos ? 'gramos' : null);
    if (tipoSuelto && !TIPOS_SUELTO.includes(tipoSuelto)) {
      throw errorCatalogo(paso, `"${nombre}": el TipoSuelto "${tipoSuelto}" no existe (puede ser Unidades, Gramos, Kilos o Fracción).`);
    }

    return {
      empresa_id: empresaId,
      id: item.id.trim(),
      nombre: item.nombre.trim(),
      nombre_display: item.nombre_display?.trim() ?? '',
      unidad: item.unidad ?? '',
      equivalencia,
      codigo_barras: item.codigo_barras ?? '',
      categoria: item.categoria ?? '',
      visible: item.visible !== false,
      tipo_suelto: tipoSuelto,
      equivalencia_kg: equivalenciaKg,
      info: item.info ?? '',
      orden,
    };
  });
}

/** Fila de la base → insumo de la app. */
export function aItemCatalogo(fila: Omit<FilaInsumo, 'empresa_id'>): ItemCatalogo {
  return {
    id: fila.id,
    nombre: fila.nombre,
    nombre_display: fila.nombre_display ?? '',
    unidad: fila.unidad ?? '',
    equivalencia: Number(fila.equivalencia),
    codigo_barras: fila.codigo_barras ?? '',
    categoria: fila.categoria ?? '',
    visible: fila.visible !== false,
    ...(fila.tipo_suelto ? { tipoSuelto: fila.tipo_suelto } : {}),
    ...(fila.equivalencia_kg !== null && fila.equivalencia_kg !== undefined ? { equivalenciaKg: Number(fila.equivalencia_kg) } : {}),
    ...(fila.info ? { info: fila.info } : {}),
  };
}

/** Resumen comparable de un catálogo: si dos firmas coinciden, no hay nada que actualizar en el teléfono. */
export function firmaCatalogo(catalogo: ItemCatalogo[]): string {
  return JSON.stringify(
    catalogo.map((i) => [
      i.id,
      i.nombre,
      i.nombre_display ?? '',
      i.unidad ?? '',
      Number(i.equivalencia),
      i.codigo_barras ?? '',
      i.categoria ?? '',
      i.visible !== false,
      i.tipoSuelto ?? (i.sueltoEnGramos ? 'gramos' : null),
      i.equivalenciaKg ?? null,
      i.info ?? '',
    ])
  );
}

function numero(valor: unknown, insumo: string, campo: string, paso: string): number | null {
  if (valor === null || valor === undefined || valor === '') return null;
  const n = typeof valor === 'number' ? valor : Number(String(valor).trim().replace(',', '.'));
  if (!isFinite(n)) throw errorCatalogo(paso, `"${insumo}": en ${campo} quedó "${String(valor)}", que no es un número.`);
  if (Math.abs(n) >= MAXIMO_NUMERO) throw errorCatalogo(paso, `"${insumo}": en ${campo} quedó ${n}, un número demasiado grande.`);
  return n;
}
