import { ApplicationConfig, provideZoneChangeDetection } from '@angular/core';
import { provideRouter, withRouterConfig } from '@angular/router';
import { routes } from './app.routes';

export const appConfig: ApplicationConfig = {
  providers: [
    provideZoneChangeDetection({ eventCoalescing: true }),
    // 'computed': si cargaEnCursoGuard cancela un "atrás", el historial vuelve a
    // su lugar. Con el valor por defecto quedaba corrido y el siguiente "atrás"
    // iba a una pantalla vieja en vez de a Inicio.
    provideRouter(routes, withRouterConfig({ canceledNavigationResolution: 'computed' })),
  ],
};
