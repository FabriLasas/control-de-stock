import { Component, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { NavigationEnd, Router } from '@angular/router';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { filter } from 'rxjs/operators';
import { NAV_ITEMS, NavItem, pestanaDe } from '../../nav-items';

/**
 * Barra de abajo: Inicio · Historial · Ajustes. La pestaña activa se calcula
 * con pestanaDe() (ej. en "Cargar stock" queda marcada Inicio). Si hay un
 * stock a medio cargar, cargaEnCursoGuard pregunta antes de salir.
 */
@Component({
  selector: 'app-navbar',
  standalone: true,
  imports: [CommonModule],
  template: `
    <nav
      aria-label="Navegación principal"
      class="fixed bottom-0 inset-x-0 z-20 bg-carbon dark:border-t dark:border-white/10 grid grid-cols-3 px-6"
      style="padding-top: 0.6rem; padding-bottom: max(0.75rem, env(safe-area-inset-bottom));"
    >
      <a
        *ngFor="let item of items"
        [attr.href]="item.path"
        (click)="ir($event, item)"
        [attr.aria-current]="activa() === item.path ? 'page' : null"
        class="flex flex-col items-center gap-1 text-xs transition-colors"
        [ngClass]="activa() === item.path ? 'text-cream font-semibold' : 'text-stone-400 font-medium'"
      >
        <span
          class="h-8 w-14 rounded-full flex items-center justify-center transition-colors duration-200"
          [ngClass]="activa() === item.path ? 'bg-cream/15' : ''"
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="w-[22px] h-[22px]" aria-hidden="true" [innerHTML]="icono(item)"></svg>
        </span>
        {{ item.label }}
      </a>
    </nav>
  `,
})
export class NavbarComponent {
  private sanitizer = inject(DomSanitizer);
  private router = inject(Router);

  readonly items = NAV_ITEMS;
  readonly activa = signal(pestanaDe(this.router.url));

  constructor() {
    this.router.events.pipe(filter((e): e is NavigationEnd => e instanceof NavigationEnd)).subscribe((e) => {
      this.activa.set(pestanaDe(e.urlAfterRedirects));
    });
  }

  icono(item: NavItem): SafeHtml {
    return this.sanitizer.bypassSecurityTrustHtml(item.icon);
  }

  ir(evento: MouseEvent, item: NavItem): void {
    evento.preventDefault();
    this.router.navigate([item.path]);
  }
}
