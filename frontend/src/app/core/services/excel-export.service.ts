import { Injectable } from '@angular/core';
import * as XLSX from 'xlsx';
import { Capacitor } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { calcularTotalItem, ItemCatalogo, ItemStock, Stock, TIPO_GENERAL, TipoSuelto } from '../models/producto.model';
import { isoLocal } from '../../shared/fechas';

const ETIQUETAS_TIPO_SUELTO: Record<TipoSuelto, string> = { gramos: 'Gramos', kg: 'Kilos', fraccion: 'Fracción' };

/** Saca el ruido de la coma flotante (1 + 930/2500 = 1.3719999999999999 → 1.372). */
function redondear(valor: number | null): number | null {
  return valor === null ? null : Math.round(valor * 1e6) / 1e6;
}

/**
 * Exportacion/importacion de "stocks" con SheetJS. Es el unico medio de
 * transporte de datos entre el telefono del encargado (que guarda todo en su
 * almacenamiento local) y la PC de administracion.
 *
 * Dentro del APK (WebView de Capacitor) la descarga clasica de blobs no
 * funciona como en un navegador, asi que el archivo se escribe con
 * @capacitor/filesystem y se abre el selector nativo de "Compartir"
 * (@capacitor/share) para mandarlo por WhatsApp/mail/Drive. En el navegador
 * (modo desarrollo con `npm start`) se usa la descarga normal de SheetJS.
 */
@Injectable({ providedIn: 'root' })
export class ExcelExportService {
  /**
   * Exporta un stock. Además de lo que se lee (cantidad, sueltos, total) lleva
   * TipoSuelto, EquivalenciaKg e IdInsumo: sin ellos, al importarlo en otro
   * teléfono no se puede recalcular bien el total (ej. los gramos de Papas).
   */
  async exportarStock(stock: Stock): Promise<void> {
    const filas: (string | number)[][] = [
      ['Sucursal', stock.sucursal],
      ['Encargado', stock.encargado],
      ['Tipo', stock.tipo || TIPO_GENERAL],
      ['Fecha y Hora', isoLocal(stock.fecha_hora)],
      [],
      ['Insumo', 'NombreMostrado', 'Unidad', 'Equivalencia', 'TipoSuelto', 'EquivalenciaKg', 'Cantidad', 'Sueltos', 'Total', 'IdInsumo'],
      ...stock.items.map((item) => [
        item.nombre,
        item.nombre_display,
        item.unidad,
        item.equivalencia,
        this.etiquetaTipoSuelto(item),
        item.equivalenciaKg ?? '',
        item.cantidad ?? '',
        item.suelto ?? '',
        redondear(calcularTotalItem(item)) ?? '',
        item.producto_id,
      ]),
    ];

    const hoja = XLSX.utils.aoa_to_sheet(filas);
    hoja['!cols'] = [{ wch: 42 }, { wch: 24 }, { wch: 12 }, { wch: 12 }, { wch: 12 }, { wch: 14 }, { wch: 10 }, { wch: 10 }, { wch: 10 }, { wch: 30 }];

    const libro = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(libro, hoja, 'Stock');

    await this.guardarYCompartir(libro, `${this.nombreArchivoStock(stock)}.xlsx`);
  }

