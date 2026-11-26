import { computed, inject, Injectable, signal } from '@angular/core';
import { ejecutar, supabase } from '../nube/supabase';
import { DetalleError, interpretarError } from '../nube/errores';
import { CuentaService } from './cuenta.service';

interface EstadoEmergencia {
  activo: boolean;
  mensaje: string;
  desde: string | null; // ISO: cuándo se activó (lo informa la base)
}

const CLAVE = 'stock_app_modo_emergencia';
const INTERVALO_MS = 5 * 60 * 1000;

/**
 * Modo emergencia: un interruptor del admin (tabla config_app) que hace que
 * todos los teléfonos dejen de usar la nube y funcionen solo con lo guardado
 * en el teléfono, como las primeras versiones de la app:
 *  - no se suben stocks (se siguen guardando en la cola y suben al desactivarlo),
 *  - no se baja ni se publica el catálogo central.
 * Lo que sigue andando: el login y el aviso de versión nueva (para poder
 * mandar un arreglo). Se lee sin sesión, así llega a todos los teléfonos.
 * El último estado conocido queda guardado: sin señal, se respeta.
 */
@Injectable({ providedIn: 'root' })
export class EmergenciaService {
  private cuenta = inject(CuentaService);

  private estado = signal<EstadoEmergencia>(leer());
  readonly activo = computed(() => this.estado().activo);
  readonly mensaje = computed(() => this.estado().mensaje);
  readonly desde = computed(() => this.estado().desde);
  readonly cambiando = signal(false);
  /** Último error al consultar o cambiar (no se guardan los de falta de señal). */
  readonly error = signal<DetalleError | null>(null);

  constructor() {
    void this.consultar();
    window.addEventListener('online', () => void this.consultar());
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') void this.consultar();
    });
    setInterval(() => void this.consultar(), INTERVALO_MS);
  }

  async consultar(): Promise<void> {
    if (!navigator.onLine) return;
    try {
      const fila = await ejecutar(
        'Consultar el modo emergencia',
        supabase().from('config_app').select('modo_emergencia, mensaje_emergencia, actualizado_en').maybeSingle()
      );
      // Sin fila (base sin la migración 003): equivale a apagado.
      this.guardar({
        activo: !!fila?.modo_emergencia,
        mensaje: fila?.mensaje_emergencia ?? '',
        desde: fila?.modo_emergencia ? fila.actualizado_en : null,
      });
      this.error.set(null);
    } catch (e) {
      const detalle = interpretarError(e, 'Consultar el modo emergencia');
      if (detalle.tipo !== 'conexion') this.error.set(detalle);
    }
  }

  /** (Solo admin) Prende o apaga el modo emergencia para todos los teléfonos. */
  async cambiar(activar: boolean, mensaje = ''): Promise<void> {
    const usuario = this.cuenta.usuario();
    if (!usuario || usuario.rol !== 'admin') throw new Error('Solo un administrador puede cambiar el modo emergencia.');
    const paso = activar ? 'Activar el modo emergencia' : 'Desactivar el modo emergencia';
    this.cambiando.set(true);
    try {
      const filas = await ejecutar(
        paso,
        supabase()
          .from('config_app')
          .update({ modo_emergencia: activar, mensaje_emergencia: activar ? mensaje.trim() : '', actualizado_por: usuario.id })
          .eq('id', 1)
          .select('modo_emergencia, mensaje_emergencia, actualizado_en')
      );
      if (!filas?.length) {
        throw new Error('La base no guardó el cambio (¿falta la actualización 003 de la base, o tu usuario no es admin?).');
      }
      const fila = filas[0];
      this.guardar({ activo: fila.modo_emergencia, mensaje: fila.mensaje_emergencia, desde: fila.modo_emergencia ? fila.actualizado_en : null });
      this.error.set(null);
    } catch (e) {
      this.error.set(interpretarError(e, paso));
      throw e;
    } finally {
      this.cambiando.set(false);
    }
  }

  private guardar(estado: EstadoEmergencia): void {
    localStorage.setItem(CLAVE, JSON.stringify(estado));
    this.estado.set(estado);
  }
}

function leer(): EstadoEmergencia {
  try {
    const raw = localStorage.getItem(CLAVE);
    if (raw) return JSON.parse(raw) as EstadoEmergencia;
  } catch {
    // estado corrupto: se toma como apagado y se vuelve a consultar
  }
  return { activo: false, mensaje: '', desde: null };
}
