/**
 * Versión de la app (mayor.menor.parche). Es la ÚNICA fuente: Android la lee
 * de acá al compilar el APK (android/app/build.gradle), y la app la compara
 * contra la última publicada en la base (tabla version_app) para avisar si
 * hay una nueva. Subirla en cada APK que se reparta.
 */
export const VERSION_APP = '1.3.0';

/** >0 si a es más nueva que b, <0 si es más vieja, 0 si son iguales ("1.10.0" > "1.9.3"). */
export function compararVersiones(a: string, b: string): number {
  const pa = a.split('.').map((n) => parseInt(n, 10) || 0);
  const pb = b.split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const diferencia = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (diferencia) return diferencia;
  }
  return 0;
}
