/**
 * Errores de la base central explicados para el usuario. Cada error dice:
 *  - qué tipo de problema es (sin señal, sesión vencida, permisos, base sin
 *    actualizar, dato mal cargado, falla del servidor),
 *  - qué hacer,
 *  - y un detalle técnico (paso, código HTTP, código de la base, mensaje
 *    original) para poder diagnosticar algo que no se previó.
 */

export type TipoErrorNube =
  | 'conexion'
  | 'sesion'
  | 'permiso'
  | 'base-desactualizada'
  | 'dato-invalido'
  | 'servidor'
  | 'desconocido';

export interface DetalleError {
  tipo: TipoErrorNube;
  titulo: string; // corto, para listas y avisos
  mensaje: string; // qué pasó y qué hacer
  tecnico: string; // para diagnosticar (se puede copiar y mandar)
  fecha: string; // ISO
}

export class ErrorNube extends Error {
  constructor(readonly detalle: DetalleError) {
    super(detalle.mensaje);
  }
}

/** Forma común de los errores de Supabase (PostgREST, Auth) y de cualquier Error. */
interface ErrorCrudo {
  message?: string;
  code?: string;
  details?: string;
  hint?: string;
  status?: number;
  name?: string;
}

const TITULOS: Record<TipoErrorNube, string> = {
  conexion: 'Sin conexión con el servidor',
  sesion: 'La sesión venció',
  permiso: 'Sin permiso para este cambio',
  'base-desactualizada': 'La base no está actualizada',
  'dato-invalido': 'Hay un dato mal cargado',
  servidor: 'Falla del servidor',
  desconocido: 'Error inesperado',
};

/** Crea un error de "dato mal cargado" detectado en el teléfono, antes de mandarlo. */
export function errorDeDato(
  paso: string,
  mensaje: string,
  queHacer = 'Corregilo editando el stock (si todavía se puede) o avisale al administrador.'
): ErrorNube {
  return new ErrorNube({
    tipo: 'dato-invalido',
    titulo: TITULOS['dato-invalido'],
    mensaje: `${mensaje} ${queHacer}`,
    tecnico: `Paso: ${paso} · Detectado en el teléfono antes de enviar · ${mensaje}`,
    fecha: new Date().toISOString(),
  });
}

/**
 * Traduce cualquier error (de Supabase, de red o de la app) a un DetalleError.
 * `paso` = qué se estaba haciendo (ej. "Subir los insumos del stock").
 * `status` = código HTTP de la respuesta, si se conoce.
 */
export function interpretarError(error: unknown, paso: string, status?: number): DetalleError {
  if (error instanceof ErrorNube) return error.detalle;

  const crudo: ErrorCrudo =
    error instanceof Error
      ? { message: error.message, name: error.name, ...(error as ErrorCrudo) }
      : typeof error === 'object' && error
        ? (error as ErrorCrudo)
        : { message: String(error) };

  const http = status ?? crudo.status;
  const codigo = crudo.code ?? '';
  const texto = `${crudo.message ?? ''} ${crudo.details ?? ''}`;
  const { tipo, mensaje, titulo } = clasificar(http, codigo, texto, crudo.name ?? '');

  const partesTecnicas = [
    `Paso: ${paso}`,
    http ? `HTTP ${http}` : 'Sin respuesta HTTP',
    codigo && `Código: ${codigo}`,
    crudo.message && `Mensaje: ${crudo.message}`,
    crudo.details && `Detalle: ${crudo.details}`,
    crudo.hint && `Sugerencia: ${crudo.hint}`,
  ].filter(Boolean);

  return {
    tipo,
    titulo: titulo ?? TITULOS[tipo],
    mensaje,
    tecnico: partesTecnicas.join(' · '),
    fecha: new Date().toISOString(),
  };
}

