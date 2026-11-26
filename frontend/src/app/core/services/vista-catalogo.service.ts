import { computed, inject, Injectable, signal } from '@angular/core';
import { aplicarVista, ItemCatalogo } from '../models/producto.model';
import { CuentaService } from './cuenta.service';

interface VistaGuardada {
  activa: boolean;
  ids: string[]; // insumos que se ven en la vista de prueba
}

/**
 * "Mi vista" del administrador: qué insumos le aparecen a él al contar, sin
 * tocar el catálogo central (los locales siguen viendo el suyo). Sirve para
 * probar con todos los insumos, o con dos o tres. Se guarda solo en este
 * teléfono y por usuario: si en el mismo teléfono entra un encargado, no la ve.
 */
@Injectable({ providedIn: 'root' })
export class VistaCatalogoService {
  private cuenta = inject(CuentaService);
  private version = signal(0);

  private clave = computed(() => {
    const usuario = this.cuenta.usuario();
    return usuario && this.cuenta.esAdmin() ? `stock_app_vista_admin_${usuario.id}` : null;
  });

  private guardada = computed<VistaGuardada | null>(() => {
    this.version();
    const clave = this.clave();
    if (!clave) return null;
    try {
      const vista = JSON.parse(localStorage.getItem(clave) ?? 'null') as VistaGuardada | null;
      return vista && Array.isArray(vista.ids) ? vista : null;
    } catch {
      return null;
    }
  });

  /** Solo cuenta para un admin con sesión: con cualquier otro usuario, siempre apagada. */
  readonly activa = computed(() => !!this.guardada()?.activa);
  readonly ids = computed(() => new Set(this.guardada()?.ids ?? []));

  /** El catálogo como se usa para contar: con la vista activa, la visibilidad sale de la vista. */
  aplicar(catalogo: ItemCatalogo[]): ItemCatalogo[] {
    return this.activa() ? aplicarVista(catalogo, this.ids()) : catalogo;
  }

  /** Prende la vista; la primera vez arranca igual que la de los locales. */
  activar(catalogo: ItemCatalogo[]): void {
    const anterior = this.guardada();
    this.guardar({ activa: true, ids: anterior?.ids ?? catalogo.filter((i) => i.visible).map((i) => i.id) });
  }

  /** Vuelve al catálogo de los locales (la selección queda guardada para la próxima). */
  desactivar(): void {
    const anterior = this.guardada();
    if (anterior) this.guardar({ ...anterior, activa: false });
  }

  alternar(id: string): void {
    const ids = new Set(this.ids());
    if (ids.has(id)) ids.delete(id);
    else ids.add(id);
    this.guardar({ activa: true, ids: [...ids] });
  }

  elegir(ids: string[]): void {
    this.guardar({ activa: true, ids });
  }

  private guardar(vista: VistaGuardada): void {
    const clave = this.clave();
    if (!clave) return;
    localStorage.setItem(clave, JSON.stringify(vista));
    this.version.update((v) => v + 1);
  }
}
