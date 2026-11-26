import { Injectable, signal } from '@angular/core';

export type Tema = 'claro' | 'oscuro';

const CLAVE_TEMA = 'stock_app_tema';

/** Modo claro/oscuro de la app: se guarda en el teléfono y se aplica como clase en <html>. */
@Injectable({ providedIn: 'root' })
export class ThemeService {
  tema = signal<Tema>(this.leerGuardado());

  constructor() {
    this.aplicar(this.tema());
  }

  establecer(tema: Tema): void {
    this.tema.set(tema);
    localStorage.setItem(CLAVE_TEMA, tema);
    this.aplicar(tema);
  }

  private leerGuardado(): Tema {
    return localStorage.getItem(CLAVE_TEMA) === 'oscuro' ? 'oscuro' : 'claro';
  }

  private aplicar(tema: Tema): void {
    document.documentElement.classList.toggle('dark', tema === 'oscuro');
  }
}
