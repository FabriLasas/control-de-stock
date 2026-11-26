import { ChangeDetectionStrategy, Component, computed, inject, input, OnDestroy, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { AvisosService, formatearDia } from '../../core/services/avisos.service';
import { CuentaService } from '../../core/services/cuenta.service';
import { EmergenciaService } from '../../core/services/emergencia.service';
import { LocalStockService } from '../../core/services/local-stock.service';
import { DialogoService } from '../../core/services/dialogo.service';
import { DetalleError, interpretarError } from '../../core/nube/errores';
import {
  describirCambios,
  diferencias,
  ETIQUETA_ESTADO,
  etiquetaProblema,
  ItemRecibido,
  itemsParaReporte,
  OPCIONES_PROBLEMA,
  Pedido,
  ProblemaPedido,
  ReportePedido,
  revisarPedido,
  revisarReporte,
} from '../../core/nube/pedidos';
import { ItemCatalogo, nombreVisible } from '../../core/models/producto.model';
import { coincideBusqueda } from '../../shared/busqueda';
import { DetalleErrorComponent } from '../../shared/components/detalle-error/detalle-error.component';

interface ItemNuevo {
  insumo_id: string;
  nombre: string;
  unidad: string;
  cantidad: number | null;
}

/**
 * Avisos de pedido. El admin avisa a una o varias sucursales qué les va a
 * llegar; el encargado confirma "Llegó bien" o reporta "Algo salió mal", y
 * eso le llega al admin como notificación.
 */
@Component({
  selector: 'app-avisos',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CommonModule, FormsModule, RouterLink, DetalleErrorComponent],
  styles: [
    `
      .hoja {
        animation: subir 0.24s cubic-bezier(0.2, 0.8, 0.2, 1);
      }
      @keyframes subir {
        from { transform: translateY(24px); opacity: 0; }
        to { transform: none; opacity: 1; }
      }
      @media (prefers-reduced-motion: reduce) {
        .hoja { animation: none; }
      }
    `,
  ],
  template: `
    <div [ngClass]="enPanel() ? 'p-8 max-w-6xl' : 'max-w-xl mx-auto px-4 py-6'">
      <div class="flex items-center justify-between gap-3 mb-5" [class.!items-end]="enPanel()">
        <div>
          <h1 class="text-2xl font-bold text-carbon dark:text-cream">Avisos</h1>
          <p *ngIf="enPanel()" class="text-sm text-stone-500 dark:text-stone-400">
            Avisá a las sucursales qué les va a llegar. Cuando lo reciben, confirman o reportan lo que salió mal, y acá te aparece.
          </p>
        </div>
        <button
          *ngIf="cuenta.esAdmin()"
          type="button"
          (click)="abrirNuevo()"
          class="px-4 py-2 rounded-lg bg-primary-600 hover:bg-primary-700 text-white text-sm font-semibold active:scale-[0.97] transition-transform"
        >
          + Nuevo aviso
        </button>
      </div>

      <div *ngIf="!cuenta.usuario()" class="bg-white dark:bg-stone-800 rounded-2xl shadow p-5 text-sm text-stone-600 dark:text-stone-300">
        Los avisos de pedido se ven con tu usuario.
        <a routerLink="/configuracion/cuenta" class="block mt-2 font-semibold underline">Iniciar sesión</a>
      </div>

      <ng-container *ngIf="cuenta.usuario()">
        <p *ngIf="emergencia.activo()" class="mb-4 rounded-xl bg-amber-50 dark:bg-amber-900/30 border border-amber-300 dark:border-amber-700 p-3 text-xs text-amber-800 dark:text-amber-300">
          Modo emergencia activado: los avisos están en pausa. Se ve lo último que se descargó.
        </p>
        <app-detalle-error *ngIf="avisos.error() as e" [error]="e" class="block mb-4"></app-detalle-error>

        <!-- ADMIN: reportes sin revisar -->
        <section *ngIf="cuenta.esAdmin() && avisos.reportesSinRevisar().length" class="mb-6">
          <h2 class="text-xs font-semibold uppercase tracking-wide text-primary-700 dark:text-primary-300 mb-2">
            Reportes sin revisar ({{ avisos.reportesSinRevisar().length }})
          </h2>
          <div [ngClass]="enPanel() ? 'grid lg:grid-cols-2 gap-3 items-start' : 'space-y-3'">
            <div
              *ngFor="let r of avisos.reportesSinRevisar(); trackBy: porReporte"
              class="rounded-2xl bg-primary-50 dark:bg-stone-800 border border-primary-200 dark:border-primary-900 p-4"
            >
              <p class="text-xs text-stone-500 dark:text-stone-400">{{ r.pedido.sucursal }} · {{ r.reporte.creado_en | date: 'dd/MM HH:mm' }} · {{ r.reporte.autor }}</p>
              <p class="font-semibold text-carbon dark:text-cream">{{ r.pedido.titulo }}</p>
              <div class="flex flex-wrap gap-1.5 mt-2">
                <span *ngFor="let p of r.reporte.problemas" class="text-xs font-semibold px-2 py-0.5 rounded-full bg-primary-600 text-white">{{ etiquetaProblema(p) }}</span>
              </div>
              <ul *ngIf="diferencias(r.reporte.items).length" class="mt-2 text-xs text-carbon dark:text-cream space-y-0.5">
                <li *ngFor="let d of diferencias(r.reporte.items)">• {{ d }}</li>
              </ul>
              <p *ngIf="r.reporte.comentario" class="mt-2 text-xs italic text-stone-600 dark:text-stone-300">"{{ r.reporte.comentario }}"</p>
              <button
                type="button"
                (click)="revisar(r.reporte)"
                [disabled]="ocupado()"
                class="mt-3 text-xs font-semibold px-3 py-1.5 rounded-lg bg-white dark:bg-stone-900 border border-primary-300 dark:border-primary-800 text-primary-700 dark:text-primary-300 disabled:opacity-60"
              >
                Marcar como revisado
              </button>
            </div>
          </div>
        </section>

        <!-- Filtro por sucursal (admin) -->
        <div *ngIf="cuenta.esAdmin() && cuenta.sucursales().length > 1" class="flex gap-2 overflow-x-auto pb-1 mb-4 -mx-1 px-1">
          <button
            *ngFor="let s of filtros()"
            type="button"
            (click)="filtro.set(s.id)"
            [ngClass]="filtro() === s.id ? 'bg-carbon text-cream dark:bg-cream dark:text-carbon' : 'bg-white dark:bg-stone-800 text-carbon dark:text-cream'"
            class="shrink-0 px-3 py-1.5 rounded-full text-xs font-semibold shadow-sm"
          >
            {{ s.nombre }}
          </button>
        </div>

        <!-- Listado -->
        <p *ngIf="!visibles().length" class="text-sm text-stone-500 dark:text-stone-400 text-center py-10">
          {{ cuenta.esAdmin() ? 'Todavía no mandaste avisos. Tocá "+ Nuevo aviso".' : 'No hay avisos para tu sucursal.' }}
        </p>

        <div [ngClass]="enPanel() ? 'grid lg:grid-cols-2 gap-4 items-start' : 'space-y-3'">
          <article *ngFor="let p of visibles(); trackBy: porPedido" class="bg-white dark:bg-stone-800 rounded-2xl shadow p-4">
            <div class="flex items-start justify-between gap-3">
              <div class="min-w-0">
                <p *ngIf="cuenta.esAdmin()" class="text-xs text-stone-500 dark:text-stone-400">{{ p.sucursal }}</p>
                <h3 class="font-semibold text-carbon dark:text-cream">{{ p.titulo }}</h3>
                <p class="text-xs text-stone-500 dark:text-stone-400">
                  <ng-container *ngIf="p.llega_aprox; else sinFecha">Llega aprox. el {{ dia(p.llega_aprox) }}</ng-container>
                  <ng-template #sinFecha>Sin fecha estimada</ng-template>
                  · avisado el {{ p.creado_en | date: 'dd/MM' }}
                </p>
              </div>
              <div class="shrink-0 flex flex-col items-end gap-1">
                <span class="text-[11px] font-semibold px-2 py-0.5 rounded-full" [ngClass]="claseEstado(p)">{{ etiquetaEstado(p) }}</span>
                <span
                  *ngIf="!cuenta.esAdmin() && avisos.edicionSinVer(p)"
                  class="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-sky-100 text-sky-800 dark:bg-sky-900/40 dark:text-sky-300"
                >
                  Modificado
                </span>
              </div>
            </div>

            <!-- Última edición del admin: qué cambió -->
            <p
              *ngIf="p.editado_en"
              class="mt-2 rounded-lg px-2.5 py-1.5 text-xs"
              [ngClass]="!cuenta.esAdmin() && avisos.edicionSinVer(p) ? 'bg-sky-50 text-sky-900 dark:bg-sky-900/30 dark:text-sky-200' : 'text-stone-500 dark:text-stone-400'"
            >
              ✎ Modificado el {{ p.editado_en | date: 'dd/MM HH:mm' }}<span *ngIf="p.cambios">: {{ p.cambios }}</span>
            </p>

            <p *ngIf="p.mensaje" class="mt-2 text-sm text-carbon dark:text-cream whitespace-pre-line">{{ p.mensaje }}</p>

            <ul *ngIf="p.items.length" class="mt-3 divide-y divide-stone-100 dark:divide-stone-700 text-sm">
              <li *ngFor="let i of p.items" class="flex justify-between gap-3 py-1.5">
                <span class="text-carbon dark:text-cream">{{ i.nombre }}</span>
                <span class="shrink-0 font-semibold text-carbon dark:text-cream">{{ i.cantidad }} {{ i.unidad }}</span>
              </li>
            </ul>

            <!-- Último reporte -->
            <div *ngIf="p.reportes[0] as r" class="mt-3 rounded-xl bg-stone-50 dark:bg-stone-900 p-3 text-xs text-stone-600 dark:text-stone-300">
              <p class="font-semibold text-carbon dark:text-cream">
                {{ r.problemas.length ? 'Reportado: ' + textoProblemas(r) : 'Confirmado: llegó bien' }}
              </p>
              <p>{{ r.autor }} · {{ r.creado_en | date: 'dd/MM HH:mm' }}{{ r.revisado_en ? ' · revisado por el admin' : '' }}</p>
              <p *ngFor="let d of diferencias(r.items)">• {{ d }}</p>
              <p *ngIf="r.comentario" class="italic">"{{ r.comentario }}"</p>
            </div>

            <!-- Encargado: responder -->
            <div *ngIf="!cuenta.esAdmin() && p.estado !== 'cancelado'" class="flex gap-2 mt-4">
              <button
                *ngIf="p.estado === 'pendiente'"
                type="button"
                (click)="llegoBien(p)"
                [disabled]="ocupado()"
                class="flex-1 py-2.5 rounded-lg bg-sage-600 hover:bg-sage-700 text-white text-sm font-semibold disabled:opacity-60 active:scale-[0.98] transition-transform"
              >
                Llegó bien
              </button>
              <button
                type="button"
                (click)="abrirReporte(p)"
                [disabled]="ocupado()"
                class="flex-1 py-2.5 rounded-lg border border-primary-300 dark:border-primary-800 text-primary-700 dark:text-primary-300 text-sm font-semibold disabled:opacity-60 active:scale-[0.98] transition-transform"
              >
                {{ p.estado === 'pendiente' ? 'Algo salió mal' : 'Reportar otro problema' }}
              </button>
            </div>

            <!-- Admin: editar / cancelar -->
            <div *ngIf="cuenta.esAdmin() && p.estado !== 'cancelado'" class="flex items-center gap-4 mt-3">
              <button
                type="button"
                (click)="abrirEditar(p)"
                [disabled]="ocupado()"
                class="px-3 py-1.5 rounded-lg bg-stone-100 dark:bg-stone-700 text-carbon dark:text-cream text-xs font-semibold disabled:opacity-60 active:scale-[0.97] transition-transform"
              >
                ✎ Editar
              </button>
              <button
                *ngIf="p.estado === 'pendiente'"
                type="button"
                (click)="cancelar(p)"
                [disabled]="ocupado()"
                class="text-xs text-stone-500 dark:text-stone-400 underline disabled:opacity-60"
              >
                Cancelar este aviso
              </button>
            </div>
          </article>
        </div>
      </ng-container>
    </div>

    <!-- HOJA: nuevo aviso (admin) -->
    <div *ngIf="nuevoAbierto()" class="fixed inset-0 bg-black/40 flex items-end sm:items-center justify-center z-30" (click)="cerrarNuevo()">
      <div
        class="hoja bg-white dark:bg-stone-800 rounded-t-2xl sm:rounded-2xl shadow-lg w-full sm:max-w-lg max-h-[92vh] flex flex-col"
        style="padding-bottom: max(1rem, env(safe-area-inset-bottom));"
        (click)="$event.stopPropagation()"
      >
        <div class="p-5 pb-2">
          <h2 class="text-lg font-bold text-carbon dark:text-cream">{{ editando() ? 'Editar aviso' : 'Nuevo aviso' }}</h2>
          <p class="text-xs text-stone-500 dark:text-stone-400">
            {{ editando() ? 'Al guardar, al encargado le llega una notificación con lo que cambió.' : 'Le llega al encargado de cada sucursal que elijas.' }}
          </p>
        </div>

        <div class="overflow-y-auto px-5 flex-1 space-y-4 pb-2">
          <div>
            <p class="text-xs font-medium text-carbon dark:text-cream mb-1.5">Para</p>
            <p *ngIf="editando() as e; else elegirSucursales" class="text-sm font-semibold text-carbon dark:text-cream">{{ e.sucursal }}</p>
            <ng-template #elegirSucursales>
            <div class="flex flex-wrap gap-2">
              <button
                *ngFor="let s of cuenta.sucursales()"
                type="button"
                (click)="alternarSucursal(s.id)"
                [attr.aria-pressed]="sucursalesElegidas().includes(s.id)"
                [ngClass]="sucursalesElegidas().includes(s.id) ? 'bg-carbon text-cream dark:bg-cream dark:text-carbon border-transparent' : 'bg-white dark:bg-stone-700 text-carbon dark:text-cream border-stone-300 dark:border-stone-600'"
                class="px-3 py-1.5 rounded-full border text-sm font-medium"
              >
                {{ s.nombre }}
              </button>
            </div>
            </ng-template>
          </div>

          <div>
            <label for="titulo" class="block text-xs font-medium text-carbon dark:text-cream mb-1">Título</label>
            <input id="titulo" type="text" [(ngModel)]="titulo" maxlength="80" class="w-full rounded-lg border border-stone-400 dark:border-stone-600 dark:bg-stone-700 dark:text-cream px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary-500" placeholder="Ej: Pedido de la semana" />
          </div>

          <div>
            <label for="llega" class="block text-xs font-medium text-carbon dark:text-cream mb-1">Llega aproximadamente</label>
            <input id="llega" type="date" [(ngModel)]="llegaAprox" class="w-full rounded-lg border border-stone-400 dark:border-stone-600 dark:bg-stone-700 dark:text-cream px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary-500" />
          </div>

          <div>
            <label for="mensaje" class="block text-xs font-medium text-carbon dark:text-cream mb-1">Mensaje (opcional)</label>
            <textarea id="mensaje" rows="2" [(ngModel)]="mensaje" maxlength="500" class="w-full rounded-lg border border-stone-400 dark:border-stone-600 dark:bg-stone-700 dark:text-cream px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary-500" placeholder="Ej: llega a la mañana, revisen las fechas de vencimiento"></textarea>
          </div>

          <div>
            <p class="text-xs font-medium text-carbon dark:text-cream mb-1.5">Insumos que van a llegar</p>
            <div *ngFor="let i of itemsNuevos(); let idx = index" class="flex items-center gap-2 py-1.5">
              <span class="flex-1 min-w-0 text-sm text-carbon dark:text-cream truncate">{{ i.nombre }}</span>
              <input
                type="number"
                inputmode="decimal"
                min="0"
                [ngModel]="i.cantidad"
                (ngModelChange)="cambiarCantidad(idx, $event)"
                [attr.aria-label]="'Cantidad de ' + i.nombre"
                class="w-20 rounded-lg border border-stone-400 dark:border-stone-600 dark:bg-stone-700 dark:text-cream px-2 py-1.5 text-sm text-center"
              />
              <span class="w-14 text-xs text-stone-500 dark:text-stone-400 truncate">{{ i.unidad }}</span>
              <button type="button" (click)="quitarItem(idx)" class="w-7 h-7 rounded-full text-stone-400 hover:text-primary-600" [attr.aria-label]="'Quitar ' + i.nombre">✕</button>
            </div>
            <input type="search" [(ngModel)]="busqueda" class="w-full rounded-lg border border-stone-400 dark:border-stone-600 dark:bg-stone-700 dark:text-cream px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary-500 mt-1" placeholder="Buscar insumo para agregar..." />
            <ul *ngIf="sugerencias().length" class="mt-1 rounded-lg border border-stone-200 dark:border-stone-700 divide-y divide-stone-100 dark:divide-stone-700 max-h-48 overflow-y-auto">
              <li *ngFor="let s of sugerencias()">
                <button type="button" (click)="agregarItem(s)" class="w-full text-left px-3 py-2 text-sm text-carbon dark:text-cream hover:bg-stone-50 dark:hover:bg-stone-700">
                  + {{ nombreVisible(s) }} <span class="text-xs text-stone-500">({{ s.unidad || 'unidad' }})</span>
                </button>
              </li>
            </ul>
          </div>

          <ul *ngIf="erroresNuevo().length && intentoEnviar()" class="text-xs text-primary-700 dark:text-primary-300 space-y-0.5" role="alert">
            <li *ngFor="let e of erroresNuevo()">• {{ e }}</li>
          </ul>
          <app-detalle-error *ngIf="errorHoja() as e" [error]="e"></app-detalle-error>
        </div>

        <div class="flex gap-2 px-5 pt-3">
          <button type="button" (click)="cerrarNuevo()" class="flex-1 py-3 rounded-lg bg-stone-200 dark:bg-stone-700 text-carbon dark:text-cream font-medium">Cancelar</button>
          <button type="button" (click)="enviarNuevo()" [disabled]="ocupado()" class="flex-1 py-3 rounded-lg bg-primary-600 text-white font-semibold disabled:opacity-60">
            {{ ocupado() ? 'Guardando...' : editando() ? 'Guardar cambios' : 'Enviar aviso' }}
          </button>
        </div>
      </div>
    </div>

    <!-- HOJA: algo salió mal (encargado) -->
    <div *ngIf="pedidoReporte() as p" class="fixed inset-0 bg-black/40 flex items-end sm:items-center justify-center z-30" (click)="cerrarReporte()">
      <div
        class="hoja bg-white dark:bg-stone-800 rounded-t-2xl sm:rounded-2xl shadow-lg w-full sm:max-w-lg max-h-[92vh] flex flex-col"
        style="padding-bottom: max(1rem, env(safe-area-inset-bottom));"
        (click)="$event.stopPropagation()"
      >
        <div class="p-5 pb-2">
          <h2 class="text-lg font-bold text-carbon dark:text-cream">¿Qué salió mal?</h2>
          <p class="text-xs text-stone-500 dark:text-stone-400">{{ p.titulo }} · le llega al administrador.</p>
        </div>

        <div class="overflow-y-auto px-5 flex-1 space-y-4 pb-2">
          <div class="grid grid-cols-2 gap-2">
            <button
              *ngFor="let o of opciones"
              type="button"
              (click)="alternarProblema(o.valor)"
              [attr.aria-pressed]="problemas().includes(o.valor)"
              [ngClass]="problemas().includes(o.valor) ? 'border-primary-600 bg-primary-50 dark:bg-primary-900/30' : 'border-stone-200 dark:border-stone-700'"
              class="text-left rounded-xl border-2 p-2.5 active:scale-[0.98] transition-transform"
            >
              <p class="text-sm font-semibold text-carbon dark:text-cream">{{ o.etiqueta }}</p>
              <p class="text-[11px] leading-snug text-stone-500 dark:text-stone-400">{{ o.ayuda }}</p>
            </button>
          </div>

          <div *ngIf="itemsReporte().length">
            <p class="text-xs font-medium text-carbon dark:text-cream mb-1">¿Cuánto llegó de cada insumo?</p>
            <div *ngFor="let i of itemsReporte(); let idx = index" class="flex items-center gap-2 py-1.5">
              <span class="flex-1 min-w-0 text-sm text-carbon dark:text-cream truncate">{{ i.nombre }}</span>
              <span class="text-xs text-stone-500 dark:text-stone-400">de {{ i.esperado }}</span>
              <input
                type="number"
                inputmode="decimal"
                min="0"
                [ngModel]="i.recibido"
                (ngModelChange)="cambiarRecibido(idx, $event)"
                [attr.aria-label]="'Cantidad recibida de ' + i.nombre"
                [ngClass]="i.recibido !== i.esperado ? 'border-primary-500 ring-1 ring-primary-500/40' : 'border-stone-400 dark:border-stone-600'"
                class="w-20 rounded-lg border dark:bg-stone-700 dark:text-cream px-2 py-1.5 text-sm text-center"
              />
              <span class="w-12 text-xs text-stone-500 dark:text-stone-400 truncate">{{ i.unidad }}</span>
            </div>
          </div>

          <div>
            <label for="comentario" class="block text-xs font-medium text-carbon dark:text-cream mb-1">
              Comentario {{ problemas().includes('otro') || problemas().includes('otro_insumo') ? '(obligatorio)' : '(opcional)' }}
            </label>
            <textarea id="comentario" rows="2" [(ngModel)]="comentario" maxlength="500" class="w-full rounded-lg border border-stone-400 dark:border-stone-600 dark:bg-stone-700 dark:text-cream px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary-500" placeholder="Contá lo que pasó"></textarea>
          </div>

          <ul *ngIf="revision().advertencias.length" class="text-xs text-amber-800 dark:text-amber-300 space-y-0.5">
            <li *ngFor="let a of revision().advertencias">⚠ {{ a }}</li>
          </ul>
          <ul *ngIf="revision().errores.length && intentoEnviar()" class="text-xs text-primary-700 dark:text-primary-300 space-y-0.5" role="alert">
            <li *ngFor="let e of revision().errores">• {{ e }}</li>
          </ul>
          <app-detalle-error *ngIf="errorHoja() as e" [error]="e"></app-detalle-error>
        </div>

        <div class="flex gap-2 px-5 pt-3">
          <button type="button" (click)="cerrarReporte()" class="flex-1 py-3 rounded-lg bg-stone-200 dark:bg-stone-700 text-carbon dark:text-cream font-medium">Cancelar</button>
          <button type="button" (click)="enviarReporte()" [disabled]="ocupado()" class="flex-1 py-3 rounded-lg bg-primary-600 text-white font-semibold disabled:opacity-60">
            {{ ocupado() ? 'Enviando...' : 'Avisar al admin' }}
          </button>
        </div>
      </div>
    </div>
  `,
  host: { class: 'block' },
})
export class AvisosComponent implements OnDestroy {
  /** En el panel de la PC: más ancho y en dos columnas. */
  readonly enPanel = input(false);
  /** Catálogo para elegir insumos; si no se pasa, el del teléfono. El panel pasa el central. */
  readonly catalogo = input<ItemCatalogo[] | null>(null);

