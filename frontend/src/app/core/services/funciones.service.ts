import { Injectable, signal } from '@angular/core';

export interface FuncionAdicional {
  id: string;
  nombre: string;
  descripcion: string;
}

/** Catálogo de funciones opcionales: cada una vive detrás de su propio switch en "Funciones adicionales". */
export const FUNCIONES_DISPONIBLES: FuncionAdicional[] = [
  {
    id: 'stock-en-vivo',
    nombre: 'Stock en vivo',
    descripcion:
      'Suma un apartado en la navbar para partir de un stock del historial y cargarle entradas, consumos y desperdicios en tiempo real.',
  },
  {
    id: 'comparar-stock-anterior',
    nombre: 'Comparar con el stock anterior',
    descripcion:
      'En la revisión, avisa si un insumo cambió mucho (más del triple o menos de un tercio) respecto del último stock del mismo tipo. En pausa hasta registrar consumos e ingresos.',
  },
];

const CLAVE_FUNCIONES = 'stock_app_funciones_activas';

/** Guarda qué funciones opcionales están prendidas (persistido en este teléfono). */
@Injectable({ providedIn: 'root' })
export class FuncionesService {
  private activasSignal = signal<Set<string>>(this.leer());

  readonly activas = this.activasSignal.asReadonly();

  estaActiva(id: string): boolean {
    return this.activasSignal().has(id);
  }

  alternar(id: string): void {
    const set = new Set(this.activasSignal());
    if (set.has(id)) {
      set.delete(id);
    } else {
      set.add(id);
    }
    this.activasSignal.set(set);
    localStorage.setItem(CLAVE_FUNCIONES, JSON.stringify(Array.from(set)));
  }

  private leer(): Set<string> {
    const raw = localStorage.getItem(CLAVE_FUNCIONES);
    if (!raw) return new Set();
    try {
      const lista = JSON.parse(raw);
      return Array.isArray(lista) ? new Set(lista) : new Set();
    } catch {
      return new Set();
    }
  }
}
