import { inject, Injectable, signal } from '@angular/core';
import { FunctionsHttpError } from '@supabase/supabase-js';
import { ejecutar, supabase } from '../../core/nube/supabase';
import { errorDeDato, ErrorNube, interpretarError } from '../../core/nube/errores';
import { aItemCatalogo, COLUMNAS_INSUMO, FilaInsumo, prepararCatalogo } from '../../core/nube/catalogo-central';
import { aResumenStock, aStock, COLUMNAS_STOCK, FilaItemNube, FilaStockNube, ResumenStock } from '../../core/nube/stocks-nube';
import { ItemCatalogo, Stock } from '../../core/models/producto.model';
import { CuentaService } from '../../core/services/cuenta.service';

/** Tope de stocks por consulta: si se llega, el panel pide achicar las fechas. */
export const LIMITE_STOCKS = 500;
const STOCKS_POR_PEDIDO = 10;

export interface UsuarioPanel {
  id: string;
  nombre: string;
  usuario: string | null;
  email: string;
  rol: 'admin' | 'encargado';
  sucursal_id: string | null;
  activo: boolean;
}

export interface InsumoPanel extends ItemCatalogo {
  orden: number;
  quitado: boolean; // dado de baja (eliminado_en): ya no baja a los teléfonos
}

/**
 * Datos del panel de administración: usuarios, stocks y catálogo central, leídos y
 * escritos directo en la base (las reglas RLS dejan solo al admin). Lo que
 * necesita la llave secreta (crear cuentas, contraseñas, usuario, bloquear)
 * pasa por la Edge Function admin-usuarios.
 */
@Injectable({ providedIn: 'root' })
export class PanelDatosService {
  private cuenta = inject(CuentaService);

  readonly usuarios = signal<UsuarioPanel[]>([]);
  readonly insumos = signal<InsumoPanel[]>([]);
  readonly stocks = signal<ResumenStock[]>([]);

  // ---------------- Usuarios ----------------

  async cargarUsuarios(): Promise<void> {
    const filas = await ejecutar('Leer los usuarios', supabase().from('usuarios').select('*').order('nombre'));
    this.usuarios.set(
      ((filas ?? []) as Record<string, unknown>[]).map((f) => ({
        id: String(f['id']),
        nombre: String(f['nombre'] ?? ''),
        usuario: (f['usuario'] as string | null) ?? null,
        email: String(f['email'] ?? ''),
        rol: f['rol'] === 'admin' ? 'admin' : 'encargado',
        sucursal_id: (f['sucursal_id'] as string | null) ?? null,
        activo: f['activo'] !== false,
      }))
    );
  }

  async crearUsuario(datos: { nombre: string; usuario: string; clave: string; rol: 'admin' | 'encargado'; sucursal_id: string | null }): Promise<void> {
    await this.llamarFuncion('Crear el usuario', { accion: 'crear', ...datos });
    await this.cargarUsuarios();
  }

  /** Nombre, rol y sucursal: cambios comunes, directo en la tabla. El usuario (login) pasa por la función. */
  async actualizarUsuario(u: UsuarioPanel, cambios: { nombre: string; usuario: string; rol: 'admin' | 'encargado'; sucursal_id: string | null }): Promise<void> {
    await ejecutar(
      'Guardar los datos del usuario',
      supabase()
        .from('usuarios')
        .update({ nombre: cambios.nombre.trim(), rol: cambios.rol, sucursal_id: cambios.rol === 'encargado' ? cambios.sucursal_id : null })
        .eq('id', u.id)
    );
    if (cambios.usuario !== (u.usuario ?? '')) {
      await this.llamarFuncion('Cambiar el nombre de usuario', { accion: 'cambiar_usuario', id: u.id, usuario: cambios.usuario });
    }
    await this.cargarUsuarios();
  }

