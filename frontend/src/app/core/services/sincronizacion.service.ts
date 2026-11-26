import { computed, effect, inject, Injectable, signal } from '@angular/core';
import { Stock, TIPO_GENERAL } from '../models/producto.model';
import { prepararItems, prepararMovimientos } from '../nube/validacion-stock';
import { ejecutar, supabase } from '../nube/supabase';
import { DetalleError, errorDeDato, ErrorNube, interpretarError } from '../nube/errores';
import { CuentaService } from './cuenta.service';
import { EmergenciaService } from './emergencia.service';
import { CambioStock, LocalStockService } from './local-stock.service';

interface Pendiente {
  stockId: string;
  accion: 'subir' | 'eliminar';
  version: number; // cambia con cada edición: si se edita mientras sube, no se saca de la cola
  error?: DetalleError; // último intento fallido, para mostrarlo (versiones viejas guardaban un string)
}

const CLAVE_PENDIENTES = 'stock_app_sync_pendientes';
const CLAVE_SUBIDOS = 'stock_app_sync_subidos';
const CLAVE_ULTIMA = 'stock_app_sync_ultima';
const REINTENTO_MS = 2 * 60 * 1000;

/**
 * Sube a la base central los stocks que se finalizan, editan o borran en este
 * teléfono, mientras haya una cuenta iniciada (ver CuentaService).
 *
 * Offline-first: cada cambio entra primero a una cola guardada en el teléfono
 * y se sube cuando hay señal (al instante, al volver la conexión, al volver a
 * la app, y cada 2 minutos mientras quede algo). Si se corta a mitad de
 * camino se reintenta entero: todas las escrituras son "upsert" por id, así
 * que repetirlas no duplica nada.
 *
 * Solo viaja lo que se cargó con la cuenta iniciada: los stocks de antes
 * quedan en el teléfono como estaban.
 */
@Injectable({ providedIn: 'root' })
export class SincronizacionService {
  private localStock = inject(LocalStockService);
  private cuenta = inject(CuentaService);
  private emergencia = inject(EmergenciaService);

  private cola = signal<Pendiente[]>(leerJson(CLAVE_PENDIENTES, []));
  private subidos = new Set<string>(leerJson<string[]>(CLAVE_SUBIDOS, []));

  readonly pendientes = computed(() => this.cola().length);
  readonly errores = computed(() => this.cola().filter((p) => p.error).map((p) => normalizarError(p.error)));
  /** Cambios que la base rechazó, con datos para que el usuario sepa de qué stock se trata. */
  readonly fallidos = computed(() =>
    this.cola()
      .filter((p) => p.error)
      .map((p) => {
        const stock = this.localStock.listarStocks().find((s) => s.id === p.stockId);
        return { stockId: p.stockId, error: normalizarError(p.error), accion: p.accion, stock: stock ?? null };
      })
  );
  readonly sincronizando = signal(false);
  readonly ultimaSincronizacion = signal<string | null>(localStorage.getItem(CLAVE_ULTIMA));
  readonly conectado = signal(navigator.onLine);