  avisos = inject(AvisosService);
  cuenta = inject(CuentaService);
  emergencia = inject(EmergenciaService);
  private localStock = inject(LocalStockService);
  private dialogo = inject(DialogoService);

  readonly opciones = OPCIONES_PROBLEMA;
  readonly nombreVisible = nombreVisible;
  readonly diferencias = diferencias;
  readonly etiquetaProblema = etiquetaProblema;

  ocupado = signal(false);
  intentoEnviar = signal(false);
  errorHoja = signal<DetalleError | null>(null);

  // ---- Listado ----
  filtro = signal<string>('todas');
  filtros = computed(() => [{ id: 'todas', nombre: 'Todas' }, ...this.cuenta.sucursales()]);
  visibles = computed(() => {
    const f = this.filtro();
    return this.avisos.pedidos().filter((p) => f === 'todas' || p.sucursal_id === f);
  });

  constructor() {
    void this.avisos.cargar();
  }

  /** Al salir de la pantalla, las modificaciones que el encargado ya vio dejan de marcarse. */
  ngOnDestroy(): void {
    this.avisos.marcarEdicionesVistas();
  }

  porPedido = (_: number, p: Pedido) => p.id;
  porReporte = (_: number, r: { reporte: ReportePedido }) => r.reporte.id;
  dia = formatearDia;

