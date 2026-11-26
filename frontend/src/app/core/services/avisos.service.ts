import { computed, effect, inject, Injectable, signal } from '@angular/core';
import { Router } from '@angular/router';
import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { ejecutar, supabase } from '../nube/supabase';
import { DetalleError, ErrorNube, interpretarError } from '../nube/errores';
import { DatosAviso, describirCambios, ItemRecibido, Pedido, PedidoItem, ProblemaPedido, ReportePedido, resumirReporte } from '../nube/pedidos';
import { CuentaService } from './cuenta.service';
import { EmergenciaService } from './emergencia.service';

const CLAVE_CACHE = 'stock_app_avisos';
const CLAVE_NOTIFICADOS = 'stock_app_avisos_notificados';
/** Ediciones que el encargado ya vio en pantalla (para sacar la marca "Modificado"). */
const CLAVE_EDICIONES_VISTAS = 'stock_app_avisos_ediciones_vistas';
const INTERVALO_MS = 3 * 60 * 1000;

const COLUMNAS = `id, sucursal_id, titulo, mensaje, llega_aprox, estado, editado_en, cambios, creado_en,
  sucursal:sucursales(nombre),
  items:pedido_items(insumo_id, nombre, unidad, cantidad, orden),
  reportes:pedido_reportes(id, problemas, items, comentario, creado_en, revisado_en,
    autor:usuarios!pedido_reportes_reportado_por_fkey(nombre))`;

export interface NuevoPedido {
  sucursalIds: string[];
  titulo: string;
  mensaje: string;
  llegaAprox: string | null;
  items: { insumo_id: string; nombre: string; unidad: string; cantidad: number }[];
}

/**
 * Avisos de pedido (ver core/nube/pedidos.ts). El admin los crea; el
 * encargado ve los de su sucursal y confirma o reporta problemas.
 *
 * Se actualizan al abrir la app, al volver a ella, cada 3 minutos y al
 * instante (Realtime) mientras la app está abierta. Cuando llega algo nuevo
 * se avisa con una notificación del teléfono: al admin, cada reporte con
 * problemas; al encargado, cada aviso nuevo para su sucursal.
 * Lo último descargado queda guardado para verlo sin señal.
 */
@Injectable({ providedIn: 'root' })
export class AvisosService {
  private cuenta = inject(CuentaService);
  private emergencia = inject(EmergenciaService);
  private router = inject(Router);

  readonly pedidos = signal<Pedido[]>(leerJson<Pedido[]>(CLAVE_CACHE) ?? []);
  readonly cargando = signal(false);
  readonly error = signal<DetalleError | null>(null);

  /** Admin: reportes con problemas que todavía no revisó. */
  readonly reportesSinRevisar = computed(() =>
    this.pedidos().flatMap((p) => p.reportes.filter((r) => r.problemas.length && !r.revisado_en).map((r) => ({ pedido: p, reporte: r })))
  );
  /** Encargado: avisos que todavía esperan respuesta. */
  readonly pendientes = computed(() => this.pedidos().filter((p) => p.estado === 'pendiente'));
  /** Número para el globito de la barra de navegación. */
  readonly contador = computed(() => {
    if (!this.cuenta.usuario()) return 0;
    return this.cuenta.esAdmin() ? this.reportesSinRevisar().length : this.pendientes().length;
  });

  private edicionesVistas = signal<string[]>(leerJson<string[]>(CLAVE_EDICIONES_VISTAS) ?? []);
  /** Encargado: el aviso fue modificado y todavía no lo vio. */
  edicionSinVer(p: Pedido): boolean {
    return !!p.editado_en && !this.edicionesVistas().includes(claveEdicion(p));
  }
  /** Al mirar la pantalla de Avisos, las modificaciones quedan vistas. */
  marcarEdicionesVistas(): void {
    const claves = this.pedidos().filter((p) => p.editado_en).map(claveEdicion);
    const todas = [...new Set([...this.edicionesVistas(), ...claves])].slice(-300);
    localStorage.setItem(CLAVE_EDICIONES_VISTAS, JSON.stringify(todas));
    this.edicionesVistas.set(todas);
  }

