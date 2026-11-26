import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { LocalStockService } from '../services/local-stock.service';

/** Exige que el telefono ya tenga cargado su nombre y sucursal antes de escanear. */
export const perfilGuard: CanActivateFn = () => {
  const localStock = inject(LocalStockService);
  const router = inject(Router);

  if (localStock.obtenerPerfil()) return true;

  router.navigate(['/perfil']);
  return false;
};