  etiquetaEstado(p: Pedido): string {
    return ETIQUETA_ESTADO[p.estado];
  }

  claseEstado(p: Pedido): string {
    switch (p.estado) {
      case 'recibido':
        return 'bg-sage-500/15 text-sage-700 dark:text-sage-500';
      case 'con_problemas':
        return 'bg-primary-600 text-white';
      case 'cancelado':
        return 'bg-stone-200 dark:bg-stone-700 text-stone-500 dark:text-stone-400 line-through';
      default:
        return 'bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-300';
    }
  }

  textoProblemas(r: ReportePedido): string {
    return r.problemas.map(etiquetaProblema).join(', ');
  }

  // ---- Nuevo aviso (admin) ----
  nuevoAbierto = signal(false);
  sucursalesElegidas = signal<string[]>([]);
  private tituloSignal = signal('');
  get titulo(): string {
    return this.tituloSignal();
  }
  set titulo(v: string) {
    this.tituloSignal.set(v);
  }
  mensaje = '';
  llegaAprox = '';
  itemsNuevos = signal<ItemNuevo[]>([]);
  private busquedaTexto = signal('');
  get busqueda(): string {
    return this.busquedaTexto();
  }
  set busqueda(v: string) {
    this.busquedaTexto.set(v);
  }

