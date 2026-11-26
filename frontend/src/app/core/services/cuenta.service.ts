import { computed, inject, Injectable, signal } from '@angular/core';
import { ejecutar, supabase } from '../nube/supabase';
import { emailParaIniciarSesion } from '../nube/usuarios';
import { DetalleError, ErrorNube, interpretarError } from '../nube/errores';
import { LocalStockService } from './local-stock.service';

export interface UsuarioNube {
  id: string;
  empresaId: string;
  nombre: string;
  email: string;
  usuario: string | null; // nombre de usuario para entrar (null = entra con el mail)
  rol: 'admin' | 'encargado';
  sucursalId: string | null;
}

export interface SucursalNube {
  id: string;
  nombre: string;
}

interface CuentaGuardada {
  usuario: UsuarioNube;
  sucursales: SucursalNube[];
}

const CLAVE_CUENTA = 'stock_app_cuenta';

/**
 * Cuenta del usuario en la base central. Es opcional: sin iniciar sesión la
 * app funciona como siempre (todo queda en el teléfono). Con sesión, el
 * perfil (nombre + sucursal) sale de la cuenta y los stocks se suben solos
 * (ver SincronizacionService).
 *
 * Los datos de la cuenta se guardan también en el teléfono para que la app
 * sepa quién es aunque arranque sin señal; se refrescan al volver la conexión.
 */
@Injectable({ providedIn: 'root' })
export class CuentaService {
  private localStock = inject(LocalStockService);

  private guardada = signal<CuentaGuardada | null>(this.leer());
  readonly usuario = computed(() => this.guardada()?.usuario ?? null);
  readonly sucursales = computed(() => this.guardada()?.sucursales ?? []);
  readonly esAdmin = computed(() => this.usuario()?.rol === 'admin');
  /** Último error al refrescar la cuenta en segundo plano (no se muestran los de falta de señal). */
  readonly errorCuenta = signal<DetalleError | null>(null);

  constructor() {
    supabase().auth.onAuthStateChange((evento) => {
      // Sesión vencida o revocada desde el panel: deja de estar logueado.
      if (evento === 'SIGNED_OUT') this.olvidar();
    });
    if (this.usuario()) void this.refrescar();
  }

  /** `usuario`: el nombre de usuario (o el mail, en cuentas que todavía no tienen usuario). */
  async iniciarSesion(usuario: string, password: string): Promise<void> {
    await ejecutar('Iniciar sesión', supabase().auth.signInWithPassword({ email: emailParaIniciarSesion(usuario), password }));
    try {
      await this.refrescar(true);
    } catch (e) {
      await supabase().auth.signOut();
      this.olvidar();
      throw e;
    }
  }

  async cerrarSesion(): Promise<void> {
    this.olvidar();
    await supabase().auth.signOut().catch(() => undefined); // sin señal igual se desloguea en el teléfono
  }

  /**
   * Trae de nuevo el usuario y las sucursales (por si el admin cambió el rol,
   * la sucursal o lo desactivó). Sin señal no hace nada y se queda con lo guardado.
   * `estricto` = propagar errores (al iniciar sesión hay que mostrarlos).
   */
  async refrescar(estricto = false): Promise<void> {
    try {
      // Con el token vencido y sin señal, getSession devuelve error: eso no es
      // "deslogueado", hay que conservar la cuenta y probar más tarde.
      const sesion = await ejecutar('Leer la sesión guardada', supabase().auth.getSession());
      const uid = sesion.session?.user.id;
      if (!uid) {
        this.olvidar();
        return;
      }

      const fila = await ejecutar(
        'Leer tu usuario',
        // '*' y no la lista de columnas: si la base todavía no tiene "usuario" (actualización 006), el login sigue andando.
        supabase().from('usuarios').select('*').eq('id', uid).maybeSingle()
      );
      if (!fila || !fila.activo) {
        await supabase().auth.signOut();
        this.olvidar();
        throw new ErrorNube({
          tipo: 'permiso',
          titulo: 'Cuenta no habilitada',
          mensaje: !fila
            ? 'Tu usuario existe pero todavía no está dado de alta en la app. Pedile al administrador que lo habilite.'
            : 'Tu usuario está desactivado. Hablá con el administrador.',
          tecnico: `Paso: Leer tu usuario · ${!fila ? 'Sin fila en la tabla usuarios' : 'usuarios.activo = false'} para el id ${uid}`,
          fecha: new Date().toISOString(),
        });
      }

      const sucursales = await ejecutar(
        'Leer las sucursales',
        supabase().from('sucursales').select('id, nombre').eq('activa', true).order('nombre')
      );

      const cuenta: CuentaGuardada = {
        usuario: {
          id: fila.id,
          empresaId: fila.empresa_id,
          nombre: fila.nombre,
          email: fila.email,
          usuario: fila.usuario ?? null,
          rol: fila.rol,
          sucursalId: fila.sucursal_id,
        },
        sucursales: sucursales ?? [],
      };
      localStorage.setItem(CLAVE_CUENTA, JSON.stringify(cuenta));
      this.guardada.set(cuenta);
      this.aplicarPerfil(cuenta);
      this.errorCuenta.set(null);
    } catch (e) {
      const detalle = interpretarError(e, 'Actualizar los datos de tu cuenta');
      if (estricto) throw new ErrorNube(detalle);
      // Sin señal es normal (se reintenta al volver); cualquier otra cosa se muestra.
      if (detalle.tipo !== 'conexion') this.errorCuenta.set(detalle);
    }
  }

  /** Sucursal con la que este teléfono carga los stocks (el admin la elige; el encargado tiene la suya). */
  elegirSucursal(nombre: string): void {
    const usuario = this.usuario();
    if (!usuario || !this.sucursales().some((s) => s.nombre === nombre)) return;
    if (usuario.rol !== 'admin') return;
    this.localStock.guardarPerfil({ nombre: usuario.nombre, sucursal: nombre });
  }

  /** Busca una sucursal de la base por nombre (sin distinguir mayúsculas, tildes ni espacios de más). */
  buscarSucursal(nombre: string): SucursalNube | undefined {
    const clave = normalizar(nombre);
    return this.sucursales().find((s) => normalizar(s.nombre) === clave);
  }

  /** El perfil local (nombre + sucursal que etiquetan cada stock) pasa a salir de la cuenta. */
  private aplicarPerfil(cuenta: CuentaGuardada): void {
    const { usuario, sucursales } = cuenta;
    const actual = this.localStock.obtenerPerfil();
    let sucursal: string | undefined;

    if (usuario.rol === 'encargado') {
      sucursal = sucursales.find((s) => s.id === usuario.sucursalId)?.nombre;
    } else {
      // El admin puede cargar en cualquier sucursal: se respeta la elegida si existe.
      sucursal = (actual && this.buscarSucursal(actual.sucursal)?.nombre) || sucursales[0]?.nombre;
    }
    if (sucursal) this.localStock.guardarPerfil({ nombre: usuario.nombre, sucursal });
  }

  private olvidar(): void {
    localStorage.removeItem(CLAVE_CUENTA);
    this.guardada.set(null);
    this.errorCuenta.set(null);
  }

  private leer(): CuentaGuardada | null {
    try {
      const raw = localStorage.getItem(CLAVE_CUENTA);
      return raw ? (JSON.parse(raw) as CuentaGuardada) : null;
    } catch {
      return null;
    }
  }
}

function normalizar(texto: string): string {
  return (texto ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .trim()
    .toLowerCase();
}
