import { Injectable, signal } from '@angular/core';

export interface DialogoActivo {
  mensaje: string;
  tipo: 'confirmar' | 'alertar';
  textoConfirmar: string;
  resolver: (valor: boolean) => void;
}

/**
 * Reemplaza a confirm()/alert() nativos (la ventanita gris del sistema, sin
 * relación visual con la app) por un modal propio. Se usa como cualquier
 * confirm()/alert(): `await this.dialogo.confirmar('¿Seguro?')` devuelve
 * true/false; `await this.dialogo.alertar('Mensaje')` se resuelve al cerrar.
 * El modal en sí se dibuja una sola vez en app.component.ts, leyendo
 * `dialogoActual()`.
 */
@Injectable({ providedIn: 'root' })
export class DialogoService {
  dialogoActual = signal<DialogoActivo | null>(null);

  confirmar(mensaje: string, textoConfirmar = 'Confirmar'): Promise<boolean> {
    return new Promise((resolve) => {
      this.dialogoActual.set({ mensaje, tipo: 'confirmar', textoConfirmar, resolver: resolve });
    });
  }

  alertar(mensaje: string): Promise<void> {
    return new Promise((resolve) => {
      this.dialogoActual.set({ mensaje, tipo: 'alertar', textoConfirmar: 'Aceptar', resolver: () => resolve() });
    });
  }

  responder(valor: boolean): void {
    const dialogo = this.dialogoActual();
    if (!dialogo) return;
    this.dialogoActual.set(null);
    dialogo.resolver(valor);
  }
}