  private canal: RealtimeChannel | null = null;

  constructor() {
    window.addEventListener('online', () => void this.cargar());
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') void this.cargar();
    });
    setInterval(() => void this.cargar(), INTERVALO_MS);

    // (setTimeout: cargar escribe signals, y eso no se puede hacer dentro de un effect.)
    effect(() => {
      const usuario = this.cuenta.usuario();
      const pausa = this.emergencia.activo();
      setTimeout(() => {
        if (usuario && !pausa) {
          void this.cargar();
          this.escucharCambios();
        } else {
          this.dejarDeEscuchar();
          if (!usuario) this.olvidar();
        }
      });
    });

    if (Capacitor.isNativePlatform()) {
      LocalNotifications.addListener('localNotificationActionPerformed', (accion) => {
        if (accion.notification.extra?.ruta === '/avisos') this.router.navigate(['/avisos']);
      });
    }
  }

  async cargar(): Promise<void> {
    if (!this.cuenta.usuario() || !navigator.onLine || this.emergencia.activo() || this.cargando()) return;
    this.cargando.set(true);
    try {
      const filas = await ejecutar(
        'Descargar los avisos',
        supabase().from('pedidos').select(COLUMNAS).is('eliminado_en', null).order('creado_en', { ascending: false }).limit(100)
      );
      const pedidos = ((filas ?? []) as unknown as FilaPedido[]).map(aPedido);
      localStorage.setItem(CLAVE_CACHE, JSON.stringify(pedidos));
      this.pedidos.set(pedidos);
      this.error.set(null);
      await this.notificarNovedades(pedidos);
    } catch (e) {
      const detalle = interpretarError(e, 'Descargar los avisos');
      if (detalle.tipo !== 'conexion') this.error.set(detalle);
    } finally {
      this.cargando.set(false);
    }
  }

  /** (Admin) Crea el aviso para cada sucursal elegida. */
  async crear(nuevo: NuevoPedido): Promise<void> {
    const usuario = this.exigirConexion('Crear el aviso');
    for (const sucursalId of nuevo.sucursalIds) {
      const id = crypto.randomUUID();
      await ejecutar(
        'Crear el aviso',
        supabase().from('pedidos').insert({
          id,
          empresa_id: usuario.empresaId,
          sucursal_id: sucursalId,
          creado_por: usuario.id,
          titulo: nuevo.titulo.trim(),
          mensaje: nuevo.mensaje.trim(),
          llega_aprox: nuevo.llegaAprox || null,
        })
      );
      if (nuevo.items.length) {
        await ejecutar(
          'Cargar los insumos del aviso',
          supabase()
            .from('pedido_items')
            .insert(nuevo.items.map((i, orden) => ({ pedido_id: id, insumo_id: i.insumo_id, nombre: i.nombre, unidad: i.unidad, cantidad: i.cantidad, orden })))
        );
      }
    }
    await this.cargar();
  }

  /**
   * (Admin) Modifica un aviso: título, fecha, mensaje e insumos. Guarda qué
   * cambió (en texto) para que al encargado le llegue la notificación con el
   * detalle. Devuelve los cambios; si no cambió nada, no toca la base.
   */
  async editar(pedido: Pedido, nuevo: DatosAviso): Promise<string[]> {
    this.exigirConexion('Guardar los cambios del aviso');
    const cambios = describirCambios(
      { titulo: pedido.titulo, mensaje: pedido.mensaje, llega_aprox: pedido.llega_aprox, items: pedido.items },
      nuevo
    );
    if (!cambios.length) return [];

    const db = supabase();
    if (nuevo.items.length) {
      await ejecutar(
        'Guardar los insumos del aviso',
        db.from('pedido_items').upsert(
          nuevo.items.map((i, orden) => ({ pedido_id: pedido.id, insumo_id: i.insumo_id, nombre: i.nombre, unidad: i.unidad, cantidad: i.cantidad, orden })),
          { onConflict: 'pedido_id,insumo_id' }
        )
      );
    }
    let quitar = db.from('pedido_items').delete().eq('pedido_id', pedido.id);
    if (nuevo.items.length) quitar = quitar.not('insumo_id', 'in', `(${nuevo.items.map((i) => JSON.stringify(i.insumo_id)).join(',')})`);
    await ejecutar('Quitar del aviso los insumos que ya no van', quitar);
    // Al final, así la notificación al encargado sale con los insumos ya actualizados.
    await ejecutar(
      'Guardar los cambios del aviso',
      db
        .from('pedidos')
        .update({
          titulo: nuevo.titulo.trim(),
          mensaje: nuevo.mensaje.trim(),
          llega_aprox: nuevo.llega_aprox || null,
          editado_en: new Date().toISOString(),
          cambios: cambios.join(' · '),
        })
        .eq('id', pedido.id)
    );
    await this.cargar();
    return cambios;
  }

  /** (Admin) Cancela un aviso: deja de pedir respuesta al encargado. */
  async cancelar(pedido: Pedido): Promise<void> {
    this.exigirConexion('Cancelar el aviso');
    await ejecutar('Cancelar el aviso', supabase().from('pedidos').update({ estado: 'cancelado' }).eq('id', pedido.id));
    await this.cargar();
  }

  /** (Encargado) Llegó bien (sin problemas) o qué salió mal. */
  async reportar(pedido: Pedido, problemas: ProblemaPedido[], items: ItemRecibido[], comentario: string): Promise<void> {
    const usuario = this.exigirConexion('Mandar el reporte');
    await ejecutar(
      'Mandar el reporte',
      supabase().from('pedido_reportes').insert({
        id: crypto.randomUUID(),
        pedido_id: pedido.id,
        empresa_id: usuario.empresaId,
        sucursal_id: pedido.sucursal_id,
        reportado_por: usuario.id,
        problemas,
        items,
        comentario: comentario.trim(),
      })
    );
    await this.cargar();
  }

  /** (Admin) Ya vio el reporte: deja de contar como pendiente. */
  async marcarRevisado(reporte: ReportePedido): Promise<void> {
    const usuario = this.exigirConexion('Marcar el reporte como revisado');
    await ejecutar(
      'Marcar el reporte como revisado',
      supabase().from('pedido_reportes').update({ revisado_en: new Date().toISOString(), revisado_por: usuario.id }).eq('id', reporte.id)
    );
    await this.cargar();
  }

  /** Crear o responder avisos necesita señal: se avisa claro en vez de fallar a medias. */
  private exigirConexion(paso: string) {
    const usuario = this.cuenta.usuario();
    if (!usuario) throw new Error('Iniciá sesión para usar los avisos.');
    if (this.emergencia.activo()) throw new Error('Con el modo emergencia activado los avisos están en pausa.');
    if (!navigator.onLine) throw new ErrorNube(interpretarError(new TypeError('Failed to fetch'), paso));
    return usuario;
  }

  /** Realtime: si alguien crea un aviso o manda un reporte, se recarga al instante. */
  private escucharCambios(): void {
    if (this.canal) return;
    this.canal = supabase()
      .channel('avisos-de-pedido')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'pedidos' }, () => void this.cargar())
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'pedido_reportes' }, () => void this.cargar())
      .subscribe();
  }

  private dejarDeEscuchar(): void {
    if (this.canal) void supabase().removeChannel(this.canal);
    this.canal = null;
  }

  private olvidar(): void {
    localStorage.removeItem(CLAVE_CACHE);
    this.pedidos.set([]);
    this.error.set(null);
  }

  /**
   * Notificación del teléfono por cada novedad que no se avisó antes. La
   * primera vez que se usa en el teléfono se toma todo lo existente como ya
   * avisado, para no llenar la pantalla de notificaciones viejas.
   */
  private async notificarNovedades(pedidos: Pedido[]): Promise<void> {
    const admin = this.cuenta.esAdmin();
    const novedades = admin
      ? pedidos.flatMap((p) => p.reportes.filter((r) => r.problemas.length && !r.revisado_en).map((r) => ({ id: r.id, ...resumirReporte(p, r) })))
      : pedidos.flatMap((p) => {
          const avisos: { id: string; titulo: string; cuerpo: string }[] = [];
          if (p.estado !== 'cancelado') {
            avisos.push({
              id: p.id,
              titulo: `Nuevo aviso: ${p.titulo}`,
              cuerpo: [p.llega_aprox ? `Llega aprox. el ${formatearDia(p.llega_aprox)}` : '', p.items.length ? `${p.items.length} insumo(s)` : '', p.mensaje]
                .filter(Boolean)
                .join(' · '),
            });
          }
          if (p.editado_en && p.estado !== 'cancelado') {
            avisos.push({ id: claveEdicion(p), titulo: `Aviso modificado: ${p.titulo}`, cuerpo: p.cambios || 'El administrador cambió este aviso.' });
          }
          if (p.estado === 'cancelado') {
            avisos.push({ id: `${p.id}@cancelado`, titulo: `Aviso cancelado: ${p.titulo}`, cuerpo: 'Este pedido ya no va a llegar.' });
          }
          return avisos;
        });

    const guardados = leerJson<string[]>(CLAVE_NOTIFICADOS);
    const yaAvisados = new Set(guardados ?? []);
    const nuevas = guardados === null ? [] : novedades.filter((n) => !yaAvisados.has(n.id));
    novedades.forEach((n) => yaAvisados.add(n.id));
    localStorage.setItem(CLAVE_NOTIFICADOS, JSON.stringify([...yaAvisados].slice(-500)));

    if (!nuevas.length || !Capacitor.isNativePlatform()) return;
    const permiso = await LocalNotifications.checkPermissions();
    const concedido = permiso.display === 'granted' || (await LocalNotifications.requestPermissions()).display === 'granted';
    if (!concedido) return;
    await LocalNotifications.schedule({
      notifications: nuevas.map((n) => ({
        id: idNotificacion(n.id),
        title: n.titulo,
        body: n.cuerpo,
        extra: { ruta: '/avisos' },
      })),
    });
  }
}