  sugerencias = computed(() => {
    const q = this.busquedaTexto().trim();
    if (q.length < 2) return [];
    const ya = new Set(this.itemsNuevos().map((i) => i.insumo_id));
    return (this.catalogo() ?? this.localStock.obtenerCatalogo())
      .filter((i) => !ya.has(i.id) && coincideBusqueda(q, i.nombre, i.nombre_display))
      .slice(0, 8);
  });

  erroresNuevo = computed(() => revisarPedido(this.tituloSignal(), this.sucursalesElegidas(), this.itemsNuevos()));

  /** Aviso que se está editando (null = la hoja está en modo "nuevo"). */
  editando = signal<Pedido | null>(null);

  abrirNuevo(): void {
    this.editando.set(null);
    this.titulo = 'Pedido de la semana';
    this.mensaje = '';
    this.llegaAprox = '';
    this.busqueda = '';
    this.itemsNuevos.set([]);
    this.sucursalesElegidas.set([]);
    this.intentoEnviar.set(false);
    this.errorHoja.set(null);
    this.nuevoAbierto.set(true);
  }

  /** Misma hoja que "Nuevo aviso", cargada con el aviso; la sucursal no se cambia. */
  abrirEditar(p: Pedido): void {
    this.editando.set(p);
    this.titulo = p.titulo;
    this.mensaje = p.mensaje;
    this.llegaAprox = p.llega_aprox ?? '';
    this.busqueda = '';
    this.itemsNuevos.set(p.items.map((i) => ({ insumo_id: i.insumo_id, nombre: i.nombre, unidad: i.unidad, cantidad: i.cantidad })));
    this.sucursalesElegidas.set([p.sucursal_id]);
    this.intentoEnviar.set(false);
    this.errorHoja.set(null);
    this.nuevoAbierto.set(true);
  }

