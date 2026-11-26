import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { LocalStockService } from '../../core/services/local-stock.service';
import { CuentaService } from '../../core/services/cuenta.service';
import { SincronizacionService } from '../../core/services/sincronizacion.service';
import { AvisosService, formatearDia } from '../../core/services/avisos.service';
import { EmergenciaService } from '../../core/services/emergencia.service';
import { FuncionesService } from '../../core/services/funciones.service';
import { StockEnVivoService } from '../../core/services/stock-en-vivo.service';
import { VistaCatalogoService } from '../../core/services/vista-catalogo.service';
import { formatearFechaHora } from '../../shared/fechas';

/**
 * Inicio: lo que hay que hacer hoy, de un vistazo. El stock que toca (y el
 * botón para cargarlo), Stock en vivo, el próximo pedido o los reportes, y el
 * estado de la sincronización. Los avisos se abren desde la campanita.
 */
@Component({
  selector: 'app-inicio',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CommonModule, RouterLink],
  template: `
    <div class="max-w-md mx-auto px-4 pt-2 pb-6">
      <header class="flex items-center justify-between gap-3 mb-4">
        <div class="min-w-0">
          <p class="text-sm text-stone-500 dark:text-stone-400 truncate">{{ fechaHoy }} · {{ perfil()?.sucursal }}</p>
          <h1 class="font-display font-extrabold text-2xl text-carbon dark:text-cream truncate">Hola, {{ primerNombre() }}</h1>
        </div>
        <a
          *ngIf="cuenta.usuario()"
          routerLink="/avisos"
          [attr.aria-label]="avisos.contador() ? 'Avisos: ' + avisos.contador() + ' sin ver' : 'Avisos'"
          class="relative shrink-0 w-11 h-11 rounded-full bg-white dark:bg-stone-800 shadow-sm flex items-center justify-center text-carbon dark:text-cream active:scale-95 transition-transform"
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="w-[22px] h-[22px]" aria-hidden="true">
            <path d="M18 8a6 6 0 00-12 0c0 7-3 9-3 9h18s-3-2-3-9" /><path d="M13.73 21a2 2 0 01-3.46 0" />
          </svg>
          <span
            *ngIf="avisos.contador() as n"
            class="absolute -top-0.5 -right-0.5 min-w-[1.15rem] h-[1.15rem] px-1 rounded-full bg-primary-600 text-white text-[10px] font-bold leading-[1.15rem] text-center"
            aria-hidden="true"
          >{{ n > 9 ? '9+' : n }}</span>
        </a>
      </header>

      <!-- Lo que toca hoy -->
      <section class="rounded-3xl bg-carbon dark:bg-stone-800 dark:ring-1 dark:ring-white/10 text-cream p-5 mb-3 shadow">
        <ng-container *ngIf="hayCatalogo; else sinCatalogo">
          <a
            *ngIf="vista.activa()"
            routerLink="/configuracion/catalogo"
            class="inline-flex items-center gap-1.5 mb-3 text-xs font-semibold px-2.5 py-1 rounded-full bg-primary-600/20 text-primary-200"
          >● Vista de prueba · {{ insumosEnVista === 1 ? '1 insumo' : insumosEnVista + ' insumos' }}</a>
          <p class="text-xs font-semibold uppercase tracking-widest text-stone-400">Hoy toca</p>
          <p class="font-display font-extrabold text-2xl mt-1">Stock {{ tipoHoy }}</p>
          <p *ngIf="ultimo() as u" class="text-sm text-stone-400 mt-1">Último: {{ u }}</p>
          <a
            routerLink="/escaner"
            [queryParams]="{ tipos: tipoHoy }"
            class="mt-4 flex items-center justify-center h-12 rounded-xl bg-primary-600 hover:bg-primary-700 text-white font-semibold active:scale-[0.98] transition-transform"
          >
            Cargar stock {{ tipoHoy }}
          </a>
          <a routerLink="/escaner" [queryParams]="{ nuevo: 1 }" class="mt-3 block text-center text-sm font-medium text-stone-300 underline underline-offset-4">
            Elegir otro tipo de stock
          </a>
        </ng-container>
        <ng-template #sinCatalogo>
          <p class="font-display font-extrabold text-xl">{{ vista.activa() ? 'Tu vista de prueba está vacía' : 'Falta el catálogo' }}</p>
          <p class="text-sm text-stone-400 mt-1">
            {{ vista.activa() ? 'Elegí qué insumos querés ver, o apagá la vista de prueba.' : 'Para contar stock, primero cargá la lista de insumos.' }}
          </p>
          <a routerLink="/configuracion/catalogo" class="mt-4 flex items-center justify-center h-12 rounded-xl bg-primary-600 text-white font-semibold">Ir a Catálogo</a>
        </ng-template>
      </section>

      <!-- Accesos -->
      <div class="grid grid-cols-2 gap-3 mb-3">
        <a
          *ngIf="enVivoActivo()"
          routerLink="/stock-en-vivo"
          class="tarjeta"
          [class.col-span-2]="!cuenta.usuario()"
        >
          <span class="icono-tarjeta"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="w-5 h-5" aria-hidden="true"><path d="M3 12h4l3-8 4 16 3-8h4" /></svg></span>
          <span class="font-bold text-[15px] text-carbon dark:text-cream">Stock en vivo</span>
          <span class="text-xs text-stone-500 dark:text-stone-400">{{ textoEnVivo() }}</span>
        </a>

        <a *ngIf="cuenta.usuario()" routerLink="/avisos" class="tarjeta" [class.col-span-2]="!enVivoActivo()">
          <span class="icono-tarjeta"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="w-5 h-5" aria-hidden="true"><rect x="3" y="7" width="18" height="13" rx="2" /><path d="M3 11h18M8 3v4M16 3v4" /></svg></span>
          <span class="font-bold text-[15px] text-carbon dark:text-cream">{{ tarjetaAvisos().titulo }}</span>
          <span class="text-xs text-stone-500 dark:text-stone-400">{{ tarjetaAvisos().detalle }}</span>
        </a>

        <a *ngIf="editables()" routerLink="/escaner" class="tarjeta col-span-2 !flex-row !items-center">
          <span class="icono-tarjeta"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="w-5 h-5" aria-hidden="true"><path d="M12 20h9" /><path d="M16.5 3.5a2.1 2.1 0 013 3L7 19l-4 1 1-4z" /></svg></span>
          <span class="flex-1 min-w-0">
            <span class="block font-bold text-[15px] text-carbon dark:text-cream">Corregir un stock</span>
            <span class="block text-xs text-stone-500 dark:text-stone-400">{{ editables() === 1 ? '1 stock todavía se puede corregir' : editables() + ' stocks todavía se pueden corregir' }}</span>
          </span>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="w-5 h-5 text-stone-400" aria-hidden="true"><path d="M9 18l6-6-6-6" /></svg>
        </a>
      </div>

      <!-- Sincronización / cuenta -->
      <a routerLink="/configuracion/cuenta" class="tarjeta !flex-row !items-center">
        <span class="w-2.5 h-2.5 rounded-full shrink-0" [ngClass]="estado().color" aria-hidden="true"></span>
        <span class="flex-1 min-w-0">
          <span class="block font-semibold text-sm text-carbon dark:text-cream">{{ estado().titulo }}</span>
          <span class="block text-xs text-stone-500 dark:text-stone-400">{{ estado().detalle }}</span>
        </span>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="w-5 h-5 text-stone-400" aria-hidden="true"><path d="M9 18l6-6-6-6" /></svg>
      </a>
    </div>
  `,
  styles: [
    `
      .tarjeta {
        display: flex; flex-direction: column; gap: 0.65rem; padding: 1rem; border-radius: 1.1rem;
        background: white; box-shadow: 0 1px 3px rgba(28, 27, 26, 0.08);
        transition: transform 120ms ease;
      }
      .tarjeta:active { transform: scale(0.98); }
      :host-context(.dark) .tarjeta { background: #292524; }
      .icono-tarjeta {
        width: 2.25rem; height: 2.25rem; border-radius: 0.65rem; display: flex; align-items: center; justify-content: center;
        background: #f1ece3; color: #b3261e; flex-shrink: 0;
      }
      :host-context(.dark) .icono-tarjeta { background: #44403c; color: #f5beb9; }
      @media (prefers-reduced-motion: reduce) { .tarjeta { transition: none; } }
    `,
  ],
})
export class InicioComponent {
  private localStock = inject(LocalStockService);
  cuenta = inject(CuentaService);
  private sync = inject(SincronizacionService);
  avisos = inject(AvisosService);
  private emergencia = inject(EmergenciaService);
  private funciones = inject(FuncionesService);
  private enVivo = inject(StockEnVivoService);