  /**
   * Lee un .xlsx exportado por `exportarStock` y lo reconstruye como Stock.
   * Los excels viejos no traen TipoSuelto/EquivalenciaKg/IdInsumo: en ese caso
   * se completan buscando el insumo (por nombre) en el catálogo de este teléfono.
   */
  async importarStock(archivo: File, catalogo: ItemCatalogo[] = []): Promise<Stock> {
    const buffer = await archivo.arrayBuffer();
    const libro = XLSX.read(buffer, { type: 'array' });
    const hoja = libro.Sheets[libro.SheetNames[0]];
    const filas: unknown[][] = XLSX.utils.sheet_to_json(hoja, { header: 1 });

    let sucursal = '';
    let encargado = '';
    let tipo = '';
    let fechaHora = '';
    let indiceHeader = -1;
    let encabezados: unknown[] = [];

    filas.forEach((fila, indice) => {
      const clave = String(fila?.[0] ?? '');
      const valor = String(fila?.[1] ?? '');
      if (clave === 'Sucursal') sucursal = valor;
      if (clave === 'Encargado') encargado = valor;
      if (clave === 'Tipo') tipo = valor;
      if (clave === 'Fecha y Hora') fechaHora = valor;
      if (clave === 'Insumo') {
        indiceHeader = indice;
        encabezados = fila;
      }
    });

    // Busca cada columna por nombre en la fila de encabezado, para que también
    // funcione con excels viejos que no tenían "NombreMostrado".
    const indiceColumna = (nombre: string): number => encabezados.findIndex((h) => String(h ?? '') === nombre);
    const iInsumo = Math.max(indiceColumna('Insumo'), 0);
    const iNombreMostrado = indiceColumna('NombreMostrado');
    const iUnidad = indiceColumna('Unidad');
    const iEquivalencia = indiceColumna('Equivalencia');
    const iCantidad = indiceColumna('Cantidad');
    const iSueltos = indiceColumna('Sueltos');
    const iTipoSuelto = indiceColumna('TipoSuelto');
    const iEquivalenciaKg = indiceColumna('EquivalenciaKg');
    const iIdInsumo = indiceColumna('IdInsumo');

    // Celda vacía (o fila corta, que SheetJS deja sin completar) = sin dato.
    const texto = (fila: unknown[], i: number): string => (i >= 0 ? String(fila[i] ?? '').trim() : '');
    const numero = (fila: unknown[], i: number): number | null => {
      const valor = texto(fila, i);
      if (!valor) return null;
      const n = Number(valor.replace(',', '.'));
      return isNaN(n) ? null : n;
    };

    const porId = new Map(catalogo.map((p) => [p.id, p]));
    const porNombre = new Map(catalogo.map((p) => [this.normalizar(p.nombre), p]));

    const filasItems = indiceHeader >= 0 ? filas.slice(indiceHeader + 1) : [];
    const items: ItemStock[] = filasItems
      .filter((fila) => fila && fila[iInsumo])
      .map((fila, indice) => {
        const nombre = texto(fila, iInsumo);
        const enCatalogo = porId.get(texto(fila, iIdInsumo)) ?? porNombre.get(this.normalizar(nombre));
        const equivalencia = numero(fila, iEquivalencia);
        // Si el archivo trae la columna, manda el archivo (es lo que se contó); si no, el catálogo.
        const tipoSuelto =
          iTipoSuelto >= 0
            ? this.leerTipoSuelto(texto(fila, iTipoSuelto))
            : enCatalogo?.tipoSuelto ?? (enCatalogo?.sueltoEnGramos ? 'gramos' : undefined);
        const equivalenciaKg = iEquivalenciaKg >= 0 ? numero(fila, iEquivalenciaKg) ?? undefined : enCatalogo?.equivalenciaKg;
        return {
          producto_id: texto(fila, iIdInsumo) || enCatalogo?.id || `importado-${indice}`,
          nombre,
          nombre_display: iNombreMostrado >= 0 ? texto(fila, iNombreMostrado) : enCatalogo?.nombre_display ?? '',
          categoria: enCatalogo?.categoria ?? '',
          unidad: iUnidad >= 0 ? texto(fila, iUnidad) : enCatalogo?.unidad ?? '',
          equivalencia: equivalencia && equivalencia > 0 ? equivalencia : enCatalogo?.equivalencia ?? 1,
          tipoSuelto,
          equivalenciaKg: equivalenciaKg && equivalenciaKg > 0 ? equivalenciaKg : undefined,
          info: enCatalogo?.info,
          cantidad: numero(fila, iCantidad),
          suelto: numero(fila, iSueltos),
        };
      });

    // Los Excel nuevos traen la hora local con desfase (isoLocal): adentro todo va en UTC,
    // porque la app ordena y compara las fechas como texto.
    const fechaLeida = new Date(fechaHora);
    return {
      id: crypto.randomUUID(),
      fecha_hora: !fechaHora ? new Date().toISOString() : isNaN(fechaLeida.getTime()) ? fechaHora : fechaLeida.toISOString(),
      sucursal: sucursal || 'Sin dato',
      encargado: encargado || 'Sin dato',
      tipo: tipo || TIPO_GENERAL,
      items,
    };
  }

