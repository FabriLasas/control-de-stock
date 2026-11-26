import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { LocalStockService } from '../../core/services/local-stock.service';
import { CuentaService } from '../../core/services/cuenta.service';

/**
 * Pantalla de configuracion inicial del telefono: sin cuenta, solo se guarda
 * localmente quien es el encargado y en que sucursal esta, para poder
 * etiquetar cada carga de stock. Con cuenta iniciada esos datos salen de la
 * cuenta, asi que esta pantalla deriva a Cuenta. El resto de la
 * configuración (backup, catálogo, alertas, stocks personalizados) vive en
 * /configuracion.
 */
@Component({
  selector: 'app-perfil',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CommonModule, FormsModule, RouterLink],
  template: `
    <div class="min-h-screen flex items-center justify-center px-4">
      <div class="w-full max-w-sm bg-white dark:bg-stone-800 rounded-2xl shadow-lg p-6">
        <img src="assets/logo.png" alt="" width="88" height="88" class="w-[88px] h-[88px] mx-auto mb-3 drop-shadow-md" />
        <h1 class="text-2xl font-bold text-center text-carbon dark:text-cream mb-1">Control de Stock</h1>
        <p class="text-center text-stone-500 dark:text-stone-400 text-sm mb-6">Configurá este teléfono antes de empezar</p>

        <form (ngSubmit)="guardar()" class="space-y-4">
          <div>
            <label class="block text-sm font-medium text-carbon dark:text-cream mb-1">Tu nombre</label>
            <input
              type="text"
              name="nombre"
              [(ngModel)]="nombre"
              required
              class="w-full rounded-lg border border-stone-400 dark:border-stone-600 dark:bg-stone-700 dark:text-cream px-3 py-3 text-base focus:outline-none focus:ring-2 focus:ring-primary-500"
              placeholder="Ej: Juan Pérez"
            />
          </div>

          <div>
            <label class="block text-sm font-medium text-carbon dark:text-cream mb-1">Sucursal</label>
            <input
              type="text"
              name="sucursal"
              [(ngModel)]="sucursal"
              required
              class="w-full rounded-lg border border-stone-400 dark:border-stone-600 dark:bg-stone-700 dark:text-cream px-3 py-3 text-base focus:outline-none focus:ring-2 focus:ring-primary-500"
              placeholder="Ej: Casa Matriz"
            />
          </div>

          <button
            type="submit"
            [disabled]="!nombre || !sucursal"
            class="w-full bg-primary-600 hover:bg-primary-700 disabled:opacity-60 text-white font-semibold py-3 rounded-lg transition-colors"
          >
            Guardar y comenzar
          </button>
        </form>

        <div class="mt-6 pt-5 border-t border-stone-200 dark:border-stone-700 text-center">
          <p class="text-sm text-stone-500 dark:text-stone-400 mb-2">¿Te dieron un usuario?</p>
          <a
            routerLink="/configuracion/cuenta"
            class="inline-block w-full py-3 rounded-lg border border-stone-400 dark:border-stone-600 text-carbon dark:text-cream font-semibold hover:bg-stone-50 dark:hover:bg-stone-700 transition-colors"
          >
            Iniciar sesión
          </a>
        </div>
      </div>
    </div>
  `,
})
export class PerfilComponent {
  private localStock = inject(LocalStockService);
  private router = inject(Router);
  private cuenta = inject(CuentaService);

  constructor() {
    // Con cuenta, el nombre y la sucursal no se escriben a mano: se ven (y el admin cambia la sucursal) en Cuenta.
    if (this.cuenta.usuario()) this.router.navigate(['/configuracion/cuenta'], { replaceUrl: true });
  }

  private perfilActual = this.localStock.obtenerPerfil();
  nombre = this.perfilActual?.nombre ?? '';
  sucursal = this.perfilActual?.sucursal ?? '';

  guardar(): void {
    if (!this.nombre || !this.sucursal) return;

    this.localStock.guardarPerfil({ nombre: this.nombre, sucursal: this.sucursal });
    this.router.navigate(['/inicio']);
  }
}
