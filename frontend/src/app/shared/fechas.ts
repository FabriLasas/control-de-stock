/**
 * Fecha y hora para mostrar en textos (ej. "8/10/2026 13:37"). Con
 * toLocaleString('es-AR') a secas, según el teléfono sale en formato de 12 hs
 * sin "a. m./p. m." y 13:37 se lee "01:37".
 */
export function formatearFechaHora(iso: string): string {
  const fecha = new Date(iso);
  if (isNaN(fecha.getTime())) return iso;
  const dia = fecha.toLocaleDateString('es-AR', { day: 'numeric', month: 'numeric', year: 'numeric' });
  const hora = fecha.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  return `${dia} ${hora}`;
}

/**
 * ISO con la hora local y su desfase (ej. "2026-10-21T22:30:00-03:00") para
 * los Excel. Es el mismo instante que el ISO en UTC, pero quien lea solo el
 * texto ve el día de acá: en UTC, un conteo del domingo a las 22 hs decía lunes.
 */
export function isoLocal(iso: string): string {
  const fecha = new Date(iso);
  if (isNaN(fecha.getTime())) return iso;
  const dos = (n: number) => String(Math.floor(Math.abs(n))).padStart(2, '0');
  const desfase = -fecha.getTimezoneOffset();
  const signo = desfase >= 0 ? '+' : '-';
  return (
    `${fecha.getFullYear()}-${dos(fecha.getMonth() + 1)}-${dos(fecha.getDate())}` +
    `T${dos(fecha.getHours())}:${dos(fecha.getMinutes())}:${dos(fecha.getSeconds())}` +
    `${signo}${dos(desfase / 60)}:${dos(desfase % 60)}`
  );
}
