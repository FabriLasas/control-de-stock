import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink } from '@angular/router';
import { filter, map } from 'rxjs/operators';
import { SincronizacionService } from '../../../core/services/sincronizacion.service';
import { CuentaService } from '../../../core/services/cuenta.service';
import { CatalogoNubeService } from '../../../core/services/catalogo-nube.service';

/**
 * Aviso visible en todas las pantallas cuando algo no se pudo subir a la base
 * central, falló el catálogo central o falló la cuenta: sin esto, el error
 * quedaría escondido en Ajustes. Tocándolo se ve el detalle. En la pantalla
 * que ya muestra el detalle completo no se repite.
 */
@Component({
  selector: 'app-aviso-sincronizacion',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CommonModule, RouterLink],
  template: `
    <a
      *ngIf="texto() as t"
      [routerLink]="t.ruta"
      class="mx-4 mb-3 max-w-xl sm:mx-auto flex items-center gap-3 rounded-2xl bg-primary-50 dark:bg-stone-800 border border-primary-200 dark:border-primary-900 px-4 py-3 shadow-sm"
      role="alert"
    >
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="w-5 h-5 text-primary-600 dark:text-primary-400 shrink-0" aria-hidden="true">
        <path d="M12 9v4M12 17h.01" /><path d="M10.3 3.9L1.8 18a2 2 0 001.7 3h17a2 2 0 001.7-3L13.7 3.9a2 2 0 00-3.4 0z" />
      </svg>
      <div class="min-w-0 flex-1">
        <p class="text-sm font-semibold text-carbon dark:text-cream">{{ t.titulo }}</p>
        <p class="text-xs text-stone-600 dark:text-stone-400 truncate">{{ t.detalle }}</p>
      </div>
      <span class="text-xs font-semibold text-primary-700 dark:text-primary-300 shrink-0">Ver ›</span>
    </a>
  `,
})
export class AvisoSincronizacionComponent {
  private sync = inject(SincronizacionService);
  private cuenta = inject(CuentaService);
  private catalogo = inject(CatalogoNubeService);
  private router = inject(Router);

  private url = toSignal(
    this.router.events.pipe(
      filter((e): e is NavigationEnd => e instanceof NavigationEnd),
      map((e) => e.urlAfterRedirects)
    ),
    { initialValue: this.router.url }
  );

  texto = computed(() => {
    if (!this.cuenta.usuario()) return null;
    const enCuenta = this.url().startsWith('/configuracion/cuenta');

    const fallidos = this.sync.fallidos();
    if (fallidos.length && !enCuenta) {
      return {
        titulo: fallidos.length === 1 ? 'No se pudo subir un cambio' : `No se pudieron subir ${fallidos.length} cambios`,
        detalle: fallidos.length === 1 ? fallidos[0].error.titulo : 'Tocá para ver qué pasó con cada uno',
        ruta: '/configuracion/cuenta',
      };
    }
    const errorCatalogo = this.catalogo.error();
    if (errorCatalogo && !this.url().startsWith('/configuracion/catalogo')) return { titulo: 'No se pudo actualizar el catálogo', detalle: errorCatalogo.titulo, ruta: '/configuracion/catalogo' };
    const errorCuenta = this.cuenta.errorCuenta();
    if (errorCuenta && !enCuenta) return { titulo: 'Problema con tu cuenta', detalle: errorCuenta.titulo, ruta: '/configuracion/cuenta' };
    return null;
  });
}