  constructor() {
    this.localStock.cambios.subscribe((cambio) => this.registrar(cambio));

    window.addEventListener('online', () => {
      this.conectado.set(true);
      void this.procesar();
    });
    window.addEventListener('offline', () => this.conectado.set(false));
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') void this.procesar();
    });
    setInterval(() => void this.procesar(), REINTENTO_MS);

    // Al iniciar sesión, al abrir la app ya logueado o al terminar el modo emergencia, se vacía lo pendiente.
    // (setTimeout: procesar escribe signals, y eso no se puede hacer dentro de un effect.)
    effect(() => {
      if (this.cuenta.usuario() && !this.emergencia.activo()) setTimeout(() => void this.procesar());
    });
  }

  /** ¿Este stock ya está en la base central? (para mostrarlo en el historial) */
  estaSubido(stockId: string): boolean {
    return this.subidos.has(stockId) && !this.cola().some((p) => p.stockId === stockId);
  }

  /** ¿Este stock está esperando para subir? */
  estaPendiente(stockId: string): boolean {
    return this.cola().some((p) => p.stockId === stockId && p.accion === 'subir');
  }

  /**
   * Saca un cambio que la base rechaza (ej. una sucursal que ya no existe):
   * si no, se reintentaría para siempre. El stock sigue guardado en el teléfono.
   */
  descartar(stockId: string): void {
    this.guardarCola(this.cola().filter((p) => p.stockId !== stockId));
  }

  /** Al cerrar sesión lo pendiente se descarta: no debe subirse a nombre de la próxima cuenta. */
  descartarPendientes(): void {
    this.guardarCola([]);
  }

  async procesar(): Promise<void> {
    // En modo emergencia no se sube nada: queda en la cola y sube al desactivarlo.
    if (this.sincronizando() || !this.cuenta.usuario() || !navigator.onLine || !this.cola().length || this.emergencia.activo()) return;
    this.sincronizando.set(true);
    try {
      // Lo que entra a la cola mientras se sube (otro stock finalizado, una
      // edición) se toma en la misma pasada; cada versión se intenta una sola
      // vez por pasada, así un error no queda reintentando en bucle.
      const intentados = new Set<number>();
      let siguiente: Pendiente | undefined;
      while ((siguiente = this.cola().find((p) => !intentados.has(p.version)))) {
        const pendiente = siguiente;
        intentados.add(pendiente.version);
        try {
          if (pendiente.accion === 'subir') {
            const stock = this.localStock.listarStocks().find((s) => s.id === pendiente.stockId);
            if (stock) {
              await this.subirStock(stock);
              this.subidos.add(pendiente.stockId);
              // Se borró del teléfono mientras subía: el borrado también tiene que llegar.
              const borrado = !this.localStock.listarStocks().some((s) => s.id === pendiente.stockId);
              const yaVaABorrarse = this.cola().some((p) => p.stockId === pendiente.stockId && p.accion === 'eliminar');
              if (borrado && !yaVaABorrarse) {
                this.guardarCola([...this.cola(), { stockId: pendiente.stockId, accion: 'eliminar', version: nuevaVersion() }]);
              }
            }
          } else {
            await this.eliminarStock(pendiente.stockId);
            this.subidos.delete(pendiente.stockId);
          }
          this.guardarSubidos();
          this.quitarDeLaCola(pendiente);
        } catch (e) {
          this.marcarError(pendiente, interpretarError(e, pendiente.accion === 'subir' ? 'Subir el stock' : 'Borrar el stock'));
        }
      }
      if (!this.errores().length) {
        const ahora = new Date().toISOString();
        localStorage.setItem(CLAVE_ULTIMA, ahora);
        this.ultimaSincronizacion.set(ahora);
      }
    } finally {
      this.sincronizando.set(false);
    }
  }

  private registrar({ stockId, tipo }: CambioStock): void {
    const cola = this.cola();
    const yaEnCola = cola.some((p) => p.stockId === stockId);

    if (tipo === 'nuevo') {
      if (!this.cuenta.usuario()) return;
      this.guardarCola([...cola, { stockId, accion: 'subir', version: nuevaVersion() }]);
    } else if (tipo === 'editado') {
      // Solo si es un stock que viaja a la base (cargado con la cuenta iniciada).
      if (!this.subidos.has(stockId) && !yaEnCola) return;
      if (yaEnCola) {
        // Ya va a subir con los datos nuevos (se leen del teléfono al momento de subir).
        this.guardarCola(cola.map((p) => (p.stockId === stockId ? { stockId, accion: 'subir', version: nuevaVersion() } : p)));
      } else {
        this.guardarCola([...cola, { stockId, accion: 'subir', version: nuevaVersion() }]);
      }
    } else {
      const sinEste = cola.filter((p) => p.stockId !== stockId);
      // Si nunca llegó a subir, alcanza con sacarlo de la cola.
      this.guardarCola(this.subidos.has(stockId) ? [...sinEste, { stockId, accion: 'eliminar', version: nuevaVersion() }] : sinEste);
    }
    void this.procesar();
  }

  private async subirStock(stock: Stock): Promise<void> {
    const usuario = this.cuenta.usuario()!;
    const sucursal = this.cuenta.buscarSucursal(stock.sucursal);
    if (!sucursal) {
      throw errorDeDato(
        'Preparar el stock',
        `El stock está cargado en la sucursal "${stock.sucursal}", que no existe en la base central (las que hay: ${this.cuenta.sucursales().map((x) => x.nombre).join(', ') || 'ninguna'}).`
      );
    }
    // Se revisa todo antes de mandar nada: así el error dice qué insumo y qué campo.
    const filas = prepararItems(stock);
    const movimientos = prepararMovimientos(stock, usuario.id);

    const db = supabase();
    await ejecutar('Subir los datos generales del stock', db.from('stocks').upsert({
      id: stock.id,
      empresa_id: usuario.empresaId,
      sucursal_id: sucursal.id,
      usuario_id: usuario.id,
      tipo: stock.tipo || TIPO_GENERAL,
      origen: stock.origen === 'vivo' ? 'vivo' : 'conteo',
      avisos_ignorados: stock.avisosIgnorados ?? [],
      fecha_hora: stock.fecha_hora,
      eliminado_en: null,
    }));

    if (filas.length) {
      await ejecutar('Subir los insumos del stock', db.from('stock_items').upsert(filas, { onConflict: 'stock_id,insumo_id' }));
    }
    // Insumos que estaban en una versión anterior de este stock y ya no.
    let borrarSobrantes = db.from('stock_items').delete().eq('stock_id', stock.id);
    if (filas.length) {
      borrarSobrantes = borrarSobrantes.not('insumo_id', 'in', `(${filas.map((f) => JSON.stringify(f.insumo_id)).join(',')})`);
    }
    await ejecutar('Quitar insumos que ya no están en el stock', borrarSobrantes);

    if (movimientos.length) {
      await ejecutar('Subir los movimientos de Stock en vivo', db.from('stock_movimientos').upsert(movimientos));
    }
  }

  /** Borrar en la base = marcarlo como eliminado, para que el borrado también llegue a los demás. */
  private async eliminarStock(stockId: string): Promise<void> {
    const filas = await ejecutar(
      'Marcar el stock como eliminado',
      supabase().from('stocks').update({ eliminado_en: new Date().toISOString() }).eq('id', stockId).select('id')
    );
    // Sin error pero sin filas = las reglas de la base no lo dejaron tocar (ej. pasaron las 24 hs).
    if (!filas?.length) {
      throw new ErrorNube({
        tipo: 'permiso',
        titulo: 'No se pudo borrar en la base',
        mensaje:
          'Se borró de este teléfono, pero la base central no dejó borrarlo: sólo se puede hasta 24 hs después de subirlo (el administrador puede hacerlo siempre). En la base sigue estando.',
        tecnico: `Paso: Marcar el stock como eliminado · HTTP 200 sin filas afectadas (reglas RLS) · stock ${stockId}`,
        fecha: new Date().toISOString(),
      });
    }
  }

  private quitarDeLaCola(hecho: Pendiente): void {
    // Solo si no cambió mientras subía (si se editó de nuevo, tiene que volver a subir).
    this.guardarCola(this.cola().filter((p) => !(p.stockId === hecho.stockId && p.version === hecho.version)));
  }

  private marcarError(pendiente: Pendiente, error: DetalleError): void {
    this.guardarCola(this.cola().map((p) => (p.stockId === pendiente.stockId && p.version === pendiente.version ? { ...p, error } : p)));
  }

  private guardarCola(cola: Pendiente[]): void {
    localStorage.setItem(CLAVE_PENDIENTES, JSON.stringify(cola));
    this.cola.set(cola);
  }

  private guardarSubidos(): void {
    localStorage.setItem(CLAVE_SUBIDOS, JSON.stringify([...this.subidos]));
  }
}

/** Errores guardados por versiones anteriores eran solo texto. */
function normalizarError(error: DetalleError | string | undefined): DetalleError {
  if (error && typeof error === 'object') return error;
  return interpretarError({ message: error ?? 'Error sin detalle' }, 'Subir el stock');
}

let contadorVersion = 0;
function nuevaVersion(): number {
  return Date.now() * 1000 + (contadorVersion++ % 1000);
}


function leerJson<T>(clave: string, porDefecto: T): T {
  try {
    const raw = localStorage.getItem(clave);
    return raw ? (JSON.parse(raw) as T) : porDefecto;
  } catch {
    return porDefecto;
  }
}