  /** Combina varios stocks en un unico Excel plano (una fila por insumo), para la PC. */
  async exportarConsolidado(stocks: Stock[], nombreArchivo = 'stocks_consolidado.xlsx'): Promise<void> {
    const filas = stocks.flatMap((stock) =>
      stock.items.map((item) => ({
        'Fecha y Hora': isoLocal(stock.fecha_hora),
        Sucursal: stock.sucursal,
        Encargado: stock.encargado,
        Tipo: stock.tipo || TIPO_GENERAL,
        Insumo: item.nombre,
        NombreMostrado: item.nombre_display,
        Unidad: item.unidad,
        Equivalencia: item.equivalencia,
        Cantidad: item.cantidad ?? '',
        Sueltos: item.suelto ?? '',
        Total: redondear(calcularTotalItem(item)) ?? '',
      }))
    );

    const hoja = XLSX.utils.json_to_sheet(filas);
    hoja['!cols'] = [
      { wch: 20 },
      { wch: 18 },
      { wch: 20 },
      { wch: 14 },
      { wch: 34 },
      { wch: 24 },
      { wch: 10 },
      { wch: 12 },
      { wch: 10 },
      { wch: 10 },
      { wch: 10 },
    ];

    const libro = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(libro, hoja, 'Consolidado');
    await this.guardarYCompartir(libro, nombreArchivo);
  }

  private async guardarYCompartir(libro: XLSX.WorkBook, nombreArchivo: string): Promise<void> {
    if (!Capacitor.isNativePlatform()) {
      // Navegador (npm start): descarga clasica.
      XLSX.writeFile(libro, nombreArchivo);
      return;
    }

    // APK: se escribe el archivo en cache y se abre el selector nativo de "Compartir".
    const base64 = XLSX.write(libro, { type: 'base64', bookType: 'xlsx' });
    const resultado = await Filesystem.writeFile({
      path: nombreArchivo,
      data: base64,
      directory: Directory.Cache,
    });

    await Share.share({
      title: nombreArchivo,
      url: resultado.uri,
    });
  }

  // ---- Catálogo de insumos ----

  /** Exporta el catálogo activo a un .xlsx editable, para modificarlo y volver a importarlo. */
  async exportarCatalogo(catalogo: ItemCatalogo[]): Promise<void> {
    const filas = catalogo.map((item) => ({
      Insumo: item.nombre,
      NombreMostrado: item.nombre_display,
      Unidad: item.unidad,
      Equivalencia: item.equivalencia,
      CodigoBarras: item.codigo_barras,
      Categoria: item.categoria,
      Visible: item.visible ? 'Si' : 'No',
      TipoSuelto: this.etiquetaTipoSuelto(item),
      EquivalenciaKg: item.equivalenciaKg ?? '',
      Informacion: item.info ?? '',
    }));

    const hoja = XLSX.utils.json_to_sheet(filas);
    hoja['!cols'] = [{ wch: 42 }, { wch: 24 }, { wch: 12 }, { wch: 12 }, { wch: 16 }, { wch: 16 }, { wch: 10 }, { wch: 14 }, { wch: 14 }, { wch: 50 }];

    const libro = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(libro, hoja, 'Catalogo');
    await this.guardarYCompartir(libro, 'catalogo_insumos.xlsx');
  }

