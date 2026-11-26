// Edge Function "admin-usuarios": alta de usuarios, cambio de contraseña y de
// nombre de usuario, y activar/desactivar cuentas. Todo eso necesita la llave
// secreta de Supabase, que vive acá (en el servidor) y nunca en la app ni en
// el panel. Solo responde a un admin activo; cada acción queda limitada a su empresa.
//
// Las reglas de usuarios repiten las de frontend/src/app/core/nube/usuarios.ts:
// si cambian allá, cambiarlas acá.
import { createClient } from 'npm:@supabase/supabase-js@2';

const DOMINIO_USUARIOS = 'usuarios.controlstock.invalid';
const FORMATO_USUARIO = /^[a-z0-9._-]{3,30}$/;
const LARGO_MINIMO_CLAVE = 6;
const BLOQUEO_INDEFINIDO = '876000h'; // ~100 años: cuenta desactivada

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

class ErrorPedido extends Error {
  constructor(readonly estado: number, mensaje: string) {
    super(mensaje);
  }
}

function responder(estado: number, cuerpo: unknown): Response {
  return new Response(JSON.stringify(cuerpo), { status: estado, headers: { ...cors, 'Content-Type': 'application/json' } });
}

function llaveSecreta(): string {
  // Proyectos con las llaves nuevas: SUPABASE_SECRET_KEYS = {"default": "sb_secret_..."}.
  const nuevas = Deno.env.get('SUPABASE_SECRET_KEYS');
  if (nuevas) {
    const llaves = JSON.parse(nuevas) as Record<string, string>;
    if (llaves.default) return llaves.default;
  }
  const vieja = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (vieja) return vieja;
  throw new ErrorPedido(500, 'La función no encuentra la llave secreta del proyecto.');
}

function revisarUsuario(usuario: unknown): string {
  const u = String(usuario ?? '').trim().toLowerCase();
  if (!FORMATO_USUARIO.test(u)) {
    throw new ErrorPedido(400, 'El usuario tiene que tener entre 3 y 30 letras, números, punto, guion o guion bajo (sin espacios ni tildes).');
  }
  return u;
}