  cerrarNuevo(): void {
    if (!this.ocupado()) this.nuevoAbierto.set(false);
  }

  alternarSucursal(id: string): void {
    this.sucursalesElegidas.update((l) => (l.includes(id) ? l.filter((x) => x !== id) : [...l, id]));
  }

  agregarItem(i: ItemCatalogo): void {
    this.itemsNuevos.update((l) => [...l, { insumo_id: i.id, nombre: nombreVisible(i), unidad: i.unidad, cantidad: null }]);
    this.busqueda = '';
  }

  quitarItem(idx: number): void {
    this.itemsNuevos.update((l) => l.filter((_, i) => i !== idx));
  }

  cambiarCantidad(idx: number, valor: number | null): void {
    this.itemsNuevos.update((l) => l.map((i, n) => (n === idx ? { ...i, cantidad: valor } : i)));
  }

  async enviarNuevo(): Promise<void> {
    this.intentoEnviar.set(true);
    if (this.erroresNuevo().length) return;
    const editado = this.editando();
    if (editado) {
      await this.guardarEdicion(editado);
      return;
    }
    const nombres = this.cuenta
      .sucursales()
      .filter((s) => this.sucursalesElegidas().includes(s.id))
      .map((s) => s.nombre)
      .join(', ');
    if (!(await this.dialogo.confirmar(`¿Mandar el aviso "${this.titulo.trim()}" a ${nombres}?`, 'Enviar'))) return;

    await this.trabajar('Crear el aviso', async () => {
      await this.avisos.crear({
        sucursalIds: this.sucursalesElegidas(),
        titulo: this.titulo,
        mensaje: this.mensaje,
        llegaAprox: this.llegaAprox || null,
        items: this.itemsNuevos().map((i) => ({ insumo_id: i.insumo_id, nombre: i.nombre, unidad: i.unidad, cantidad: i.cantidad! })),
      });
      this.nuevoAbierto.set(false);
    });
  }