interface FilaPedido {
  id: string;
  sucursal_id: string;
  titulo: string;
  mensaje: string;
  llega_aprox: string | null;
  estado: Pedido['estado'];
  editado_en: string | null;
  cambios: string | null;
  creado_en: string;
  sucursal: { nombre: string } | null;
  items: PedidoItem[];
  reportes: (Omit<ReportePedido, 'autor'> & { autor: { nombre: string } | null })[];
}

function aPedido(f: FilaPedido): Pedido {
  return {
    id: f.id,
    sucursal_id: f.sucursal_id,
    sucursal: f.sucursal?.nombre ?? '',
    titulo: f.titulo,
    mensaje: f.mensaje,
    llega_aprox: f.llega_aprox,
    estado: f.estado,
    editado_en: f.editado_en ?? null,
    cambios: f.cambios ?? '',
    creado_en: f.creado_en,
    items: [...(f.items ?? [])].map((i) => ({ ...i, cantidad: Number(i.cantidad) })).sort((a, b) => a.orden - b.orden),
    reportes: [...(f.reportes ?? [])]
      .map((r) => ({ ...r, items: r.items ?? [], autor: r.autor?.nombre ?? '' }))
      .sort((a, b) => b.creado_en.localeCompare(a.creado_en)),
  };
}

/** Cada edición es una novedad distinta (otra notificación si se vuelve a editar). */
function claveEdicion(p: Pedido): string {
  return `${p.id}@${p.editado_en}`;
}

/** Rango propio (1.000.000.000+) para no pisar los ids de las alarmas (hasta ~170 millones). */
function idNotificacion(id: string): number {
  let hash = 0;
  for (let i = 0; i < id.length; i++) hash = (hash * 31 + id.charCodeAt(i)) >>> 0;
  return 1_000_000_000 + (hash % 100_000_000);
}

export function formatearDia(fecha: string): string {
  const [a, m, d] = fecha.split('-').map(Number);
  const diaSemana = new Date(a, m - 1, d).toLocaleDateString('es-AR', { weekday: 'short' }).replace('.', '');
  return `${diaSemana} ${d}/${m}`; // "vie 23/10"
}

function leerJson<T>(clave: string): T | null {
  try {
    const raw = localStorage.getItem(clave);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}
