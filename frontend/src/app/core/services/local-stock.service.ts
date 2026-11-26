import { inject, Injectable, Injector } from '@angular/core';
import { Subject } from 'rxjs';
import { AvisoIgnorado, ItemCatalogo, ItemStock, MovimientoEnVivo, Perfil, Stock, StockPersonalizado, TIPO_GENERAL } from '../models/producto.model';
import { AlarmaStock } from '../models/alerta.model';
import { CATALOGO_INSUMOS } from '../data/catalogo-insumos';
import { AlertasService } from './alertas.service';
import { VistaCatalogoService } from './vista-catalogo.service';

const CLAVE_STOCKS = 'stock_app_stocks';
const CLAVE_PERFIL = 'stock_app_perfil';
const CLAVE_CATALOGO = 'stock_app_catalogo';
const CLAVE_CALENDARIO = 'stock_app_calendario';
const CLAVE_STOCKS_PERSONALIZADOS = 'stock_app_stocks_personalizados';

/** Ventana de tiempo (horas) en la que se puede corregir un stock ya finalizado. */
const HORAS_LIMITE_EDICION = 24;

/** Qué le pasó a un stock guardado; lo escucha SincronizacionService para subirlo a la base central. */
export interface CambioStock {
  stockId: string;
  tipo: 'nuevo' | 'editado' | 'eliminado';
}

/** Índice 0 = Domingo ... 6 = Sábado (igual que Date.getDay()). */
export const DIAS_SEMANA = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];

/**
 * Reemplaza al backend: el catalogo de insumos es fijo (CATALOGO_INSUMOS) y
 * cada "stock" (un conteo completo, con todos los insumos) vive en el
 * localStorage del propio telefono. Si hay una cuenta iniciada, además se
 * suben a la base central (SincronizacionService escucha `cambios`); si no,
 * la forma de llevarlos a otro dispositivo es el Excel (ExcelExportService).
 */
@Injectable({ providedIn: 'root' })
export class LocalStockService {
  readonly horasLimiteEdicion = HORAS_LIMITE_EDICION;
  readonly cambios = new Subject<CambioStock>();
  private alertas = inject(AlertasService);
  private injector = inject(Injector);

  /**
   * Catálogo para contar: el activo (central, importado o de fábrica) con la
   * "vista de prueba" del admin aplicada si la tiene prendida. Para publicar o
   * exportar el catálogo tal cual está se usa obtenerCatalogo().
   */
  get catalogo(): ItemCatalogo[] {
    // Por el injector y no en un campo: VistaCatalogoService depende de CuentaService, que depende de este.
    return this.injector.get(VistaCatalogoService).aplicar(this.obtenerCatalogo());
  }

  // ---- Perfil (nombre + sucursal del encargado de este telefono) ----

  obtenerPerfil(): Perfil | null {
    const raw = localStorage.getItem(CLAVE_PERFIL);
    return raw ? JSON.parse(raw) : null;
  }

  guardarPerfil(perfil: Perfil): void {
    localStorage.setItem(CLAVE_PERFIL, JSON.stringify(perfil));
  }

  // ---- Catálogo ----

  /**
   * Devuelve el catálogo activo de este teléfono. Por defecto (instalación
   * nueva, nada tocado todavía) arranca vacío, el catálogo de fábrica
   * (CATALOGO_INSUMOS) queda disponible como opción explícita en Ajustes →
   * Catálogo → "Restablecer al catálogo de fábrica", no se carga solo.
   */
  obtenerCatalogo(): ItemCatalogo[] {
    const raw = localStorage.getItem(CLAVE_CATALOGO);
    if (!raw) return [];
    try {
      const catalogo = JSON.parse(raw) as ItemCatalogo[];
      // Un array vacío es un estado válido (el usuario lo vació a propósito):
      // no hay que confundirlo con "no hay nada guardado" y reponer datos solo.
      return Array.isArray(catalogo) ? catalogo : [];
    } catch {
      return [];
    }
  }

  /** true si este teléfono ya tiene un catálogo guardado (importado, de fábrica, o vacío a propósito). */
  tieneCatalogoPersonalizado(): boolean {
    return localStorage.getItem(CLAVE_CATALOGO) !== null;
  }

  /** Reemplaza el catálogo activo por uno importado desde Excel/CSV (o vacío, o el de fábrica). */
  importarCatalogo(catalogo: ItemCatalogo[]): void {
    localStorage.setItem(CLAVE_CATALOGO, JSON.stringify(catalogo));
  }

  /** Carga el catálogo de fábrica (CATALOGO_INSUMOS) como catálogo activo. */
  restablecerCatalogoPorDefecto(): void {
    this.importarCatalogo(CATALOGO_INSUMOS);
  }

  /** Categorías presentes en el catálogo activo (ej. "Bebidas", "Frescos"), sin duplicados. */
  obtenerCategoriasDisponibles(): string[] {
    const categorias = new Set(this.catalogo.map((p) => p.categoria).filter((c) => !!c));
    return Array.from(categorias).sort();
  }