  async cambiarClave(u: UsuarioPanel, clave: string): Promise<void> {
    await this.llamarFuncion('Cambiar la contraseña', { accion: 'cambiar_clave', id: u.id, clave });
  }

  async cambiarActivo(u: UsuarioPanel, activo: boolean): Promise<void> {
    await this.llamarFuncion(activo ? 'Reactivar el usuario' : 'Desactivar el usuario', { accion: activo ? 'activar' : 'desactivar', id: u.id });
    await this.cargarUsuarios();
  }

  /** Llama a la Edge Function y convierte su error (que viene en el cuerpo) en un ErrorNube legible. */
  private async llamarFuncion(paso: string, cuerpo: Record<string, unknown>): Promise<void> {
    const { error } = await supabase().functions.invoke('admin-usuarios', { body: cuerpo });
    if (!error) return;
    let mensaje = error.message;
    let estado: number | undefined;
    if (error instanceof FunctionsHttpError) {
      estado = error.context.status;
      try {
        mensaje = (await error.context.json()).error ?? mensaje;
      } catch {
        // cuerpo sin JSON: queda el mensaje genérico
      }
    }
    const detalle = interpretarError({ message: mensaje, status: estado }, paso, estado);
    // Los errores de la función ya vienen explicados en castellano: se muestran tal cual.
    throw new ErrorNube(estado && estado < 500 && estado !== 404 ? { ...detalle, mensaje } : detalle);
  }

  // ---------------- Stocks ----------------

  /**
   * Stocks subidos entre dos días (inclusive, hora de Argentina = la de la PC).
   * Incluye los borrados: el panel los muestra aparte.
   */
  async cargarStocks(desde: string, hasta: string): Promise<void> {
    const inicio = new Date(`${desde}T00:00:00`);
    const fin = new Date(`${hasta}T00:00:00`);
    fin.setDate(fin.getDate() + 1);
    const filas = await ejecutar(
      'Leer los stocks',
      supabase()
        .from('stocks')
        .select(COLUMNAS_STOCK)
        .gte('fecha_hora', inicio.toISOString())
        .lt('fecha_hora', fin.toISOString())
        .order('fecha_hora', { ascending: false })
        .limit(LIMITE_STOCKS)
    );
    this.stocks.set(((filas ?? []) as unknown as FilaStockNube[]).map(aResumenStock));
  }

  /** Los stocks completos (con sus insumos), en el mismo formato que exporta el teléfono. */
  async stocksCompletos(resumenes: ResumenStock[]): Promise<Stock[]> {
    if (!resumenes.length) return [];
    if (!this.insumos().length) await this.cargarInsumos();
    const orden = new Map(this.insumos().map((i, lugar) => [i.id, lugar]));
    // De a pocos stocks por pedido: la base devuelve como mucho 1000 filas por
    // consulta y cortaría sin avisar (un General tiene ~70 insumos).
    const filas: FilaItemNube[] = [];
    for (let i = 0; i < resumenes.length; i += STOCKS_POR_PEDIDO) {
      const tanda = resumenes.slice(i, i + STOCKS_POR_PEDIDO);
      const parte = (await ejecutar(
        'Leer los insumos de los stocks',
        supabase()
          .from('stock_items')
          .select('*')
          .in(
            'stock_id',
            tanda.map((r) => r.id)
          )
      )) as FilaItemNube[] | null;
      filas.push(...(parte ?? []));
    }
    return resumenes.map((r) => {
      const stock = aStock(r, filas.filter((f) => f.stock_id === r.id), orden);
      if (stock.items.length !== r.insumos) {
        throw errorDeDato('Leer los insumos de los stocks', `El stock ${r.tipo} de ${r.sucursal} tiene ${r.insumos} insumos en la base pero llegaron ${stock.items.length}. Probá de nuevo con menos stocks.`);
      }
      return stock;
    });
  }

  // ---------------- Catálogo central ----------------

