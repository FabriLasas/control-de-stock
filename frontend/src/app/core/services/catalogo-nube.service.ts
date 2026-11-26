import { computed, effect, inject, Injectable, signal } from '@angular/core';
import { ItemCatalogo } from '../models/producto.model';
import { ejecutar, supabase } from '../nube/supabase';
import { DetalleError, errorDeDato, interpretarError } from '../nube/errores';
import { aItemCatalogo, COLUMNAS_INSUMO, FilaInsumo, firmaCatalogo, prepararCatalogo } from '../nube/catalogo-central';
import { CuentaService } from './cuenta.service';
import { EmergenciaService } from './emergencia.service';
import { LocalStockService } from './local-stock.service';

interface EstadoCatalogoCentral {
  activo: boolean; // la base tiene un catálogo publicado: manda sobre el del teléfono
  ultimaDescarga: string | null;
  cantidad: number;
}

const CLAVE_ESTADO = 'stock_app_catalogo_central';
/** El admin cambió el catálogo pero todavía no llegó a la base (ej. sin señal). */
const CLAVE_PUBLICACION_PENDIENTE = 'stock_app_catalogo_publicar';
const INTERVALO_MS = 10 * 60 * 1000;

/**
 * Catálogo central: el admin lo publica una vez y les llega a todos los
 * teléfonos con la cuenta iniciada, sin pasar el Excel.
 *
 * - Si la base tiene un catálogo publicado, ese manda: se descarga al iniciar
 *   sesión, al abrir la app, al volver la señal y cada 10 minutos, y reemplaza
 *   el del teléfono (solo si cambió).
 * - Si todavía no hay ninguno publicado, cada teléfono sigue con el suyo.
 * - Sin sesión, nada cambia: el catálogo es el del teléfono.
 * - Si el admin cambia el catálogo sin señal, queda marcado para publicar y no
 *   se pisa con el de la base hasta que se publique.
 */
@Injectable({ providedIn: 'root' })
export class CatalogoNubeService {
  private cuenta = inject(CuentaService);
  private emergencia = inject(EmergenciaService);
  private localStock = inject(LocalStockService);

  private estado = signal<EstadoCatalogoCentral>(leerEstado());
  readonly activo = computed(() => !!this.cuenta.usuario() && this.estado().activo);
  readonly ultimaDescarga = computed(() => this.estado().ultimaDescarga);
  readonly publicacionPendiente = signal(localStorage.getItem(CLAVE_PUBLICACION_PENDIENTE) === '1');
  readonly trabajando = signal(false);
  /** Último error (no se guardan los de falta de señal: se reintenta solo). */
  readonly error = signal<DetalleError | null>(null);
  /** Sube cada vez que el catálogo del teléfono se reemplaza con el de la base (para refrescar pantallas). */
  readonly versionLocal = signal(0);

