import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { FuncionesService } from '../services/funciones.service';

/** Bloquea /stock-en-vivo si la función opcional no está prendida en Funciones adicionales. */
export const stockEnVivoGuard: CanActivateFn = () => {
  const funciones = inject(FuncionesService);
  const router = inject(Router);

  if (funciones.estaActiva('stock-en-vivo')) return true;

  router.navigate(['/inicio']);
  return false;
};
