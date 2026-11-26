import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { FUNCIONES_DISPONIBLES, FuncionesService } from '../../core/services/funciones.service';

// Hardcodeada a propósito por ahora: es solo para que un usuario común no entre
// por accidente, no un control de acceso real. Si en algún momento esta sección
// guarda algo sensible, hay que reemplazar esto por una validación de verdad.
const CONTRASENA_FUNCIONES_ADICIONALES = 'Joichi';

/** Funciones adicionales: pide contraseña, y una vez adentro cada función se prende/apaga con su propio switch. */
@Component({
  selector: 'app-funciones-adicionales',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CommonModule, FormsModule],
  template: `
    <div class="max-w-xl mx-auto px-4 py-6">
      <h1 class="text-2xl font-bold text-carbon dark:text-cream mb-6">Funciones adicionales</h1>

      <!-- Gate de contraseña -->
      <div *ngIf="!desbloqueado()" class="bg-white dark:bg-stone-800 rounded-2xl shadow p-4">
        <p class="text-sm text-stone-500 dark:text-stone-400 mb-3">Esta sección es solo para desarrollo. Ingresá la contraseña para continuar.</p>
        <form (ngSubmit)="ingresar()" class="space-y-3">
          <input
            type="password"
            [(ngModel)]="contrasena"
            name="contrasena"
            placeholder="Contraseña"
            autocomplete="off"
            class="w-full rounded-lg border border-stone-400 dark:border-stone-600 dark:bg-stone-700 dark:text-cream px-3 py-3 text-base focus:outline-none focus:ring-2 focus:ring-primary-500"
          />
          <button
            type="submit"
            [disabled]="!contrasena"
            class="w-full bg-primary-600 hover:bg-primary-700 disabled:opacity-60 text-white font-semibold py-3 rounded-lg transition-colors"
          >
            Ingresar
          </button>
        </form>
        <p *ngIf="mensajeError()" class="text-xs text-red-600 dark:text-red-400 mt-2 text-center">{{ mensajeError() }}</p>
      </div>

      <!-- Lista de funciones, cada una con su switch -->
      <div *ngIf="desbloqueado()" class="space-y-3">
        <div
          *ngFor="let funcion of funciones"
          class="flex items-center justify-between gap-3 bg-white dark:bg-stone-800 rounded-2xl shadow p-4"
        >
          <div class="min-w-0">
            <h2 class="text-sm font-semibold text-carbon dark:text-cream">{{ funcion.nombre }}</h2>
            <p class="text-xs text-stone-500 dark:text-stone-400">{{ funcion.descripcion }}</p>
          </div>
          <input
            type="checkbox"
            class="switch-custom"
            [checked]="funcionesService.estaActiva(funcion.id)"
            (change)="funcionesService.alternar(funcion.id)"
          />
        </div>
      </div>
    </div>
  `,
})
export class FuncionesAdicionalesComponent {
  funcionesService = inject(FuncionesService);

  desbloqueado = signal(false);
  mensajeError = signal<string | null>(null);
  contrasena = '';

  readonly funciones = FUNCIONES_DISPONIBLES;

  ingresar(): void {
    if (this.contrasena === CONTRASENA_FUNCIONES_ADICIONALES) {
      this.desbloqueado.set(true);
      this.mensajeError.set(null);
    } else {
      this.mensajeError.set('Contraseña incorrecta.');
    }
    this.contrasena = '';
  }
}
