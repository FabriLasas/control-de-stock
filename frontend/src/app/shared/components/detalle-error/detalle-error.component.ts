import { ChangeDetectionStrategy, Component, input, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { DetalleError } from '../../../core/nube/errores';

/**
 * Muestra un error de la base central: qué pasó, qué hacer, y el detalle
 * técnico desplegable con un botón para copiarlo y mandárselo a quien
 * mantiene la app.
 */
@Component({
  selector: 'app-detalle-error',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CommonModule],
  template: `
    <div class="rounded-xl bg-primary-50 dark:bg-stone-900 border border-primary-200 dark:border-primary-900 p-3" role="alert">
      <p *ngIf="contexto()" class="text-xs font-semibold text-carbon dark:text-cream mb-0.5">{{ contexto() }}</p>
      <p class="text-sm font-semibold text-primary-700 dark:text-primary-300">{{ error().titulo }}</p>
      <p class="text-xs text-carbon dark:text-cream mt-0.5">{{ error().mensaje }}</p>

      <details class="mt-2 group">
        <summary class="text-xs font-medium text-stone-500 dark:text-stone-400 cursor-pointer select-none">Detalle técnico</summary>
        <p class="mt-1.5 text-[11px] leading-snug font-mono break-words text-stone-600 dark:text-stone-300 bg-white/70 dark:bg-stone-800 rounded-lg p-2">
          {{ error().tecnico }} · {{ error().fecha | date: 'dd/MM/yy HH:mm:ss' }}
        </p>
        <button type="button" (click)="copiar()" class="mt-1.5 text-xs font-semibold text-carbon dark:text-cream underline">
          {{ copiado() ? 'Copiado ✓' : 'Copiar detalle' }}
        </button>
      </details>

      <ng-content></ng-content>
    </div>
  `,
})
export class DetalleErrorComponent {
  error = input.required<DetalleError>();
  /** Opcional: a qué se refiere (ej. "Stock General · Centro · 8/10 13:37"). */
  contexto = input<string>('');

  copiado = signal(false);

  async copiar(): Promise<void> {
    const e = this.error();
    const texto = [this.contexto(), `${e.titulo}: ${e.mensaje}`, e.tecnico, e.fecha].filter(Boolean).join('\n');
    try {
      await navigator.clipboard.writeText(texto);
      this.copiado.set(true);
      setTimeout(() => this.copiado.set(false), 2000);
    } catch {
      // Sin permiso de portapapeles: el texto igual queda a la vista para copiarlo a mano.
    }
  }
}
