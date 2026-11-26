import { inject } from '@angular/core';
import { CanDeactivateFn } from '@angular/router';
import { TransicionService } from '../services/transicion.service';
import { DialogoService } from '../services/dialogo.service';

/**
 * Mientras se carga o corrige un stock, el conteo vive solo en memoria: salir
 * de la pantalla lo pierde. Esta guarda pregunta antes de salir, venga de donde
 * venga la salida (barra de abajo, flecha de volver, gesto de deslizar o el
 * botón "atrás" del celular). El scanner avisa que hay una carga en curso con
 * TransicionService.bloquearSwipe.
 */
export const cargaEnCursoGuard: CanDeactivateFn<unknown> = async () => {
  const transicion = inject(TransicionService);
  if (!transicion.bloquearSwipe()) return true;
  const salir = await inject(DialogoService).confirmar(
    'Estás cargando un stock. Si salís ahora, se pierde lo cargado.\n\n¿Salir igual?',
    'Salir'
  );
  if (salir) transicion.bloquearSwipe.set(false);
  return salir;
};
