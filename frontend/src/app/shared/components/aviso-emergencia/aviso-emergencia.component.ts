import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { EmergenciaService } from '../../../core/services/emergencia.service';
import { SincronizacionService } from '../../../core/services/sincronizacion.service';

/** Aviso fijo arriba de todas las pantallas mientras el modo emergencia está activo. */
@Component({
  selector: 'app-aviso-emergencia',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CommonModule],
  template: `
    <div
      *ngIf="emergencia.activo()"
      class="mx-4 mb-3 max-w-xl sm:mx-auto rounded-2xl bg-amber-100 dark:bg-amber-900/40 border border-amber-300 dark:border-amber-700 px-4 py-3"
      role="alert"
    >
      <p class="text-sm font-semibold text-amber-900 dark:text-amber-200">Modo emergencia activado</p>
      <p class="text-xs text-amber-900/90 dark:text-amber-200/90 mt-0.5">
        La app funciona solo en este teléfono, como antes: podés cargar stock normalmente. Lo que cargues queda guardado y
        se sube solo cuando el administrador lo desactive.
      </p>
      <p *ngIf="emergencia.mensaje()" class="text-xs text-amber-900 dark:text-amber-100 mt-1.5 font-medium">
        Motivo: {{ emergencia.mensaje() }}
      </p>
      <p *ngIf="sync.pendientes()" class="text-xs text-amber-900/80 dark:text-amber-200/80 mt-1">
        {{ sync.pendientes() === 1 ? '1 cambio guardado' : sync.pendientes() + ' cambios guardados' }} para subir después.
      </p>
    </div>
  `,
})
export class AvisoEmergenciaComponent {
  emergencia = inject(EmergenciaService);
  sync = inject(SincronizacionService);
}
