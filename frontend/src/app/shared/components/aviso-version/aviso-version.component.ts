import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { VersionService } from '../../../core/services/version.service';

/**
 * Aviso de "hay una versión nueva de la app", arriba de todas las pantallas.
 * El link abre el navegador del teléfono, que descarga el APK; "Más tarde" lo
 * esconde 24 hs (no aparece si la versión está marcada como obligatoria).
 */
@Component({
  selector: 'app-aviso-version',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CommonModule],
  template: `
    <div
      *ngIf="version.mostrarAviso() as v"
      class="mx-4 mb-3 max-w-xl sm:mx-auto rounded-2xl bg-carbon text-cream dark:bg-cream dark:text-carbon px-4 py-3 shadow"
      role="status"
    >
      <div class="flex items-start gap-3">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="w-5 h-5 mt-0.5 shrink-0" aria-hidden="true">
          <path d="M12 3v12m0 0l-4-4m4 4l4-4" /><path d="M4 17v2a2 2 0 002 2h12a2 2 0 002-2v-2" />
        </svg>
        <div class="min-w-0 flex-1">
          <p class="text-sm font-semibold">Hay una versión nueva de la app ({{ v.version }})</p>
          <p *ngIf="v.notas" class="text-xs opacity-80 mt-0.5">{{ v.notas }}</p>
          <p class="text-xs opacity-80 mt-0.5">Tenés la {{ version.instalada }}. Se instala encima: no se pierde nada de lo cargado.</p>
        </div>
      </div>
      <div class="flex gap-2 mt-3">
        <a
          *ngIf="v.urlDescarga; else sinLink"
          [href]="v.urlDescarga"
          target="_blank"
          rel="noopener"
          class="flex-1 text-center py-2 rounded-lg bg-primary-600 text-white text-sm font-semibold"
        >
          Descargar
        </a>
        <ng-template #sinLink>
          <p class="flex-1 text-xs opacity-80 self-center">Pedile el archivo nuevo al administrador.</p>
        </ng-template>
        <button
          *ngIf="!v.obligatoria"
          type="button"
          (click)="version.posponer()"
          class="px-4 py-2 rounded-lg text-sm font-medium bg-white/10 dark:bg-carbon/10"
        >
          Más tarde
        </button>
      </div>
    </div>
  `,
})
export class AvisoVersionComponent {
  version = inject(VersionService);
}
