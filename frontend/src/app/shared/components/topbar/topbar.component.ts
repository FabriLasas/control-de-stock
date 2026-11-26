import { Component, inject, signal } from '@angular/core';
import { CommonModule, Location } from '@angular/common';
import { NavigationEnd, Router } from '@angular/router';
import { filter } from 'rxjs/operators';
import { NAV_ITEMS, pestanaDe } from '../../nav-items';
import { TransicionService } from '../../../core/services/transicion.service';

/**
 * Flecha de "volver" arriba a la izquierda. Solo se muestra cuando la
 * pantalla actual no es una de las pestañas de la barra de abajo (a esas se
 * llega tocando la barra, no "hacia adelante"). En pantallas con pasos
 * (cargar stock) primero retrocede un paso; si hay un stock a medio cargar,
 * cargaEnCursoGuard pregunta antes de salir.
 */
@Component({
  selector: 'app-topbar',
  standalone: true,
  imports: [CommonModule],
  template: `
    <header
      *ngIf="mostrarVolver()"
      class="sticky top-0 z-20 bg-carbon px-4 flex items-center"
      style="padding-top: max(0.5rem, env(safe-area-inset-top)); padding-bottom: 0.5rem;"
    >
      <button type="button" (click)="volver()" class="text-cream p-1 -ml-1" aria-label="Volver">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="w-6 h-6" aria-hidden="true">
          <path d="M15 18l-6-6 6-6" />
        </svg>
      </button>
    </header>
  `,
})
export class TopbarComponent {
  private router = inject(Router);
  private location = inject(Location);
  private transicion = inject(TransicionService);

  // Las pestañas de la barra no llevan flecha; "/perfil" tampoco: es la pantalla de
  // bienvenida (primera vez en el teléfono), no hay a dónde volver.
  private rutasPrincipales = new Set([...NAV_ITEMS.map((item) => item.path), '/perfil']);
  private urlActual = signal(this.router.url);
  /** Pantallas recorridas en esta sesión: con 1 sola no hay "atrás" (se entró directo, ej. desde una notificación). */
  private navegaciones = 0;

  constructor() {
    this.router.events.pipe(filter((evento) => evento instanceof NavigationEnd)).subscribe(() => {
      this.navegaciones++;
      this.urlActual.set(this.router.url);
    });
  }

  mostrarVolver(): boolean {
    const ruta = this.urlActual().split('?')[0];
    return ruta !== '/' && !this.rutasPrincipales.has(ruta);
  }

  volver(): void {
    if (this.transicion.volverDentro?.()) return;
    if (this.navegaciones > 1) {
      this.location.back();
    } else {
      this.router.navigate([pestanaDe(this.urlActual()) ?? '/inicio']);
    }
  }
}