  /**
   * Lee un .xlsx o .csv con columnas Insumo/Unidad/Equivalencia/CodigoBarras
   * (nombres de columna flexibles, no distingue mayúsculas/acentos) y arma
   * el catálogo. Genera los `id` a partir del nombre, igual que se hizo a
   * mano en catalogo-insumos.ts.
   */
  async importarCatalogo(archivo: File): Promise<ItemCatalogo[]> {
    const buffer = await archivo.arrayBuffer();
    const libro = XLSX.read(buffer, { type: 'array' });
    const hoja = libro.Sheets[libro.SheetNames[0]];
    const filas: Record<string, unknown>[] = XLSX.utils.sheet_to_json(hoja, { defval: '' });

    if (!filas.length) {
      throw new Error('El archivo no tiene filas de datos.');
    }

    const idsUsados = new Set<string>();
    const catalogo: ItemCatalogo[] = filas
      .map((fila): ItemCatalogo | null => {
        const nombre = this.obtenerColumna(fila, ['insumo', 'nombre', 'producto']);
        if (!nombre) return null;

        const unidad = this.obtenerColumna(fila, ['unidad']);
        const equivalenciaTexto = this.obtenerColumna(fila, ['equivalencia']);
        const equivalencia = equivalenciaTexto ? Number(equivalenciaTexto.replace(',', '.')) : 1;
        const codigoBarras = this.obtenerColumna(fila, ['codigobarras', 'codigodebarras', 'codigo', 'ean']);
        const categoria = this.obtenerColumna(fila, ['categoria', 'tipo', 'tipodestock']);
        const nombreDisplay = this.obtenerColumna(fila, ['nombremostrado', 'alias', 'nombrecorto', 'nombredisplay']);
        const visibleTexto = this.obtenerColumna(fila, ['visible']).toLowerCase();
        const visible = !['no', 'false', '0', 'oculto'].includes(visibleTexto);

        // TipoSuelto (Unidades/Gramos/Kilos/Fracción) es la columna nueva; si el archivo es viejo y
        // todavía trae "SueltoEnGramos" (Si/No), se lee igual para no perder catálogos ya armados.
        const tipoSueltoTexto = this.obtenerColumna(fila, ['tiposuelto', 'unidadmenor', 'sueltoen']);
        let tipoSuelto = this.leerTipoSuelto(tipoSueltoTexto);
        if (!tipoSueltoTexto) {
          const sueltoEnGramosTexto = this.obtenerColumna(fila, ['sueltoengramos', 'sueltosengramos', 'gramos']).toLowerCase();
          if (['si', 'sí', 'true', '1'].includes(sueltoEnGramosTexto)) tipoSuelto = 'gramos';
        }

        const equivalenciaKgTexto = this.obtenerColumna(fila, ['equivalenciakg', 'equivalenciaenkg', 'kgporbolsa', 'pesobolsakg']);
        const equivalenciaKg = equivalenciaKgTexto ? Number(equivalenciaKgTexto.replace(',', '.')) : undefined;
        const info = this.obtenerColumna(fila, ['informacion', 'info', 'aclaracion', 'observaciones', 'notas', 'descripcion']);

        let id = this.generarSlug(nombre);
        let sufijo = 2;
        while (idsUsados.has(id)) {
          id = `${this.generarSlug(nombre)}-${sufijo++}`;
        }
        idsUsados.add(id);

        return {
          id,
          nombre,
          nombre_display: nombreDisplay,
          unidad,
          equivalencia: !equivalencia || isNaN(equivalencia) || equivalencia <= 0 ? 1 : equivalencia,
          codigo_barras: codigoBarras,
          categoria,
          visible,
          tipoSuelto,
          equivalenciaKg: equivalenciaKg && !isNaN(equivalenciaKg) && equivalenciaKg > 0 ? equivalenciaKg : undefined,
          info: info || undefined,
        };
      })
      .filter((item): item is ItemCatalogo => item !== null);

    if (!catalogo.length) {
      throw new Error('No se encontró ninguna columna "Insumo" con datos válidos.');
    }

    return catalogo;
  }

  /**
   * Nombre del archivo exportado: ControlDeStock_Encargado_Tipo_D.M.AAAA
   * (ej. ControlDeStock_Juan_Centro_General_2.8.2026).
   */
  private nombreArchivoStock(stock: Stock): string {
    const limpiar = (texto: string) =>
      texto
        .trim()
        .replace(/\s+/g, '_')
        .replace(/[^a-zA-Z0-9_]/g, '');

    const encargado = limpiar(stock.encargado || 'Sin_dato');
    const tipo = limpiar(stock.tipo || TIPO_GENERAL);
    const fecha = new Date(stock.fecha_hora);
    const fechaTexto = `${fecha.getDate()}.${fecha.getMonth() + 1}.${fecha.getFullYear()}`;

    return `ControlDeStock_${encargado}_${tipo}_${fechaTexto}`;
  }

  /** Busca una columna por nombre, ignorando mayúsculas/acentos/espacios (ej. "Código de Barras" = "codigobarras"). */
  private obtenerColumna(fila: Record<string, unknown>, candidatos: string[]): string {
    const clave = Object.keys(fila).find((k) => candidatos.includes(this.normalizar(k)));
    return clave !== undefined ? String(fila[clave] ?? '').trim() : '';
  }

  /** Minúsculas, sin acentos ni símbolos: "Fracción" = "fraccion". */
  private normalizar(texto: string): string {
    return texto
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '');
  }

  /** Texto de la columna TipoSuelto → valor interno. "Unidades" o vacío = sin tipo especial. */
  private leerTipoSuelto(texto: string): TipoSuelto | undefined {
    const t = this.normalizar(texto);
    if (['gramos', 'gr', 'g'].includes(t)) return 'gramos';
    if (['kilos', 'kg', 'kilogramos', 'kilo'].includes(t)) return 'kg';
    if (['fraccion', 'fracciones'].includes(t)) return 'fraccion';
    return undefined;
  }

  private etiquetaTipoSuelto(item: Pick<ItemStock, 'tipoSuelto' | 'sueltoEnGramos'>): string {
    if (item.tipoSuelto) return ETIQUETAS_TIPO_SUELTO[item.tipoSuelto];
    return item.sueltoEnGramos ? ETIQUETAS_TIPO_SUELTO.gramos : 'Unidades';
  }

  private generarSlug(texto: string): string {
    const slug = texto
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');
    return slug || 'insumo';
  }
}
