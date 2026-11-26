export interface NavItem {
  path: string;
  label: string;
  /** Contenido interno de un <svg viewBox="0 0 24 24">, sin el tag svg. */
  icon: string;
}

/**
 * Ítems de la barra de navegación inferior: tres, con nombre fijo. Lo demás
 * se abre desde Inicio (cargar stock, Stock en vivo, avisos) o desde Ajustes
 * (la cuenta, arriba de todo). La navbar, la topbar (flecha de volver) y el
 * gesto de deslizar entre pestañas se arman con esta lista.
 */
export const NAV_ITEMS: NavItem[] = [
  {
    path: '/inicio',
    label: 'Inicio',
    icon: '<path d="M3 11l9-8 9 8"/><path d="M5 10v10h14V10"/>',
  },
  {
    path: '/dashboard',
    label: 'Historial',
    icon: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 3"/>',
  },
  {
    path: '/configuracion',
    label: 'Ajustes',
    icon:
      '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 00.33 1.82l.06.06a2 2 0 11-2.83 2.83l-.06-.06a1.65 1.65 0 00-1.82-.33 1.65 1.65 0 00-1 1.51V21a2 2 0 01-4 0v-.09A1.65 1.65 0 009 19.4a1.65 1.65 0 00-1.82.33l-.06.06a2 2 0 11-2.83-2.83l.06-.06A1.65 1.65 0 004.6 15a1.65 1.65 0 00-1.51-1H3a2 2 0 010-4h.09A1.65 1.65 0 004.6 9a1.65 1.65 0 00-.33-1.82l-.06-.06a2 2 0 112.83-2.83l.06.06A1.65 1.65 0 009 4.6a1.65 1.65 0 001-1.51V3a2 2 0 014 0v.09a1.65 1.65 0 001 1.51 1.65 1.65 0 001.82-.33l.06-.06a2 2 0 112.83 2.83l-.06.06A1.65 1.65 0 0019.4 9a1.65 1.65 0 001.51 1H21a2 2 0 010 4h-.09a1.65 1.65 0 00-1.51 1z"/>',
  },
];

/** Pantallas a las que se entra desde Inicio: mientras se está en ellas, la pestaña marcada es Inicio. */
const DESDE_INICIO = ['/escaner', '/avisos', '/stock-en-vivo'];

/** Qué pestaña de la barra corresponde a una ruta (para marcarla como activa). */
export function pestanaDe(url: string): string | null {
  const ruta = url.split('?')[0];
  if (DESDE_INICIO.some((r) => ruta === r || ruta.startsWith(r + '/'))) return '/inicio';
  return NAV_ITEMS.find((item) => ruta === item.path || ruta.startsWith(item.path + '/'))?.path ?? null;
}
