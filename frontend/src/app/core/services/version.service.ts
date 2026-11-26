import { computed, Injectable, signal } from '@angular/core';
import { compararVersiones, VERSION_APP } from '../../version';
import { ejecutar, supabase } from '../nube/supabase';
import { DetalleError, interpretarError } from '../nube/errores';

export interface VersionPublicada {
  version: string;
  urlDescarga: string;
  notas: string;
  obligatoria: boolean;
}

const CLAVE_PUBLICADA = 'stock_app_version_publicada';
const CLAVE_POSPUESTA = 'stock_app_version_pospuesta';
const INTERVALO_MS = 6 * 60 * 60 * 1000;
const POSPONER_MS = 24 * 60 * 60 * 1000;

/**
 * Aviso de versión nueva: consulta en la base cuál es la última versión
 * publicada (tabla version_app, legible sin iniciar sesión) y, si es más nueva
 * que la instalada, la app muestra un aviso con el link de descarga. Se puede
 * posponer 24 hs, salvo que esté marcada como obligatoria.
 */
@Injectable({ providedIn: 'root' })
export class VersionService {
  readonly instalada = VERSION_APP;

  private publicada = signal<VersionPublicada | null>(leerJson(CLAVE_PUBLICADA));
  private pospuesta = signal<{ version: string; hasta: number } | null>(leerJson(CLAVE_POSPUESTA));
  /** Último error al consultar (no se guardan los de falta de señal). */
  readonly error = signal<DetalleError | null>(null);

  /** La versión nueva disponible, o null si la instalada es la última. */
  readonly nueva = computed(() => {
    const p = this.publicada();
    return p && compararVersiones(p.version, this.instalada) > 0 ? p : null;
  });

  /** Si hay que mostrar el aviso ahora (hay versión nueva y no se pospuso, o es obligatoria). */
  readonly mostrarAviso = computed(() => {
    const nueva = this.nueva();
    if (!nueva) return null;
    const pospuesta = this.pospuesta();
    const vigente = pospuesta?.version === nueva.version && pospuesta.hasta > Date.now();
    return nueva.obligatoria || !vigente ? nueva : null;
  });

  constructor() {
    void this.consultar();
    window.addEventListener('online', () => void this.consultar());
    setInterval(() => void this.consultar(), INTERVALO_MS);
  }

  async consultar(): Promise<void> {
    if (!navigator.onLine) return;
    try {
      const fila = await ejecutar(
        'Consultar si hay una versión nueva de la app',
        supabase().from('version_app').select('ultima_version, url_descarga, notas, obligatoria').maybeSingle()
      );
      const publicada: VersionPublicada | null = fila
        ? { version: fila.ultima_version, urlDescarga: fila.url_descarga, notas: fila.notas, obligatoria: fila.obligatoria }
        : null;
      localStorage.setItem(CLAVE_PUBLICADA, JSON.stringify(publicada));
      this.publicada.set(publicada);
      this.error.set(null);
    } catch (e) {
      const detalle = interpretarError(e, 'Consultar si hay una versión nueva de la app');
      if (detalle.tipo !== 'conexion') this.error.set(detalle);
    }
  }

  /** "Más tarde": no vuelve a aparecer por 24 hs (salvo que sea obligatoria o salga otra versión). */
  posponer(): void {
    const nueva = this.nueva();
    if (!nueva) return;
    const pospuesta = { version: nueva.version, hasta: Date.now() + POSPONER_MS };
    localStorage.setItem(CLAVE_POSPUESTA, JSON.stringify(pospuesta));
    this.pospuesta.set(pospuesta);
  }
}

function leerJson<T>(clave: string): T | null {
  try {
    const raw = localStorage.getItem(clave);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}