  /** Muestra el resumen de lo que cambió antes de guardar; si no cambió nada, no molesta al encargado. */
  private async guardarEdicion(p: Pedido): Promise<void> {
    const nuevo = {
      titulo: this.titulo,
      mensaje: this.mensaje,
      llega_aprox: this.llegaAprox || null,
      items: this.itemsNuevos().map((i) => ({ insumo_id: i.insumo_id, nombre: i.nombre, unidad: i.unidad, cantidad: i.cantidad! })),
    };
    const cambios = describirCambios({ titulo: p.titulo, mensaje: p.mensaje, llega_aprox: p.llega_aprox, items: p.items }, nuevo);
    if (!cambios.length) {
      await this.dialogo.alertar('No cambiaste nada del aviso.');
      return;
    }
    const lista = cambios.map((c) => `• ${c}`).join('\n');
    if (!(await this.dialogo.confirmar(`Cambios en "${p.titulo}" (${p.sucursal}):\n\n${lista}\n\nAl encargado le llega una notificación.`, 'Guardar'))) return;

    await this.trabajar('Guardar los cambios del aviso', async () => {
      await this.avisos.editar(p, nuevo);
      this.nuevoAbierto.set(false);
      this.editando.set(null);
    });
  }

  async cancelar(p: Pedido): Promise<void> {
    if (!(await this.dialogo.confirmar(`¿Cancelar el aviso "${p.titulo}" para ${p.sucursal}?`, 'Cancelar aviso'))) return;
    await this.trabajarConAlerta('Cancelar el aviso', () => this.avisos.cancelar(p));
  }