  /** "Tipos de stock" para elegir al empezar un conteo: General (todos) + categorías + stocks personalizados. */
  obtenerTiposDeStock(): string[] {
    return [
      TIPO_GENERAL,
      ...this.obtenerCategoriasDisponibles(),
      ...this.obtenerStocksPersonalizados().map((s) => s.nombre),
    ];
  }

  // ---- Stocks personalizados (ej. "Stock LDT jueves" con insumos específicos) ----

  obtenerStocksPersonalizados(): StockPersonalizado[] {
    const raw = localStorage.getItem(CLAVE_STOCKS_PERSONALIZADOS);
    if (!raw) return [];
    try {
      const stocks = JSON.parse(raw);
      return Array.isArray(stocks) ? stocks : [];
    } catch {
      return [];
    }
  }

  /** Crea o actualiza (por id) un stock personalizado. */
  guardarStockPersonalizado(stock: StockPersonalizado): void {
    const stocks = this.obtenerStocksPersonalizados();
    const indice = stocks.findIndex((s) => s.id === stock.id);
    if (indice >= 0) {
      stocks[indice] = stock;
    } else {
      stocks.push(stock);
    }
    localStorage.setItem(CLAVE_STOCKS_PERSONALIZADOS, JSON.stringify(stocks));
  }

  eliminarStockPersonalizado(id: string): void {
    const stocks = this.obtenerStocksPersonalizados().filter((s) => s.id !== id);
    localStorage.setItem(CLAVE_STOCKS_PERSONALIZADOS, JSON.stringify(stocks));
  }

  // ---- Calendario semanal de tipos de stock ----

  /** Calendario semanal: índice 0 (domingo) a 6 (sábado), valor = tipo sugerido ('' = sin sugerencia). */
  obtenerCalendario(): string[] {
    const raw = localStorage.getItem(CLAVE_CALENDARIO);
    if (!raw) return ['', '', '', '', '', '', ''];
    try {
      const calendario = JSON.parse(raw);
      return Array.isArray(calendario) && calendario.length === 7 ? calendario : ['', '', '', '', '', '', ''];
    } catch {
      return ['', '', '', '', '', '', ''];
    }
  }

  guardarCalendario(calendario: string[]): void {
    localStorage.setItem(CLAVE_CALENDARIO, JSON.stringify(calendario));
  }

  /** Tipo de stock sugerido para hoy según el calendario; General si ese día no tiene nada asignado. */
  tipoSugeridoHoy(): string {
    const dia = new Date().getDay();
    return this.obtenerCalendario()[dia] || TIPO_GENERAL;
  }

  /** Arma la lista de items vacíos para empezar un stock nuevo, filtrando por tipo si corresponde. */
  crearItemsVacios(tipo: string = TIPO_GENERAL): ItemStock[] {
    const visibles = this.catalogo.filter((p) => p.visible);
    let insumos: ItemCatalogo[];

    if (tipo === TIPO_GENERAL) {
      insumos = visibles;
    } else {
      const personalizado = this.obtenerStocksPersonalizados().find((s) => s.nombre === tipo);
      insumos = personalizado
        ? visibles.filter((p) => personalizado.productoIds.includes(p.id))
        : visibles.filter((p) => p.categoria === tipo);
    }
    return insumos.map((p) => ({
      producto_id: p.id,
      nombre: p.nombre,
      nombre_display: p.nombre_display,
      unidad: p.unidad,
      equivalencia: p.equivalencia,
      categoria: p.categoria,
      tipoSuelto: p.tipoSuelto,
      sueltoEnGramos: p.sueltoEnGramos,
      equivalenciaKg: p.equivalenciaKg,
      info: p.info,
      cantidad: null,
      suelto: null,
    }));
  }

  /** Busca en el catálogo un insumo por código de barras escaneado. */
  buscarPorCodigoBarras(codigo: string): ItemCatalogo | undefined {
    return this.catalogo.find((p) => p.codigo_barras && p.codigo_barras === codigo);
  }

  // ---- Stocks ----

  private leerStocks(): Stock[] {
    const raw = localStorage.getItem(CLAVE_STOCKS);
    return raw ? JSON.parse(raw) : [];
  }

  private guardarStocks(stocks: Stock[]): void {
    localStorage.setItem(CLAVE_STOCKS, JSON.stringify(stocks));
  }

  listarStocks(): Stock[] {
    return this.leerStocks();
  }

  /** Último stock del mismo tipo y sucursal (el más reciente primero), para comparar en la revisión. */
  ultimoStock(tipo: string, sucursal: string): Stock | null {
    return this.leerStocks().find((s) => (s.tipo || TIPO_GENERAL) === tipo && s.sucursal === sucursal) ?? null;
  }

