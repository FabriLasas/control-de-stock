/** Rango unicode de los acentos/tildes que deja `normalize('NFD')` sueltos. */
const ACENTOS = /[̀-ͯ]/g;

/** Deja el texto comparable: sin acentos, en minúsculas y sin espacios de sobra. */
export function normalizarTexto(texto: string | undefined | null): string {
  return (texto ?? '')
    .normalize('NFD')
    .replace(ACENTOS, '')
    .toLowerCase()
    .trim();
}

/**
 * true si TODAS las palabras que escribió el usuario aparecen en alguno de los
 * campos, en cualquier orden y sin importar acentos ni mayúsculas.
 *
 * Antes se comparaba con un `includes` del texto completo, así que la búsqueda
 * solo encontraba coincidencias exactas y en el mismo orden: "papas 2,5" no
 * encontraba "Papas congeladas (bolsa 2,5 kg)" porque no es una porción
 * contigua del nombre. Con esto, cada palabra se busca por separado.
 */
export function coincideBusqueda(busqueda: string, ...campos: (string | undefined | null)[]): boolean {
  const palabras = normalizarTexto(busqueda).split(/\s+/).filter(Boolean);
  if (!palabras.length) return true;

  const texto = campos.map((campo) => normalizarTexto(campo)).join(' ');
  return palabras.every((palabra) => texto.includes(palabra));
}