  async revisar(r: ReportePedido): Promise<void> {
    await this.trabajarConAlerta('Marcar el reporte como revisado', () => this.avisos.marcarRevisado(r));
  }

  // ---- Reporte (encargado) ----
  pedidoReporte = signal<Pedido | null>(null);
  problemas = signal<ProblemaPedido[]>([]);
  itemsReporte = signal<ItemRecibido[]>([]);
  private comentarioSignal = signal('');
  get comentario(): string {
    return this.comentarioSignal();
  }
  set comentario(v: string) {
    this.comentarioSignal.set(v);
  }
  revision = computed(() => revisarReporte(this.problemas(), this.itemsReporte(), this.comentarioSignal()));

  async llegoBien(p: Pedido): Promise<void> {
    if (!(await this.dialogo.confirmar(`¿Confirmás que "${p.titulo}" llegó completo y bien?`, 'Llegó bien'))) return;
    await this.trabajarConAlerta('Mandar el reporte', () => this.avisos.reportar(p, [], itemsParaReporte(p.items), ''));
  }

  abrirReporte(p: Pedido): void {
    this.problemas.set([]);
    this.itemsReporte.set(itemsParaReporte(p.items));
    this.comentario = '';
    this.intentoEnviar.set(false);
    this.errorHoja.set(null);
    this.pedidoReporte.set(p);
  }

