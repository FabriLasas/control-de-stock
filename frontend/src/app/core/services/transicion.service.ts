import { Injectable, signal } from '@angular/core';

/**
 * Coordina con app.component.ts la dirección del deslizamiento entre
 * pantallas cuando la navegación no vino de un tap (adelante) ni de un
 * gesto del sistema/flecha "volver" (atrás), por ejemplo, el swipe manual
 * entre pestañas de la navbar. Se setea justo antes de navegar y
 * app.component.ts la consume (y resetea) en el próximo NavigationEnd.
 */
@Injectable({ providedIn: 'root' })
export class TransicionService {
  direccionForzada = signal<'atras' | 'adelante' | null>(null);

  /**
   * Apaga el swipe entre pestañas mientras hay trabajo sin guardar en pantalla
   * (ej. un conteo de stock a medio cargar). Sin esto, un deslizamiento
   * horizontal apenas torcido mientras se scrollea la lista de insumos
   * navegaba a otra pestaña y se perdían todas las cantidades cargadas.
   */
  bloquearSwipe = signal(false);

  /**
   * Pantallas con pasos internos (el asistente de carga de stock) registran
   * acá cómo retroceder un paso. La flecha de la topbar la llama primero: si
   * devuelve true ya retrocedió dentro de la pantalla; si no, sale de ella.
   */
  volverDentro: (() => boolean) | null = null;
}