function revisarClave(clave: unknown): string {
  const c = String(clave ?? '');
  if (c.length < LARGO_MINIMO_CLAVE) throw new ErrorPedido(400, `La contraseña tiene que tener al menos ${LARGO_MINIMO_CLAVE} caracteres.`);
  return c;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return responder(405, { error: 'Solo POST.' });

  try {
    const admin = createClient(Deno.env.get('SUPABASE_URL')!, llaveSecreta(), { auth: { persistSession: false } });

    // ---- ¿Quién llama? Tiene que ser un admin activo. ----
    const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
    const { data: sesion, error: errorSesion } = await admin.auth.getUser(token);
    if (errorSesion || !sesion.user) throw new ErrorPedido(401, 'La sesión no es válida. Volvé a iniciar sesión.');
    const { data: yo } = await admin.from('usuarios').select('id, empresa_id, rol, activo').eq('id', sesion.user.id).maybeSingle();
    if (!yo || yo.rol !== 'admin' || !yo.activo) throw new ErrorPedido(403, 'Solo un administrador puede administrar usuarios.');

    const pedido = await req.json();
    const accion = String(pedido?.accion ?? '');

    /** El usuario sobre el que se actúa tiene que ser de la misma empresa. */
    const objetivo = async (id: unknown) => {
      const { data } = await admin.from('usuarios').select('id, empresa_id, rol, activo, usuario').eq('id', String(id ?? '')).maybeSingle();
      if (!data || data.empresa_id !== yo.empresa_id) throw new ErrorPedido(404, 'Ese usuario no existe.');
      return data;
    };
    const usuarioLibre = async (usuario: string, salvoId?: string) => {
      const { data } = await admin.from('usuarios').select('id').eq('usuario', usuario).maybeSingle();
      if (data && data.id !== salvoId) throw new ErrorPedido(409, `Ya existe alguien con el usuario "${usuario}".`);
    };

    if (accion === 'crear') {
      const nombre = String(pedido.nombre ?? '').trim();
      if (!nombre) throw new ErrorPedido(400, 'Poné el nombre de la persona.');
      const usuario = revisarUsuario(pedido.usuario);
      const clave = revisarClave(pedido.clave);
      const rol = pedido.rol === 'admin' ? 'admin' : 'encargado';
      const sucursalId = pedido.sucursal_id ? String(pedido.sucursal_id) : null;
      if (rol === 'encargado' && !sucursalId) throw new ErrorPedido(400, 'Un encargado tiene que tener sucursal.');
      if (sucursalId) {
        const { data: suc } = await admin.from('sucursales').select('empresa_id').eq('id', sucursalId).maybeSingle();
        if (!suc || suc.empresa_id !== yo.empresa_id) throw new ErrorPedido(400, 'Esa sucursal no existe.');
      }
      await usuarioLibre(usuario);

      const email = `${usuario}@${DOMINIO_USUARIOS}`;
      const { data: creado, error } = await admin.auth.admin.createUser({ email, password: clave, email_confirm: true, user_metadata: { nombre } });
      if (error || !creado.user) throw new ErrorPedido(400, `No se pudo crear la cuenta: ${error?.message ?? 'sin detalle'}`);

      const { error: errorFila } = await admin.from('usuarios').insert({
        id: creado.user.id,
        empresa_id: yo.empresa_id,
        nombre,
        email,
        usuario,
        rol,
        sucursal_id: rol === 'encargado' ? sucursalId : null,
      });
      if (errorFila) {
        await admin.auth.admin.deleteUser(creado.user.id); // que no quede una cuenta a medias
        throw new ErrorPedido(400, `No se pudo dar de alta: ${errorFila.message}`);
      }
      return responder(200, { ok: true, id: creado.user.id });
    }

    if (accion === 'cambiar_clave') {
      const u = await objetivo(pedido.id);
      const { error } = await admin.auth.admin.updateUserById(u.id, { password: revisarClave(pedido.clave) });
      if (error) throw new ErrorPedido(400, `No se pudo cambiar la contraseña: ${error.message}`);
      return responder(200, { ok: true });
    }

    if (accion === 'cambiar_usuario') {
      const u = await objetivo(pedido.id);
      const usuario = revisarUsuario(pedido.usuario);
      await usuarioLibre(usuario, u.id);
      const email = `${usuario}@${DOMINIO_USUARIOS}`;
      const { error } = await admin.auth.admin.updateUserById(u.id, { email, email_confirm: true });
      if (error) throw new ErrorPedido(400, `No se pudo cambiar el usuario: ${error.message}`);
      const { error: errorFila } = await admin.from('usuarios').update({ usuario, email }).eq('id', u.id);
      if (errorFila) throw new ErrorPedido(400, `No se pudo guardar el usuario: ${errorFila.message}`);
      return responder(200, { ok: true });
    }

    if (accion === 'activar' || accion === 'desactivar') {
      const u = await objetivo(pedido.id);
      const activar = accion === 'activar';
      if (!activar && u.id === yo.id) throw new ErrorPedido(400, 'No podés desactivar tu propia cuenta.');
      // Bloquear la cuenta además de marcarla: así también se corta la sesión abierta.
      const { error } = await admin.auth.admin.updateUserById(u.id, { ban_duration: activar ? 'none' : BLOQUEO_INDEFINIDO });
      if (error) throw new ErrorPedido(400, `No se pudo ${activar ? 'activar' : 'desactivar'}: ${error.message}`);
      const { error: errorFila } = await admin.from('usuarios').update({ activo: activar }).eq('id', u.id);
      if (errorFila) throw new ErrorPedido(400, errorFila.message);
      return responder(200, { ok: true });
    }

    throw new ErrorPedido(400, `Acción desconocida: "${accion}".`);
  } catch (e) {
    const estado = e instanceof ErrorPedido ? e.estado : 500;
    return responder(estado, { error: e instanceof Error ? e.message : String(e) });
  }
});
