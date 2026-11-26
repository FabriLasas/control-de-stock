import { inject, Injectable, signal } from '@angular/core';
import {
  calcularTotalItem,
  ItemStock,
  MovimientoEnVivo,
  Stock,
  StockEnVivo,
  TipoMovimientoEnVivo,
  unidadDelTotal,
} from '../models/producto.model';
import { LocalStockService } from './local-stock.service';

const CLAVE_STOCK_EN_VIVO = 'stock_app_stock_en_vivo';

/**
 * Sesión de "Stock en vivo": arranca de un stock ya finalizado del historial
 * (como punto de partida) y va acumulando movimientos (entradas, consumos,
 * desperdicios) que se reflejan al instante en el total de cada insumo. Vive
 * en su propia clave de localStorage, separada de los stocks "cerrados".
 */
@Injectable({ providedIn: 'root' })
export class StockEnVivoService {
  private localStock = inject(LocalStockService);

  private sesionSignal = signal<StockEnVivo | null>(this.leer());
  readonly sesion = this.sesionSignal.asReadonly();

  /** Arranca (o reemplaza) la sesión en vivo a partir de un stock ya finalizado. */
  iniciarDesdeStock(stockOrigen: Stock): StockEnVivo {
    const perfil = this.localStock.obtenerPerfil();
    const sesion: StockEnVivo = {
      id: crypto.randomUUID(),
      stockOrigenId: stockOrigen.id,
      stockOrigenFecha: stockOrigen.fecha_hora,
      tipo: stockOrigen.tipo,
      sucursal: stockOrigen.sucursal,
      encargado: perfil?.nombre ?? stockOrigen.encargado,
      inicio: new Date().toISOString(),
      items: stockOrigen.items.map((item) => {
        const total = calcularTotalItem(item) ?? 0;
        return {
          producto_id: item.producto_id,
          nombre: item.nombre,
          nombre_display: item.nombre_display,
          unidad: item.unidad,
          unidadTotal: unidadDelTotal(item),
          categoria: item.categoria,
          cantidadBase: total,
          cantidadActual: total,
        };
      }),
      movimientos: [],
    };
    this.guardar(sesion);
    return sesion;
  }

  /**
   * Aplica un movimiento sobre un insumo de la sesión activa: entrada suma,
   * consumo/desperdicio restan. Una salida mayor a lo que hay se rechaza
   * (devuelve false): recortarla a 0 dejaría el registro de movimientos
   * diciendo algo distinto del total.
   */
  registrarMovimiento(producto_id: string, tipo: TipoMovimientoEnVivo, cantidad: number, nota: string): boolean {
    const sesion = this.sesionSignal();
    if (!sesion || !(cantidad > 0)) return false;

    const item = sesion.items.find((i) => i.producto_id === producto_id);
    if (!item) return false;

    const signo = tipo === 'entrada' ? 1 : -1;
    if (signo < 0 && cantidad > item.cantidadActual + 1e-9) return false;
    item.cantidadActual = Math.max(0, item.cantidadActual + signo * cantidad);

    const movimiento: MovimientoEnVivo = {
      id: crypto.randomUUID(),
      producto_id,
      tipo,
      cantidad,
      nota: nota.trim(),
      fecha_hora: new Date().toISOString(),
    };
    sesion.movimientos.unshift(movimiento);

    this.guardar({ ...sesion });
    return true;
  }

  /** Cierra la sesión en vivo sin guardar nada (no toca el historial: el stock de origen sigue intacto). */
  finalizarSesion(): void {
    localStorage.removeItem(CLAVE_STOCK_EN_VIVO);
    this.sesionSignal.set(null);
  }

  /**
   * Cierra la sesión en vivo guardando el resultado como un nuevo "stock" en
   * el historial (marcado con `origen: 'vivo'` para distinguirlo de un
   * conteo físico normal), junto con el registro de movimientos que llevó a
   * ese total. El stock de origen no se modifica.
   */
  finalizarEnHistorial(): Stock {
    const sesion = this.sesionSignal();
    if (!sesion) throw new Error('No hay una sesión de Stock en vivo activa');

    const items: ItemStock[] = sesion.items.map((item) => ({
      producto_id: item.producto_id,
      nombre: item.nombre,
      nombre_display: item.nombre_display,
      // El total en vivo está en la unidad de unidadDelTotal: si el insumo tiene
      // equivalencia (ej. 1 BOLSA = 8), son unidades sueltas, no bolsas. Con
      // equivalencia 1 hay que guardar ESA unidad, o "168 unidades" queda como "168 BOLSA".
      unidad: item.unidadTotal ?? item.unidad,
      equivalencia: 1,
      categoria: item.categoria,
      cantidad: null,
      suelto: item.cantidadActual,
    }));

    const nuevo = this.localStock.finalizarStock(items, sesion.tipo, {
      origen: 'vivo',
      movimientos: sesion.movimientos,
    });

    this.finalizarSesion();
    return nuevo;
  }

  private guardar(sesion: StockEnVivo): void {
    localStorage.setItem(CLAVE_STOCK_EN_VIVO, JSON.stringify(sesion));
    this.sesionSignal.set(sesion);
  }

  private leer(): StockEnVivo | null {
    const raw = localStorage.getItem(CLAVE_STOCK_EN_VIVO);
    if (!raw) return null;
    try {
      return JSON.parse(raw) as StockEnVivo;
    } catch {
      return null;
    }
  }
}