  vista = inject(VistaCatalogoService);
  readonly insumosEnVista = this.localStock.catalogo.filter((p) => p.visible).length;
  readonly hayCatalogo = this.insumosEnVista > 0;
  readonly tipoHoy = this.localStock.tipoSugeridoHoy();
  readonly fechaHoy = capitalizar(new Date().toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric' }));

  perfil = computed(() => {
    this.cuenta.usuario(); // al iniciar sesión, el perfil sale de la cuenta
    return this.localStock.obtenerPerfil();
  });
  primerNombre = computed(() => (this.perfil()?.nombre ?? '').trim().split(/\s+/)[0] || 'equipo');

  private stocks = computed(() => {
    this.sync.pendientes(); // se recalcula cuando cambia algo de la sincronización
    return this.localStock.listarStocks();
  });

  ultimo = computed(() => {
    const u = this.stocks()[0];
    if (!u) return null;
    const subido = this.cuenta.usuario() ? (this.sync.estaSubido(u.id) ? ' · subido' : this.sync.estaPendiente(u.id) ? ' · por subir' : '') : '';
    return `${u.tipo || 'General'} · ${cuando(u.fecha_hora)}${subido}`;
  });

  editables = computed(() => this.stocks().filter((s) => this.localStock.puedeEditar(s)).length);

  enVivoActivo = computed(() => this.funciones.estaActiva('stock-en-vivo'));
  textoEnVivo = computed(() => {
    const s = this.enVivo.sesion();
    if (!s) return 'Entradas, consumos y desperdicios';
    const n = s.movimientos.length;
    return `${s.tipo} · ${n === 1 ? '1 movimiento' : n + ' movimientos'}`;
  });

  tarjetaAvisos = computed(() => {
    if (this.cuenta.esAdmin()) {
      const n = this.avisos.reportesSinRevisar().length;
      return n
        ? { titulo: n === 1 ? '1 reporte nuevo' : `${n} reportes nuevos`, detalle: 'De pedidos con problemas' }
        : { titulo: 'Avisos', detalle: 'Mandá un aviso de pedido' };
    }
    const proximo = [...this.avisos.pendientes()].sort((a, b) => (a.llega_aprox ?? '9').localeCompare(b.llega_aprox ?? '9'))[0];
    if (!proximo) return { titulo: 'Avisos', detalle: 'No hay pedidos por llegar' };
    const items = proximo.items.length ? ` · ${proximo.items.length} insumo(s)` : '';
    return {
      titulo: proximo.llega_aprox ? `Llega el ${formatearDia(proximo.llega_aprox)}` : 'Pedido por llegar',
      detalle: `${proximo.titulo}${items}`,
    };
  });

  estado = computed(() => {
    if (!this.cuenta.usuario()) {
      return { color: 'bg-stone-400', titulo: 'Sin iniciar sesión', detalle: 'Los stocks quedan solo en este teléfono · Iniciar sesión' };
    }
    if (this.emergencia.activo()) {
      return { color: 'bg-amber-500', titulo: 'Modo emergencia', detalle: 'Lo cargado se guarda y se sube cuando termine' };
    }
    if (this.sync.errores().length) {
      return { color: 'bg-primary-600', titulo: 'Algo no se pudo subir', detalle: 'Tocá para ver qué pasó' };
    }
    const pendientes = this.sync.pendientes();
    if (pendientes) {
      return {
        color: 'bg-amber-500',
        titulo: pendientes === 1 ? '1 cambio por subir' : `${pendientes} cambios por subir`,
        detalle: this.sync.conectado() ? 'Subiendo...' : 'Sin conexión: se sube solo al volver la señal',
      };
    }
    const ultima = this.sync.ultimaSincronizacion();
    return { color: 'bg-sage-500', titulo: 'Todo sincronizado', detalle: ultima ? `Último envío: ${cuando(ultima)}` : 'Los stocks se suben solos' };
  });
}

/** "hace 5 min", "hoy 16:22", "ayer 18:02" o la fecha. */
function cuando(iso: string): string {
  const fecha = new Date(iso);
  const minutos = Math.round((Date.now() - fecha.getTime()) / 60000);
  if (minutos < 1) return 'recién';
  if (minutos < 60) return `hace ${minutos} min`;
  const hora = fecha.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  const hoy = new Date();
  const ayer = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() - 1);
  if (fecha.toDateString() === hoy.toDateString()) return `hoy ${hora}`;
  if (fecha.toDateString() === ayer.toDateString()) return `ayer ${hora}`;
  return formatearFechaHora(iso);
}

function capitalizar(texto: string): string {
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}