  constructor() {
    window.addEventListener('online', () => void this.sincronizar());
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') void this.sincronizar();
    });
    setInterval(() => void this.sincronizar(), INTERVALO_MS);
    // (setTimeout: sincronizar escribe signals, y eso no se puede hacer dentro de un effect.)
    effect(() => {
      if (this.cuenta.usuario() && !this.emergencia.activo()) setTimeout(() => void this.sincronizar());
      else setTimeout(() => this.error.set(null));
    });
  }

  /** Publica lo pendiente del admin o, si no hay nada pendiente, trae el catálogo de la base. */
  async sincronizar(): Promise<void> {
    const usuario = this.cuenta.usuario();
    // En modo emergencia cada teléfono sigue con el catálogo que tiene.
    if (!usuario || !navigator.onLine || this.trabajando() || this.emergencia.activo()) return;
    if (this.publicacionPendiente() && usuario.rol === 'admin') {
      await this.publicar(this.localStock.obtenerCatalogo()).catch(() => undefined);
      return;
    }
    await this.descargar().catch(() => undefined);
  }

  /** Trae el catálogo de la base y, si es distinto, reemplaza el del teléfono. Devuelve si cambió algo. */
  async descargar(): Promise<boolean> {
    if (!this.cuenta.usuario()) return false;
    this.trabajando.set(true);
    try {
      const filas = await ejecutar(
        'Descargar el catálogo central',
        supabase().from('insumos').select(COLUMNAS_INSUMO).is('eliminado_en', null).order('orden').order('nombre')
      );
      const ahora = new Date().toISOString();
      if (!filas?.length) {
        this.guardarEstado({ activo: false, ultimaDescarga: ahora, cantidad: 0 });
        this.error.set(null);
        return false;
      }
      const central = (filas as Omit<FilaInsumo, 'empresa_id'>[]).map(aItemCatalogo);
      const cambio = firmaCatalogo(central) !== firmaCatalogo(this.localStock.obtenerCatalogo());
      if (cambio) {
        this.localStock.importarCatalogo(central);
        this.versionLocal.update((v) => v + 1);
      }
      this.guardarEstado({ activo: true, ultimaDescarga: ahora, cantidad: central.length });
      this.error.set(null);
      return cambio;
    } catch (e) {
      this.registrarError(e, 'Descargar el catálogo central');
      throw e;
    } finally {
      this.trabajando.set(false);
    }
  }

  /**
   * (Solo admin) Publica este catálogo para todas las sucursales: lo que no
   * esté en la lista se da de baja en la base (sin borrarlo, para auditar).
   * Si falla, queda marcado como pendiente y se reintenta solo.
   */
  async publicar(catalogo: ItemCatalogo[]): Promise<void> {
    const usuario = this.cuenta.usuario();
    if (!usuario || usuario.rol !== 'admin') throw new Error('Solo un administrador puede publicar el catálogo.');
    if (this.emergencia.activo()) throw new Error('Con el modo emergencia activo no se publica el catálogo: desactivalo primero.');

    this.trabajando.set(true);
    try {
      const filas = prepararCatalogo(catalogo, usuario.empresaId);
      this.marcarPendiente(true);

      await ejecutar(
        'Publicar los insumos del catálogo',
        supabase()
          .from('insumos')
          .upsert(
            filas.map((f) => ({ ...f, eliminado_en: null })),
            { onConflict: 'empresa_id,id' }
          )
      );
      await ejecutar(
        'Dar de baja en la base los insumos que ya no están en el catálogo',
        supabase()
          .from('insumos')
          .update({ eliminado_en: new Date().toISOString() })
          .eq('empresa_id', usuario.empresaId)
          .is('eliminado_en', null)
          .not('id', 'in', `(${filas.map((f) => JSON.stringify(f.id)).join(',')})`)
      );

      this.marcarPendiente(false);
      this.guardarEstado({ activo: true, ultimaDescarga: new Date().toISOString(), cantidad: filas.length });
      this.error.set(null);
    } catch (e) {
      this.registrarError(e, 'Publicar el catálogo');
      throw e;
    } finally {
      this.trabajando.set(false);
    }
  }

  /**
   * (Solo admin) Muestra u oculta un insumo para todas las sucursales. Toca
   * solo esa fila (no republica el catálogo entero, así no pisa cambios que se
   * hayan hecho desde el panel) y después baja el catálogo actualizado.
   */
  async cambiarVisibleCentral(id: string, visible: boolean): Promise<void> {
    const usuario = this.cuenta.usuario();
    if (!usuario || usuario.rol !== 'admin') throw new Error('Solo un administrador puede cambiar el catálogo.');
    if (this.emergencia.activo()) throw new Error('Con el modo emergencia activo no se cambia el catálogo: desactivalo primero.');
    if (this.publicacionPendiente()) throw new Error('Hay cambios del catálogo sin publicar en este teléfono: publicalos o descartalos primero.');

    this.trabajando.set(true);
    try {
      const filas = await ejecutar(
        visible ? 'Mostrar el insumo a las sucursales' : 'Ocultar el insumo a las sucursales',
        supabase().from('insumos').update({ visible }).eq('empresa_id', usuario.empresaId).eq('id', id).select('id')
      );
      if (!filas?.length) {
        throw errorDeDato('Cambiar el insumo', 'Ese insumo ya no está en el catálogo central (¿lo quitaron desde el panel?). Tocá "Buscar cambios ahora".');
      }
    } catch (e) {
      this.registrarError(e, 'Cambiar el insumo');
      throw e;
    } finally {
      this.trabajando.set(false);
    }
    await this.descargar();
  }

  /** El admin decidió no publicar lo pendiente: el catálogo de la base vuelve a mandar. */
  descartarPublicacionPendiente(): void {
    this.marcarPendiente(false);
    this.error.set(null);
  }

  private registrarError(e: unknown, paso: string): void {
    const detalle = interpretarError(e, paso);
    // Sin señal es normal: se reintenta solo al volver la conexión.
    if (detalle.tipo !== 'conexion') this.error.set(detalle);
  }

  private marcarPendiente(pendiente: boolean): void {
    if (pendiente) localStorage.setItem(CLAVE_PUBLICACION_PENDIENTE, '1');
    else localStorage.removeItem(CLAVE_PUBLICACION_PENDIENTE);
    this.publicacionPendiente.set(pendiente);
  }

  private guardarEstado(estado: EstadoCatalogoCentral): void {
    localStorage.setItem(CLAVE_ESTADO, JSON.stringify(estado));
    this.estado.set(estado);
  }
}

function leerEstado(): EstadoCatalogoCentral {
  try {
    const raw = localStorage.getItem(CLAVE_ESTADO);
    if (raw) return JSON.parse(raw) as EstadoCatalogoCentral;
  } catch {
    // estado corrupto: se arranca de cero y se vuelve a descargar
  }
  return { activo: false, ultimaDescarga: null, cantidad: 0 };
}