  async cargarInsumos(): Promise<void> {
    const filas = await ejecutar(
      'Leer el catálogo central',
      supabase().from('insumos').select(`${COLUMNAS_INSUMO}, eliminado_en`).order('orden').order('nombre')
    );
    this.insumos.set(
      ((filas ?? []) as (Omit<FilaInsumo, 'empresa_id'> & { eliminado_en: string | null })[]).map((f) => ({
        ...aItemCatalogo(f),
        orden: f.orden,
        quitado: !!f.eliminado_en,
      }))
    );
  }

  /** Crea o modifica un insumo (revisado con las mismas reglas que al publicar el catálogo). */
  async guardarInsumo(item: ItemCatalogo, orden: number): Promise<void> {
    const usuario = this.cuenta.usuario();
    if (!usuario) throw new Error('Iniciá sesión.');
    const [fila] = prepararCatalogo([item], usuario.empresaId);
    await ejecutar('Guardar el insumo', supabase().from('insumos').upsert({ ...fila, orden }, { onConflict: 'empresa_id,id' }));
    await this.cargarInsumos();
  }

  async cambiarVisible(item: InsumoPanel, visible: boolean): Promise<void> {
    await ejecutar(visible ? 'Mostrar el insumo' : 'Ocultar el insumo', supabase().from('insumos').update({ visible }).eq('id', item.id));
    await this.cargarInsumos();
  }

  /** Quitar = darlo de baja (no se borra: los stocks viejos lo siguen nombrando). */
  async quitarInsumo(item: InsumoPanel): Promise<void> {
    await ejecutar('Quitar el insumo', supabase().from('insumos').update({ eliminado_en: new Date().toISOString() }).eq('id', item.id));
    await this.cargarInsumos();
  }

  async restaurarInsumo(item: InsumoPanel): Promise<void> {
    await ejecutar('Restaurar el insumo', supabase().from('insumos').update({ eliminado_en: null }).eq('id', item.id));
    await this.cargarInsumos();
  }

  /** Lo cambia de lugar con el de al lado (las flechas ▲▼). */
  async mover(item: InsumoPanel, direccion: -1 | 1): Promise<void> {
    const lista = this.insumos().filter((i) => !i.quitado);
    const desde = lista.findIndex((i) => i.id === item.id);
    await this.moverA(desde, desde + direccion);
  }

  /**
   * Mueve el insumo de la posición `desde` a `hasta` (entre los que no están
   * quitados), lo usa el arrastrar y soltar. La pantalla cambia al instante;
   * después se guardan, en un solo pedido, solo los insumos que cambiaron de
   * lugar. Si falla, vuelve al orden anterior.
   */
  async moverA(desde: number, hasta: number): Promise<void> {
    const antes = this.insumos();
    const activos = antes.filter((i) => !i.quitado);
    if (desde < 0 || hasta < 0 || desde >= activos.length || hasta >= activos.length || desde === hasta) return;
    const usuario = this.cuenta.usuario();
    if (!usuario) throw new Error('Iniciá sesión.');

    const nueva = [...activos];
    const [movido] = nueva.splice(desde, 1);
    nueva.splice(hasta, 0, movido);
    // Números seguidos (0, 1, 2...): así nunca quedan dos insumos con el mismo lugar.
    const reordenados = nueva.map((i, orden) => ({ ...i, orden }));
    this.insumos.set([...reordenados, ...antes.filter((i) => i.quitado)]);

    const cambiaron = new Set(reordenados.filter((i) => activos.find((a) => a.id === i.id)?.orden !== i.orden).map((i) => i.id));
    const filas = prepararCatalogo(reordenados, usuario.empresaId).filter((f) => cambiaron.has(f.id));
    try {
      await ejecutar('Guardar el nuevo orden', supabase().from('insumos').upsert(filas, { onConflict: 'empresa_id,id' }));
    } catch (e) {
      this.insumos.set(antes);
      throw e;
    }
  }
}