function clasificar(
  http: number | undefined,
  codigo: string,
  texto: string,
  nombre: string
): { tipo: TipoErrorNube; mensaje: string; titulo?: string } {
  // --- Login (Supabase Auth) ---
  if (codigo === 'invalid_credentials' || /invalid login credentials/i.test(texto)) {
    return { tipo: 'sesion', titulo: 'No se pudo iniciar sesión', mensaje: 'Email o contraseña incorrectos.' };
  }
  if (codigo === 'email_not_confirmed' || /email not confirmed/i.test(texto)) {
    return { tipo: 'sesion', titulo: 'No se pudo iniciar sesión', mensaje: 'Falta confirmar el email de esta cuenta. Pedile al administrador que la confirme.' };
  }
  if (codigo === 'user_banned') {
    return { tipo: 'permiso', mensaje: 'Esta cuenta está bloqueada. Hablá con el administrador.' };
  }

  // --- Sin señal / no se llegó al servidor ---
  if (
    http === 0 ||
    nombre === 'AuthRetryableFetchError' ||
    /failed to fetch|network ?error|load failed|fetcherror|networkerror|timed? ?out/i.test(texto)
  ) {
    return { tipo: 'conexion', mensaje: 'No se pudo llegar al servidor. Se vuelve a intentar solo cuando haya señal.' };
  }

  // --- Sesión vencida o inválida ---
  if (http === 401 || /^PGRST30[1-3]$/.test(codigo) || /jwt|token/i.test(texto)) {
    return { tipo: 'sesion', mensaje: 'Tu sesión venció o no es válida. Cerrá sesión y volvé a entrar.' };
  }

  // --- Permisos (reglas de la base) ---
  if (http === 403 || codigo === '42501' || /row-level security|permission denied/i.test(texto)) {
    return {
      tipo: 'permiso',
      mensaje:
        'La base rechazó el cambio porque tu usuario no tiene permiso (por ejemplo: cargar en otra sucursal, o editar un stock pasadas las 24 hs). Si creés que es un error, avisale al administrador.',
    };
  }

  // --- Base sin actualizar: falta una tabla, columna o función (típico 404) ---
  if (
    http === 404 ||
    ['PGRST202', 'PGRST204', 'PGRST205', '42P01', '42703', '42883'].includes(codigo) ||
    /does not exist|could not find/i.test(texto)
  ) {
    return {
      tipo: 'base-desactualizada',
      mensaje: 'A la base central le falta algo que esta versión de la app necesita (una tabla, columna o función). Falta aplicar una actualización de la base: avisale al administrador.',
    };
  }

  // --- Datos que la base no acepta ---
  if (/^2[23]/.test(codigo) || http === 409 || http === 422) {
    return { tipo: 'dato-invalido', mensaje: explicarDatoInvalido(codigo, texto) };
  }

  // --- Demasiados intentos ---
  if (http === 429 || codigo === 'over_request_rate_limit') {
    return { tipo: 'servidor', mensaje: 'Demasiados intentos seguidos. Esperá unos minutos y probá de nuevo.' };
  }

  // --- Falla del servidor ---
  if ((http && http >= 500) || /^PGRST00/.test(codigo)) {
    return { tipo: 'servidor', mensaje: 'El servidor de la base tuvo un problema. Se vuelve a intentar solo; si sigue, avisale al administrador.' };
  }

  return { tipo: 'desconocido', mensaje: 'Pasó algo que la app no tenía previsto. Mandale el detalle técnico al administrador.' };
}

function explicarDatoInvalido(codigo: string, texto: string): string {
  switch (codigo) {
    case '22003':
      return 'Hay un número demasiado grande para guardar en la base.';
    case '22P02':
    case '22007':
    case '22008':
      return 'Hay un valor con un formato que la base no entiende (un número o una fecha mal escritos).';
    case '23502':
      return 'Falta un dato obligatorio.';
    case '23503':
      return 'El stock hace referencia a algo que no existe en la base (una sucursal, un usuario o un stock borrado).';
    case '23505':
      return 'Ese dato ya existe en la base (está duplicado).';
    case '23514':
      return `Un valor no cumple las reglas de la base${/cantidad/i.test(texto) ? ' (una cantidad tiene que ser mayor a 0)' : ''}.`;
    default:
      return 'La base no aceptó uno de los datos del stock.';
  }
}
