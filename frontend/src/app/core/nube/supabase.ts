import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { ErrorNube, interpretarError } from './errores';
import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from './supabase.config';

/**
 * Base central (Supabase). La URL y la "publishable key" salen de
 * supabase.config.ts, que no se sube al repositorio (ver supabase.config.example.ts).
 * La publishable key no da acceso a nada por sí sola: lo que protege los datos son
 * las reglas RLS de la base (backend/db/schema.sql), que miran quién inició sesión.
 * La clave "secret" nunca va en la app.
 */
export { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL };

let cliente: SupabaseClient | null = null;

/** Cliente único; la sesión queda guardada en el teléfono y se renueva sola. */
export function supabase(): SupabaseClient {
  cliente ??= createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
  });
  return cliente;
}

/**
 * Ejecuta una consulta a la base y, si falla (por la respuesta o porque no
 * hubo respuesta), lanza un ErrorNube que dice en qué `paso` fue, con el
 * código HTTP y el de la base.
 */
export async function ejecutar<R extends { data: unknown; error: unknown; status?: number }>(
  paso: string,
  consulta: PromiseLike<R>
): Promise<R['data']> {
  let respuesta: R;
  try {
    respuesta = await consulta;
  } catch (e) {
    throw new ErrorNube(interpretarError(e, paso));
  }
  if (respuesta.error) throw new ErrorNube(interpretarError(respuesta.error, paso, respuesta.status));
  return respuesta.data;
}
