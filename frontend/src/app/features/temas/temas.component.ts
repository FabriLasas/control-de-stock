import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Tema, ThemeService } from '../../core/services/theme.service';

/** Aspecto de la app: modo claro u oscuro. */
@Component({
  selector: 'app-temas',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CommonModule],
  template: `
    <div class="max-w-xl mx-auto px-4 py-6">
      <h1 class="text-2xl font-bold text-carbon dark:text-cream mb-6">Aspecto</h1>

      <div class="bg-white dark:bg-stone-800 rounded-2xl shadow p-4">
        <p class="text-xs text-stone-500 dark:text-stone-400 mb-4">Elegí cómo se ve la app en este teléfono.</p>

        <div class="grid grid-cols-2 gap-3">
          <button
            type="button"
            (click)="elegir('claro')"
            class="rounded-xl border-2 p-3 text-left transition-colors"
            [class.border-primary-600]="tema.tema() === 'claro'"
            [class.border-stone-300]="tema.tema() !== 'claro'"
            [class.dark:border-stone-600]="tema.tema() !== 'claro'"
          >
            <div class="w-full h-16 rounded-lg bg-gray-100 border border-stone-300 mb-2 flex items-center justify-center gap-1 overflow-hidden">
              <span class="w-6 h-10 rounded bg-white shadow-sm"></span>
              <span class="w-6 h-10 rounded bg-white shadow-sm"></span>
            </div>
            <p class="text-sm font-semibold text-carbon dark:text-cream">Claro</p>
            <p *ngIf="tema.tema() === 'claro'" class="text-xs text-primary-600 font-medium">Activo</p>
          </button>

          <button
            type="button"
            (click)="elegir('oscuro')"
            class="rounded-xl border-2 p-3 text-left transition-colors"
            [class.border-primary-600]="tema.tema() === 'oscuro'"
            [class.border-stone-300]="tema.tema() !== 'oscuro'"
            [class.dark:border-stone-600]="tema.tema() !== 'oscuro'"
          >
            <div class="w-full h-16 rounded-lg bg-stone-900 border border-stone-700 mb-2 flex items-center justify-center gap-1 overflow-hidden">
              <span class="w-6 h-10 rounded bg-stone-800 shadow-sm"></span>
              <span class="w-6 h-10 rounded bg-stone-800 shadow-sm"></span>
            </div>
            <p class="text-sm font-semibold text-carbon dark:text-cream">Oscuro</p>
            <p *ngIf="tema.tema() === 'oscuro'" class="text-xs text-primary-600 font-medium">Activo</p>
          </button>
        </div>
      </div>
    </div>
  `,
})
export class TemasComponent {
  protected tema = inject(ThemeService);

  elegir(t: Tema): void {
    this.tema.establecer(t);
  }
}