  cerrarReporte(): void {
    if (!this.ocupado()) this.pedidoReporte.set(null);
  }

  alternarProblema(p: ProblemaPedido): void {
    const activo = !this.problemas().includes(p);
    this.problemas.update((l) => (activo ? [...l, p] : l.filter((x) => x !== p)));
    // "No llegó": lo recibido pasa a 0 (se puede corregir si llegó algo).
    if (p === 'no_llego' && activo) this.itemsReporte.update((l) => l.map((i) => ({ ...i, recibido: 0 })));
  }

  cambiarRecibido(idx: number, valor: number | null): void {
    this.itemsReporte.update((l) => l.map((i, n) => (n === idx ? { ...i, recibido: valor } : i)));
  }

  async enviarReporte(): Promise<void> {
    const p = this.pedidoReporte();
    if (!p) return;
    this.intentoEnviar.set(true);
    if (this.revision().errores.length) return;
    await this.trabajar('Mandar el reporte', async () => {
      await this.avisos.reportar(p, this.problemas(), this.itemsReporte(), this.comentario);
      this.pedidoReporte.set(null);
    });
  }

  // ---- Utilidades ----

  /** Para acciones dentro de una hoja: el error queda a la vista en la hoja. */
  private async trabajar(paso: string, accion: () => Promise<void>): Promise<void> {
    this.ocupado.set(true);
    this.errorHoja.set(null);
    try {
      await accion();
      navigator.vibrate?.(30);
    } catch (e) {
      this.errorHoja.set(interpretarError(e, paso));
    } finally {
      this.ocupado.set(false);
    }
  }

  /** Para acciones desde el listado: el error se muestra en un cartel. */
  private async trabajarConAlerta(paso: string, accion: () => Promise<void>): Promise<void> {
    this.ocupado.set(true);
    try {
      await accion();
      navigator.vibrate?.(30);
    } catch (e) {
      const d = interpretarError(e, paso);
      await this.dialogo.alertar(`${d.titulo}\n\n${d.mensaje}\n\nDetalle: ${d.tecnico}`);
    } finally {
      this.ocupado.set(false);
    }
  }
}
