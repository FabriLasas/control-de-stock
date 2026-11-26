import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { CuentaService } from '../../core/services/cuenta.service';
import { EmergenciaService } from '../../core/services/emergencia.service';
import { AvisosService } from '../../core/services/avisos.service';
import { DetalleError, interpretarError } from '../../core/nube/errores';
import { DetalleErrorComponent } from '../../shared/components/detalle-error/detalle-error.component';

/**
 * Panel de administración para la PC (se abre con "Panel Control de Stock"
 * en el escritorio). Tiene su propio inicio de sesión y solo deja entrar a un
 * administrador. Las secciones (Stocks, Avisos, Usuarios, Catálogo) son rutas hijas.
 */
@Component({
  selector: 'app-panel',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CommonModule, FormsModule, RouterLink, RouterLinkActive, RouterOutlet, DetalleErrorComponent],
  template: `
    <!-- Sin sesión: login -->
    <div *ngIf="!cuenta.usuario(); else conSesion" class="min-h-screen flex items-center justify-center bg-stone-100 dark:bg-stone-900 px-4">
      <form (ngSubmit)="ingresar()" class="w-full max-w-sm bg-white dark:bg-stone-800 rounded-2xl shadow-lg p-8 space-y-4">
        <img src="assets/logo.png" alt="" width="64" height="64" class="w-16 h-16 drop-shadow-md" />
        <div>
          <p class="text-xs font-semibold uppercase tracking-widest text-primary-600">Control de Stock</p>
          <h1 class="text-2xl font-bold text-carbon dark:text-cream">Panel de administración</h1>
        </div>
        <div>
          <label for="u" class="block text-sm font-medium text-carbon dark:text-cream mb-1">Usuario</label>
          <input id="u" name="u" autocomplete="username" [(ngModel)]="usuario" class="campo" autofocus />
        </div>
        <div>
          <label for="c" class="block text-sm font-medium text-carbon dark:text-cream mb-1">Contraseña</label>
          <input id="c" name="c" type="password" autocomplete="current-password" [(ngModel)]="clave" class="campo" />
        </div>
        <app-detalle-error *ngIf="error() as e" [error]="e"></app-detalle-error>
        <button type="submit" [disabled]="!usuario || !clave || ingresando()" class="w-full py-3 rounded-lg bg-primary-600 hover:bg-primary-700 text-white font-semibold disabled:opacity-60">
          {{ ingresando() ? 'Ingresando...' : 'Ingresar' }}
        </button>
      </form>
    </div>

    <ng-template #conSesion>
      <!-- Con sesión pero sin ser admin -->
      <div *ngIf="!cuenta.esAdmin(); else panel" class="min-h-screen flex items-center justify-center bg-stone-100 dark:bg-stone-900 px-4">
        <div class="max-w-sm bg-white dark:bg-stone-800 rounded-2xl shadow-lg p-8 text-center space-y-4">
          <p class="text-carbon dark:text-cream">El panel es solo para administradores.</p>
          <button type="button" (click)="salir()" class="px-4 py-2 rounded-lg bg-stone-200 dark:bg-stone-700 text-carbon dark:text-cream font-medium">Cerrar sesión</button>
        </div>
      </div>
    </ng-template>

    <ng-template #panel>
      <div class="min-h-screen flex bg-stone-100 dark:bg-stone-900">
        <aside class="w-60 shrink-0 bg-carbon text-cream flex flex-col">
          <div class="px-6 py-6 flex items-center gap-3">
            <img src="assets/logo.png" alt="" width="40" height="40" class="w-10 h-10 shrink-0" />
            <div>
              <p class="text-[11px] font-semibold uppercase tracking-widest text-primary-400">Control de Stock</p>
              <p class="text-lg font-bold">Panel</p>
            </div>
          </div>
          <nav class="flex-1 px-3 space-y-1">
            <a
              *ngFor="let s of secciones"
              [routerLink]="s.ruta"
              routerLinkActive="bg-white/10 text-cream"
              class="flex items-center gap-3 px-3 py-2.5 rounded-lg text-stone-300 hover:bg-white/5 hover:text-cream text-sm font-medium transition-colors"
            >
              <span class="w-5 text-center" aria-hidden="true">{{ s.icono }}</span>{{ s.titulo }}
              <span
                *ngIf="s.ruta === '/panel/avisos' && avisos.reportesSinRevisar().length as n"
                class="ml-auto min-w-[1.25rem] h-5 px-1.5 rounded-full bg-primary-600 text-white text-[11px] font-bold leading-5 text-center"
                [attr.aria-label]="n + ' reportes sin revisar'"
              >{{ n }}</span>
            </a>
          </nav>
          <div class="px-6 py-5 border-t border-white/10 text-sm">
            <p class="font-semibold truncate">{{ cuenta.usuario()?.nombre }}</p>
            <p class="text-xs text-stone-400">Administrador</p>
            <button type="button" (click)="salir()" class="mt-3 text-xs text-stone-300 hover:text-cream underline">Cerrar sesión</button>
          </div>
        </aside>
        <main class="flex-1 min-w-0">
          <p *ngIf="emergencia.activo()" class="m-6 mb-0 rounded-xl bg-amber-100 border border-amber-300 px-4 py-2.5 text-sm text-amber-900">
            Modo emergencia activado: los teléfonos no están tomando cambios de la nube hasta que se desactive.
          </p>
          <router-outlet></router-outlet>
        </main>
      </div>
    </ng-template>
  `,
  styles: [
    `
      .campo {
        width: 100%;
        border-radius: 0.5rem;
        border: 1px solid #c9c2b8;
        padding: 0.65rem 0.75rem;
        font-size: 0.95rem;
        background: white;
      }
      :host-context(.dark) .campo {
        background: #44403c;
        border-color: #57534e;
        color: #faf7f2;
      }
      .campo:focus {
        outline: 2px solid #c33e33;
        outline-offset: 0;
      }
    `,
  ],
})
export class PanelComponent {
  cuenta = inject(CuentaService);
  emergencia = inject(EmergenciaService);
  avisos = inject(AvisosService);

  readonly secciones = [
    { titulo: 'Stocks', ruta: '/panel/stocks', icono: '📋' },
    { titulo: 'Avisos', ruta: '/panel/avisos', icono: '🔔' },
    { titulo: 'Usuarios', ruta: '/panel/usuarios', icono: '👤' },
    { titulo: 'Catálogo', ruta: '/panel/catalogo', icono: '📦' },
  ];

  usuario = '';
  clave = '';
  ingresando = signal(false);
  error = signal<DetalleError | null>(null);

  async ingresar(): Promise<void> {
    this.ingresando.set(true);
    this.error.set(null);
    try {
      await this.cuenta.iniciarSesion(this.usuario, this.clave);
      this.clave = '';
    } catch (e) {
      this.error.set(interpretarError(e, 'Iniciar sesión'));
    } finally {
      this.ingresando.set(false);
    }
  }

  async salir(): Promise<void> {
    await this.cuenta.cerrarSesion();
  }
}
