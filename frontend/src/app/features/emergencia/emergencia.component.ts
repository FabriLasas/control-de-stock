import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { CuentaService } from '../../core/services/cuenta.service';
import { EmergenciaService } from '../../core/services/emergencia.service';
import { SincronizacionService } from '../../core/services/sincronizacion.service';
import { DialogoService } from '../../core/services/dialogo.service';
import { VersionService } from '../../core/services/version.service';
import { DetalleErrorComponent } from '../../shared/components/detalle-error/detalle-error.component';

/**
 * Único acceso de emergencia (solo admin): prende/apaga el modo emergencia
 * para todos los teléfonos, y explica cómo volver a una versión anterior.
 */
@Component({
  selector: 'app-emergencia',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CommonModule, FormsModule, RouterLink, DetalleErrorComponent],
  template: `
    <div class="max-w-xl mx-auto px-4 py-6 space-y-4">
      <h1 class="text-2xl font-bold text-carbon dark:text-cream">Modo emergencia</h1>

      <div *ngIf="!cuenta.esAdmin(); else panel" class="bg-white dark:bg-stone-800 rounded-2xl shadow p-5 text-sm text-stone-600 dark:text-stone-300">
        Esta pantalla es solo para administradores.
        <a routerLink="/configuracion/cuenta" class="block mt-2 font-semibold underline">Iniciar sesión</a>
      </div>

      <ng-template #panel>
        <!-- 1. Interruptor -->
        <div
          class="rounded-2xl shadow p-5 space-y-4"
          [ngClass]="emergencia.activo() ? 'bg-amber-100 dark:bg-amber-900/40 border border-amber-300 dark:border-amber-700' : 'bg-white dark:bg-stone-800'"
        >
          <div class="flex items-start gap-3">
            <span
              class="mt-1.5 w-3 h-3 rounded-full shrink-0"
              [ngClass]="emergencia.activo() ? 'bg-amber-500 animate-pulse' : 'bg-sage-500'"
              aria-hidden="true"
            ></span>
            <div class="min-w-0">
              <p class="font-semibold text-carbon dark:text-cream">{{ emergencia.activo() ? 'Activado en todos los teléfonos' : 'Apagado: todo funciona normal' }}</p>
              <p *ngIf="emergencia.activo() && emergencia.desde() as d" class="text-xs text-stone-600 dark:text-stone-300">
                Desde el {{ d | date: 'dd/MM/yy HH:mm' }}<span *ngIf="emergencia.mensaje()"> · Motivo: {{ emergencia.mensaje() }}</span>
              </p>
            </div>
          </div>

          <div class="text-xs text-stone-600 dark:text-stone-300 space-y-1.5">
            <p>Al activarlo, <strong>todos los teléfonos vuelven a funcionar como las primeras versiones</strong>: solo con lo guardado en cada teléfono.</p>
            <ul class="list-disc pl-4 space-y-1">
              <li>Se puede seguir cargando stock normalmente; no se pierde nada.</li>
              <li>No se suben stocks a la base: quedan guardados y se suben solos al desactivarlo.</li>
              <li>No se baja ni se publica el catálogo central: cada teléfono sigue con el que tiene.</li>
              <li>Sigue andando el aviso de versión nueva, para poder mandar un arreglo.</li>
              <li>Les llega a los teléfonos al abrir la app o en menos de 5 minutos.</li>
            </ul>
          </div>

          <ng-container *ngIf="!emergencia.activo(); else desactivar">
            <div>
              <label for="motivo" class="block text-xs font-medium text-carbon dark:text-cream mb-1">Motivo (lo ven todos, opcional)</label>
              <input
                id="motivo"
                type="text"
                [(ngModel)]="motivo"
                maxlength="140"
                placeholder="Ej: estamos revisando un problema con la carga"
                class="w-full rounded-lg border border-stone-400 dark:border-stone-600 dark:bg-stone-700 dark:text-cream px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
              />
            </div>
            <button
              type="button"
              (click)="activar()"
              [disabled]="emergencia.cambiando()"
              class="w-full py-3 rounded-lg bg-amber-500 hover:bg-amber-600 disabled:opacity-60 text-carbon font-bold transition-colors"
            >
              {{ emergencia.cambiando() ? 'Activando...' : 'Activar modo emergencia' }}
            </button>
          </ng-container>
          <ng-template #desactivar>
            <p *ngIf="sync.pendientes()" class="text-xs text-amber-900 dark:text-amber-200">
              En este teléfono hay {{ sync.pendientes() }} cambio(s) guardados que se van a subir al desactivarlo.
            </p>
            <button
              type="button"
              (click)="desactivarModo()"
              [disabled]="emergencia.cambiando()"
              class="w-full py-3 rounded-lg bg-carbon dark:bg-cream text-cream dark:text-carbon disabled:opacity-60 font-bold"
            >
              {{ emergencia.cambiando() ? 'Desactivando...' : 'Desactivar y volver a la normalidad' }}
            </button>
          </ng-template>

          <app-detalle-error *ngIf="emergencia.error() as e" [error]="e"></app-detalle-error>
        </div>

        <!-- 2. Volver a una versión anterior -->
        <div class="bg-white dark:bg-stone-800 rounded-2xl shadow p-5 space-y-2 text-xs text-stone-600 dark:text-stone-300">
          <p class="text-sm font-semibold text-carbon dark:text-cream">Volver a una versión anterior de la app</p>
          <p>
            Si el problema es de la app misma (no de la nube), se puede volver a una versión anterior. Android no deja
            instalar encima una versión más vieja, así que esa versión se rearma con un número nuevo y se publica como
            actualización obligatoria: a todos les aparece el aviso para instalarla, sin perder lo cargado.
          </p>
          <p>Cada versión que se reparte queda guardada para esto. Pedíselo a quien mantiene la app indicando a qué versión volver.</p>
          <p class="pt-1">Este teléfono tiene la versión <strong>{{ version.instalada }}</strong>.</p>
        </div>

        <!-- 3. Plan B si la app no abre -->
        <details class="bg-white dark:bg-stone-800 rounded-2xl shadow p-5 text-xs text-stone-600 dark:text-stone-300">
          <summary class="text-sm font-semibold text-carbon dark:text-cream cursor-pointer">Si la app no abre: activarlo desde Supabase</summary>
          <p class="mt-2">En Supabase → SQL Editor, correr:</p>
          <pre class="mt-1.5 p-2 rounded-lg bg-stone-100 dark:bg-stone-900 font-mono text-[11px] whitespace-pre-wrap break-words">update config_app set modo_emergencia = true, mensaje_emergencia = 'Motivo';</pre>
          <p class="mt-2">Y para volver a la normalidad:</p>
          <pre class="mt-1.5 p-2 rounded-lg bg-stone-100 dark:bg-stone-900 font-mono text-[11px] whitespace-pre-wrap break-words">update config_app set modo_emergencia = false, mensaje_emergencia = '';</pre>
        </details>
      </ng-template>
    </div>
  `,
})
export class EmergenciaComponent {
  cuenta = inject(CuentaService);
  emergencia = inject(EmergenciaService);
  sync = inject(SincronizacionService);
  version = inject(VersionService);
  private dialogo = inject(DialogoService);

  motivo = '';
  private readonly vibrar = () => navigator.vibrate?.(30);

  constructor() {
    void this.emergencia.consultar(); // estado fresco al entrar
  }

  async activar(): Promise<void> {
    const ok = await this.dialogo.confirmar(
      'Todos los teléfonos van a dejar de usar la nube y van a funcionar solo con lo guardado en cada uno, hasta que lo desactives.\n\n¿Activar el modo emergencia?',
      'Activar'
    );
    if (!ok) return;
    try {
      await this.emergencia.cambiar(true, this.motivo);
      this.motivo = '';
      this.vibrar();
    } catch {
      // el detalle queda a la vista en la tarjeta
    }
  }

  async desactivarModo(): Promise<void> {
    const ok = await this.dialogo.confirmar(
      'Los teléfonos vuelven a subir los stocks y a usar el catálogo central. Lo que se cargó durante la emergencia se sube solo.\n\n¿Desactivar el modo emergencia?',
      'Desactivar'
    );
    if (!ok) return;
    try {
      await this.emergencia.cambiar(false);
      this.vibrar();
    } catch {
      // el detalle queda a la vista en la tarjeta
    }
  }
}
