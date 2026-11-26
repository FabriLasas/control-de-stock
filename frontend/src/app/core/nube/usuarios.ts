/**
 * Nombres de usuario. Supabase Auth exige un mail por cuenta, así que cada
 * usuario tiene uno interno armado con su nombre de usuario
 * ("norte" → "norte@usuarios.controlstock.invalid"). Nadie lo ve ni lo usa:
 * en la app y en el panel se entra con usuario y contraseña.
 *
 * ".invalid" es un dominio reservado que no existe (RFC 2606): un mail a esa
 * dirección no le llega nunca a nadie, así que nadie puede "recuperar" una
 * cuenta por mail.
 *
 * La Edge Function admin-usuarios repite estas reglas (no puede importar este
 * archivo): si cambian acá, cambiarlas allá.
 */

export const DOMINIO_USUARIOS = 'usuarios.controlstock.invalid';
const FORMATO_USUARIO = /^[a-z0-9._-]{3,30}$/;
export const LARGO_MINIMO_CLAVE = 6;

/** "Juan Pérez " → "juan.perez" (sin tildes, minúsculas, espacios → punto). */
export function normalizarUsuario(texto: string): string {
  return (texto ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim()
    .replace(/\s+/g, '.')
    .replace(/[^a-z0-9._-]/g, '');
}

/** Error en texto si el usuario no sirve, o null si está bien. */
export function revisarUsuario(usuario: string): string | null {
  if (!usuario) return 'Poné un nombre de usuario.';
  if (usuario.length < 3) return 'El usuario tiene que tener al menos 3 letras o números.';
  if (usuario.length > 30) return 'El usuario puede tener hasta 30 caracteres.';
  if (!FORMATO_USUARIO.test(usuario)) return 'El usuario solo puede tener letras, números, punto, guion o guion bajo (sin espacios ni tildes).';
  return null;
}

export function revisarClave(clave: string): string | null {
  if ((clave ?? '').length < LARGO_MINIMO_CLAVE) return `La contraseña tiene que tener al menos ${LARGO_MINIMO_CLAVE} caracteres.`;
  return null;
}

/** Mail interno de la cuenta de un usuario. */
export function emailDeUsuario(usuario: string): string {
  return `${normalizarUsuario(usuario)}@${DOMINIO_USUARIOS}`;
}

/**
 * Lo que se escribe en "Usuario" al iniciar sesión → mail para Supabase. Si
 * tiene "@" es un mail de verdad (cuentas creadas antes de los usuarios por nombre).
 */
export function emailParaIniciarSesion(entrada: string): string {
  const texto = (entrada ?? '').trim();
  return texto.includes('@') ? texto : emailDeUsuario(texto);
}

/** Usuario sugerido a partir del nombre ("Encargado Norte" → "encargado.norte"). */
export function sugerirUsuario(nombre: string): string {
  return normalizarUsuario(nombre).slice(0, 30);
}

/** Contraseña fácil de dictar (sin letras que se confunden: l/1, O/0). */
export function generarClave(largo = 8): string {
  const letras = 'abcdefghjkmnpqrstuvwxyz';
  const numeros = '23456789';
  const azar = (n: number) => crypto.getRandomValues(new Uint32Array(1))[0] % n;
  let clave = '';
  for (let i = 0; i < largo; i++) clave += i % 3 === 2 ? numeros[azar(numeros.length)] : letras[azar(letras.length)];
  return clave;
}
