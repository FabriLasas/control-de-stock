import { Component, EventEmitter, Output } from '@angular/core';

/**
 * Menú compacto (compartir / eliminar) que aparece al mantener apretada una
 * fila de stock. El que lo usa decide cuándo mostrarlo (*ngIf) y qué hacer
 * en cada acción; este componente solo dibuja los dos botones.
 */
@Component({
  selector: 'app-menu-acciones-stock',
  standalone: true,
  template: `
    <div
      class="absolute top-2 right-2 flex gap-1 bg-white dark:bg-stone-700 rounded-lg shadow-lg border border-stone-200 dark:border-stone-600 p-1 z-10"
      (click)="$event.stopPropagation()"
    >
      <button type="button" (click)="compartir.emit()" aria-label="Compartir" class="p-2 rounded-lg hover:bg-stone-100 dark:hover:bg-stone-600 text-carbon dark:text-cream">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="w-5 h-5">
          <circle cx="18" cy="5" r="3" />
          <circle cx="6" cy="12" r="3" />
          <circle cx="18" cy="19" r="3" />
          <line x1="8.6" y1="10.5" x2="15.4" y2="6.5" />
          <line x1="8.6" y1="13.5" x2="15.4" y2="17.5" />
        </svg>
      </button>
      <button type="button" (click)="eliminar.emit()" aria-label="Eliminar" class="p-2 rounded-lg hover:bg-red-50 text-red-600">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="w-5 h-5">
          <polyline points="3 6 5 6 21 6" />
          <path d="M19 6l-1 14a2 2 0 01-2 2H8a2 2 0 01-2-2L5 6" />
          <path d="M10 11v6" />
          <path d="M14 11v6" />
          <path d="M9 6V4a1 1 0 011-1h4a1 1 0 011 1v2" />
        </svg>
      </button>
    </div>
  `,
})
export class MenuAccionesStockComponent {
  @Output() compartir = new EventEmitter<void>();
  @Output() eliminar = new EventEmitter<void>();
}