  /** Elimina definitivamente un stock (propio o importado de otra sucursal). */
  eliminarStock(id: string): void {
    this.guardarStocks(this.leerStocks().filter((s) => s.id !== id));
    this.cambios.next({ stockId: id, tipo: 'eliminado' });
  }

  /** Cierra un conteo nuevo y lo guarda como un "stock". */
  finalizarStock(
    items: ItemStock[],
    tipo: string = TIPO_GENERAL,
    opciones?: { origen?: 'vivo'; movimientos?: MovimientoEnVivo[]; avisosIgnorados?: AvisoIgnorado[] }
  ): Stock {
    const perfil = this.obtenerPerfil();
    if (!perfil) throw new Error('No hay perfil configurado');

    const stocks = this.leerStocks();
    const nuevo: Stock = {
      id: crypto.randomUUID(),
      fecha_hora: new Date().toISOString(),
      sucursal: perfil.sucursal,
      encargado: perfil.nombre,
      tipo,
      items,
      ...(opciones?.origen ? { origen: opciones.origen } : {}),
      ...(opciones?.movimientos ? { movimientos: opciones.movimientos } : {}),
      ...(opciones?.avisosIgnorados?.length ? { avisosIgnorados: opciones.avisosIgnorados } : {}),
    };
    stocks.unshift(nuevo);
    this.guardarStocks(stocks);
    this.cambios.next({ stockId: nuevo.id, tipo: 'nuevo' });
    return nuevo;
  }

  /** Indica si un stock todavía está dentro de la ventana de edición. */
  puedeEditar(stock: Stock): boolean {
    const horas = (Date.now() - new Date(stock.fecha_hora).getTime()) / (1000 * 60 * 60);
    return horas <= HORAS_LIMITE_EDICION;
  }

  /** Corrige las cantidades de un stock ya finalizado, si sigue dentro del plazo permitido. */
  editarStock(stockId: string, items: ItemStock[]): Stock {
    const stocks = this.leerStocks();
    const stock = stocks.find((s) => s.id === stockId);
    if (!stock) throw new Error('Stock no encontrado');

    if (!this.puedeEditar(stock)) {
      throw new Error(`Ya no se puede editar: superó el plazo de ${HORAS_LIMITE_EDICION} horas.`);
    }

    stock.items = items;
    this.guardarStocks(stocks);
    this.cambios.next({ stockId, tipo: 'editado' });
    return stock;
  }

  // ---- Backup completo (perfil + stocks) ----

  /**
   * Vuelca todo lo guardado en este teléfono (perfil + stocks) a un JSON.
   * A diferencia del Excel por stock, esto permite recuperar el teléfono
   * completo si se desinstala la app o se resetea el dispositivo.
   */
  exportarBackup(): string {
    const backup = {
      version: 1,
      fecha_exportacion: new Date().toISOString(),
      perfil: this.obtenerPerfil(),
      stocks: this.leerStocks(),
      catalogo_personalizado: this.tieneCatalogoPersonalizado() ? this.obtenerCatalogo() : null,
      calendario: this.obtenerCalendario(),
      stocks_personalizados: this.obtenerStocksPersonalizados(),
      alarmas: this.alertas.obtenerAlarmas(),
    };
    return JSON.stringify(backup, null, 2);
  }

  /** Restaura un backup generado por `exportarBackup`, reemplazando lo que había en este teléfono. */
  async restaurarBackup(contenidoJson: string): Promise<{ perfil: Perfil | null; cantidadStocks: number }> {
    let backup: unknown;
    try {
      backup = JSON.parse(contenidoJson);
    } catch {
      throw new Error('El archivo no es un backup válido: el JSON está corrupto o incompleto.');
    }

    const datos = backup as {
      perfil?: Perfil | null;
      stocks?: unknown;
      catalogo_personalizado?: unknown;
      calendario?: unknown;
      stocks_personalizados?: unknown;
      alarmas?: unknown;
    };
    if (!datos || !Array.isArray(datos.stocks)) {
      throw new Error('El archivo no tiene el formato esperado de un backup de esta app.');
    }

    if (datos.perfil) this.guardarPerfil(datos.perfil);
    this.guardarStocks(datos.stocks as Stock[]);
    if (Array.isArray(datos.catalogo_personalizado) && datos.catalogo_personalizado.length) {
      this.importarCatalogo(datos.catalogo_personalizado as ItemCatalogo[]);
    }
    if (Array.isArray(datos.calendario) && datos.calendario.length === 7) {
      this.guardarCalendario(datos.calendario as string[]);
    }
    if (Array.isArray(datos.stocks_personalizados)) {
      localStorage.setItem(CLAVE_STOCKS_PERSONALIZADOS, JSON.stringify(datos.stocks_personalizados));
    }
    if (Array.isArray(datos.alarmas)) {
      await this.alertas.restaurarAlarmas(datos.alarmas as AlarmaStock[]);
    }

    return { perfil: datos.perfil ?? null, cantidadStocks: datos.stocks.length };
  }
}
