import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { LocalStockService } from '../../core/services/local-stock.service';
import { StockEnVivoService } from '../../core/services/stock-en-vivo.service';
import { DialogoService } from '../../core/services/dialogo.service';
import { ItemEnVivo, Stock, TipoMovimientoEnVivo, nombreVisible } from '../../core/models/producto.model';
import { CantidadPipe } from '../../shared/pipes/cantidad.pipe';
import { coincideBusqueda } from '../../shared/busqueda';

interface OpcionMovimiento {
  tipo: TipoMovimientoEnVivo;
  etiqueta: string;
  clases: string;
}

/**
 * "Stock en vivo": elegí un stock ya finalizado del historial como punto de
 * partida, y a partir de ahí cargá entradas/consumos/desperdicios por
 * insumo, el total de cada uno se actualiza al instante.
 */
@Component({
  selector: 'app-stock-en-vivo',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CommonModule, FormsModule, CantidadPipe],
  template: `
    <!-- Notificación al guardar el stock en el historial -->
    <div
      *ngIf="toastMensaje()"
      class="fixed left-1/2 -translate-x-1/2 z-40 bg-sage-600 text-white text-sm font-semibold px-4 py-2.5 rounded-full shadow-lg flex items-center gap-2"
      style="top: max(0.75rem, env(safe-area-inset-top));"
    >
      <span>✓</span>
      <span>{{ toastMensaje() }}</span>
    </div>

    <div class="max-w-xl mx-auto px-4 py-6" [class.pb-24]="sesion()">
      <h1 class="text-2xl font-bold text-carbon dark:text-cream mb-1">Stock en vivo</h1>

      <!-- Paso 1: elegir stock base -->
      <ng-container *ngIf="!sesion()">
        <p class="text-sm text-stone-500 dark:text-stone-400 mb-4">
          Elegí un stock del historial como punto de partida. A partir de ahí vas a poder cargarle entradas, consumos y
          desperdicios, viendo el total actualizado al instante.
        </p>

        <div *ngIf="!stocks().length" class="bg-white dark:bg-stone-800 rounded-2xl shadow p-4 text-center">
          <p class="text-sm text-stone-500 dark:text-stone-400">Todavía no hay ningún stock finalizado en el historial.</p>
        </div>

        <div class="space-y-2">
          <button
            type="button"
            *ngFor="let stock of stocks()"
            (click)="elegirBase(stock)"
            class="w-full text-left flex items-center justify-between gap-3 bg-white dark:bg-stone-800 hover:bg-stone-50 dark:hover:bg-stone-700 rounded-2xl shadow p-4 transition-colors"
          >
            <div class="min-w-0">
              <h2 class="text-sm font-semibold text-carbon dark:text-cream">{{ stock.tipo || 'General' }}</h2>
              <p class="text-xs text-stone-500 dark:text-stone-400">
                {{ stock.fecha_hora | date: 'dd/MM/yy HH:mm' }} — {{ stock.encargado }} — {{ stock.items.length }} insumos
              </p>
            </div>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="w-5 h-5 text-stone-400 shrink-0">
              <path d="M9 18l6-6-6-6" />
            </svg>
          </button>
        </div>
      </ng-container>

      <!-- Paso 2: vista en vivo -->
      <ng-container *ngIf="sesion() as s">
        <ng-container *ngIf="!mostrandoResumen()">
          <div class="bg-white dark:bg-stone-800 rounded-2xl shadow p-4 mb-4">
            <p class="text-xs text-stone-500 dark:text-stone-400">
              Base: <strong class="text-carbon dark:text-cream">{{ s.tipo || 'General' }}</strong> del
              {{ s.stockOrigenFecha | date: 'dd/MM/yy HH:mm' }}
            </p>
            <div class="flex gap-2 mt-3">
              <button
                type="button"
                (click)="cambiarBase()"
                class="flex-1 text-xs bg-stone-200 dark:bg-stone-700 hover:bg-stone-300 dark:hover:bg-stone-600 text-carbon dark:text-cream font-semibold py-2 rounded-lg transition-colors"
              >
                Cambiar stock base
              </button>
              <button
                type="button"
                (click)="cerrarSesion()"
                class="flex-1 text-xs bg-stone-200 dark:bg-stone-700 hover:bg-stone-300 dark:hover:bg-stone-600 text-carbon dark:text-cream font-semibold py-2 rounded-lg transition-colors"
              >
                Cerrar sesión
              </button>
            </div>
          </div>

          <input
            type="text"
            [ngModel]="filtro()"
            (ngModelChange)="filtro.set($event)"
            placeholder="Buscar insumo..."
            class="w-full rounded-lg border border-stone-400 dark:border-stone-600 dark:bg-stone-700 dark:text-cream px-3 py-2.5 text-sm mb-3 focus:outline-none focus:ring-2 focus:ring-primary-500"
          />

          <div class="space-y-2 mb-6">
            <button
              type="button"
              *ngFor="let item of itemsFiltrados()"
              (click)="abrirModal(item)"
              class="w-full text-left flex items-center justify-between gap-3 bg-white dark:bg-stone-800 hover:bg-stone-50 dark:hover:bg-stone-700 rounded-2xl shadow p-3.5 transition-colors"
            >
              <div class="min-w-0">
                <h3 class="text-sm font-semibold text-carbon dark:text-cream truncate">{{ nombreVisible(item) }}</h3>
                <p class="text-xs text-stone-500 dark:text-stone-400">{{ unidadDe(item) }}</p>
              </div>
              <span
                class="text-lg font-bold shrink-0"
                [class.text-carbon]="item.cantidadActual === item.cantidadBase"
                [class.dark:text-cream]="item.cantidadActual === item.cantidadBase"
                [class.text-sage-600]="item.cantidadActual > item.cantidadBase"
                [class.text-red-600]="item.cantidadActual < item.cantidadBase"
              >
                {{ item.cantidadActual | cantidad }}
              </span>
            </button>

            <p *ngIf="!itemsFiltrados().length" class="text-sm text-stone-500 dark:text-stone-400 text-center py-4">
              No hay insumos que coincidan con la búsqueda.
            </p>
          </div>

          <div *ngIf="s.movimientos.length">
            <h2 class="text-sm font-semibold text-carbon dark:text-cream mb-2">Movimientos recientes</h2>
            <div class="space-y-1.5">
              <div
                *ngFor="let mov of s.movimientos.slice(0, 15)"
                class="flex items-center justify-between gap-3 bg-white dark:bg-stone-800 rounded-xl shadow-sm px-3.5 py-2.5 text-xs"
              >
                <div class="min-w-0">
                  <p class="text-carbon dark:text-cream font-medium truncate">{{ nombreItem(mov.producto_id) }}</p>
                  <p class="text-stone-500 dark:text-stone-400">
                    {{ etiquetaTipo(mov.tipo) }} · {{ mov.fecha_hora | date: 'HH:mm' }}{{ mov.nota ? ' · ' + mov.nota : '' }}
                  </p>
                </div>
                <span
                  class="font-semibold shrink-0"
                  [class.text-sage-600]="mov.tipo === 'entrada'"
                  [class.text-red-600]="mov.tipo !== 'entrada'"
                >
                  {{ mov.tipo === 'entrada' ? '+' : '-' }}{{ mov.cantidad | cantidad }}
                </span>
              </div>
            </div>
          </div>
        </ng-container>

        <!-- Paso 3: resumen final, antes de guardar en el historial -->
        <ng-container *ngIf="mostrandoResumen()">
          <p class="text-sm text-stone-500 dark:text-stone-400 mb-4">
            Este es el stock final, con {{ s.movimientos.length }} movimiento(s) aplicado(s) sobre la base. Al confirmar
            se guarda como un stock más en el Historial, identificado como "En vivo".
          </p>

          <div class="bg-white dark:bg-stone-800 rounded-2xl shadow divide-y divide-stone-100 dark:divide-stone-700 mb-6">
            <div *ngFor="let item of itemsOrdenados()" class="flex items-center justify-between gap-3 px-4 py-3">
              <div class="min-w-0">
                <p class="text-sm font-semibold text-carbon dark:text-cream truncate">{{ nombreVisible(item) }}</p>
                <p class="text-xs text-stone-500 dark:text-stone-400">Base: {{ item.cantidadBase | cantidad }}</p>
              </div>
              <div class="text-right shrink-0">
                <p class="text-base font-bold text-carbon dark:text-cream">{{ item.cantidadActual | cantidad }}</p>
                <p
                  *ngIf="item.cantidadActual !== item.cantidadBase"
                  class="text-xs font-semibold"
                  [class.text-sage-600]="item.cantidadActual > item.cantidadBase"
                  [class.text-red-600]="item.cantidadActual < item.cantidadBase"
                >
                  {{ item.cantidadActual > item.cantidadBase ? '+' : '' }}{{ item.cantidadActual - item.cantidadBase | cantidad }}
                </p>
              </div>
            </div>
          </div>
        </ng-container>
      </ng-container>
    </div>

    <!-- Barra fija de acciones del paso 2/3 (mismo criterio de z-index que el resto de la app:
         por encima de la navbar, que si no queda tapando estos botones). -->
    <div
      *ngIf="sesion()"
      class="fixed bottom-0 inset-x-0 bg-white dark:bg-stone-800 border-t border-stone-300 dark:border-stone-700 px-4 py-3 flex gap-2 z-30"
      style="padding-bottom: max(0.75rem, env(safe-area-inset-bottom));"
    >
      <div class="max-w-xl mx-auto flex gap-2 w-full">
        <ng-container *ngIf="!mostrandoResumen()">
          <button (click)="mostrandoResumen.set(true)" class="flex-1 py-3 rounded-lg bg-primary-600 text-white font-semibold">
            Finalizar stock
          </button>
        </ng-container>
        <ng-container *ngIf="mostrandoResumen()">
          <button (click)="mostrandoResumen.set(false)" class="flex-1 py-3 rounded-lg bg-stone-200 dark:bg-stone-700 text-carbon dark:text-cream font-medium">
            Volver
          </button>
          <button (click)="confirmarFinalizacion()" [disabled]="guardando()" class="flex-1 py-3 rounded-lg bg-primary-600 disabled:opacity-60 text-white font-semibold">
            Guardar en historial
          </button>
        </ng-container>
      </div>
    </div>

    <!-- Modal: registrar movimiento sobre un insumo -->
    <div *ngIf="itemActivo() as item" class="fixed inset-0 bg-black/40 flex items-end sm:items-center justify-center z-30 px-4">
      <div
        class="bg-white dark:bg-stone-800 rounded-t-2xl sm:rounded-2xl shadow-lg w-full sm:max-w-sm p-5"
        style="padding-bottom: max(1.25rem, env(safe-area-inset-bottom));"
      >
        <h3 class="text-lg font-bold text-carbon dark:text-cream mb-1">{{ nombreVisible(item) }}</h3>
        <p class="text-xs text-stone-500 dark:text-stone-400 mb-4">Actual: {{ item.cantidadActual | cantidad }} {{ unidadDe(item) }}</p>

        <div class="grid grid-cols-3 gap-2 mb-4">
          <button
            type="button"
            *ngFor="let opcion of opcionesMovimiento"
            (click)="tipoSeleccionado.set(opcion.tipo)"
            class="text-xs font-semibold py-2 rounded-lg border-2 transition-colors"
            [class]="tipoSeleccionado() === opcion.tipo ? opcion.clases : 'border-stone-300 dark:border-stone-600 text-stone-500 dark:text-stone-400'"
          >
            {{ opcion.etiqueta }}
          </button>
        </div>

        <input
          type="number"
          [(ngModel)]="cantidadIngresada"
          [placeholder]="'Cantidad en ' + unidadDe(item)"
          min="0"
          step="any"
          class="w-full rounded-lg border border-stone-400 dark:border-stone-600 dark:bg-stone-700 dark:text-cream px-3 py-3 text-base mb-3 focus:outline-none focus:ring-2 focus:ring-primary-500"
        />
        <p *ngIf="excedeStock(item)" class="-mt-1 mb-3 text-xs text-red-600 dark:text-red-400">
          No puede salir más de lo que hay: quedan {{ item.cantidadActual | cantidad }} {{ unidadDe(item) }}.
        </p>
        <input
          type="text"
          [(ngModel)]="notaIngresada"
          placeholder="Nota (opcional)"
          class="w-full rounded-lg border border-stone-400 dark:border-stone-600 dark:bg-stone-700 dark:text-cream px-3 py-3 text-base mb-4 focus:outline-none focus:ring-2 focus:ring-primary-500"
        />

        <div class="flex gap-2">
          <button type="button" (click)="cerrarModal()" class="flex-1 py-3 rounded-lg bg-stone-200 dark:bg-stone-700 text-carbon dark:text-cream font-medium">
            Cancelar
          </button>
          <button
            type="button"
            [disabled]="!cantidadValida()"
            (click)="confirmarMovimiento()"
            class="flex-1 py-3 rounded-lg bg-primary-600 disabled:opacity-60 text-white font-semibold"
          >
            Guardar
          </button>
        </div>
      </div>
    </div>
  `,
})
export class StockEnVivoComponent {
  private localStock = inject(LocalStockService);
  private stockEnVivo = inject(StockEnVivoService);
  private dialogo = inject(DialogoService);

  nombreVisible = nombreVisible;

  sesion = this.stockEnVivo.sesion;
  stocks = signal<Stock[]>(this.localStock.listarStocks());

  // Tiene que ser un signal: `computed` solo se recalcula cuando cambia un
  // signal que leyó adentro. Con una propiedad común, el filtro quedaba
  // cacheado para siempre y escribir en el buscador no filtraba nada.
  filtro = signal('');
  itemsFiltrados = computed(() => {
    const s = this.sesion();
    if (!s) return [];
    const texto = this.filtro();
    const items = texto.trim()
      ? s.items.filter((i) => coincideBusqueda(texto, i.nombre, i.nombre_display, i.unidad))
      : s.items;
    return [...items].sort((a, b) => nombreVisible(a).localeCompare(nombreVisible(b)));
  });

  itemsOrdenados = computed(() => {
    const s = this.sesion();
    if (!s) return [];
    return [...s.items].sort((a, b) => nombreVisible(a).localeCompare(nombreVisible(b)));
  });

  mostrandoResumen = signal(false);
  guardando = signal(false);
  toastMensaje = signal('');
  private toastTimeoutId?: ReturnType<typeof setTimeout>;

  itemActivo = signal<ItemEnVivo | null>(null);
  tipoSeleccionado = signal<TipoMovimientoEnVivo>('entrada');
  cantidadIngresada: number | null = null;
  notaIngresada = '';

  readonly opcionesMovimiento: OpcionMovimiento[] = [
    { tipo: 'entrada', etiqueta: '➕ Entrada', clases: 'border-sage-600 bg-sage-600/10 text-sage-600' },
    { tipo: 'consumo', etiqueta: '🍽 Consumo', clases: 'border-primary-600 bg-primary-600/10 text-primary-600' },
    { tipo: 'desperdicio', etiqueta: '🗑 Desperdicio', clases: 'border-red-600 bg-red-600/10 text-red-600' },
  ];

  async elegirBase(stock: Stock): Promise<void> {
    this.stockEnVivo.iniciarDesdeStock(stock);
  }

  async cambiarBase(): Promise<void> {
    const confirmar = await this.dialogo.confirmar(
      'Esto descarta los movimientos cargados en la sesión actual y arranca de nuevo desde otro stock. ¿Continuar?'
    );
    if (!confirmar) return;
    this.stockEnVivo.finalizarSesion();
    this.mostrandoResumen.set(false);
    this.stocks.set(this.localStock.listarStocks());
  }

  async cerrarSesion(): Promise<void> {
    const confirmar = await this.dialogo.confirmar('Esto cierra la sesión de Stock en vivo y descarta los movimientos cargados. ¿Continuar?');
    if (!confirmar) return;
    this.stockEnVivo.finalizarSesion();
    this.mostrandoResumen.set(false);
    this.stocks.set(this.localStock.listarStocks());
  }

  async confirmarFinalizacion(): Promise<void> {
    const confirmar = await this.dialogo.confirmar(
      'Esto guarda el stock actual en el Historial (identificado como "En vivo") y cierra la sesión. ¿Continuar?',
      'Guardar'
    );
    if (!confirmar) return;

    this.guardando.set(true);
    try {
      this.stockEnVivo.finalizarEnHistorial();
      this.mostrandoResumen.set(false);
      this.stocks.set(this.localStock.listarStocks());
      this.mostrarToast('Stock en vivo guardado en el historial');
    } finally {
      this.guardando.set(false);
    }
  }

  private mostrarToast(mensaje: string): void {
    clearTimeout(this.toastTimeoutId);
    this.toastMensaje.set(mensaje);
    this.toastTimeoutId = setTimeout(() => this.toastMensaje.set(''), 3000);
  }

  abrirModal(item: ItemEnVivo): void {
    this.itemActivo.set(item);
    this.tipoSeleccionado.set('entrada');
    this.cantidadIngresada = null;
    this.notaIngresada = '';
  }

  cerrarModal(): void {
    this.itemActivo.set(null);
  }

  /** Una salida (consumo o desperdicio) no puede ser mayor a lo que hay. */
  excedeStock(item: ItemEnVivo): boolean {
    return (
      this.tipoSeleccionado() !== 'entrada' &&
      typeof this.cantidadIngresada === 'number' &&
      this.cantidadIngresada > item.cantidadActual + 1e-9
    );
  }

  cantidadValida(): boolean {
    const item = this.itemActivo();
    return typeof this.cantidadIngresada === 'number' && this.cantidadIngresada > 0 && !!item && !this.excedeStock(item);
  }

  confirmarMovimiento(): void {
    const item = this.itemActivo();
    if (!item || !this.cantidadValida()) return;

    const registrado = this.stockEnVivo.registrarMovimiento(item.producto_id, this.tipoSeleccionado(), this.cantidadIngresada as number, this.notaIngresada);
    if (registrado) this.cerrarModal();
  }

  unidadDe(item: ItemEnVivo): string {
    return (item.unidadTotal || item.unidad || 'unidades').toLowerCase();
  }

  nombreItem(producto_id: string): string {
    const item = this.sesion()?.items.find((i) => i.producto_id === producto_id);
    return item ? nombreVisible(item) : producto_id;
  }

  etiquetaTipo(tipo: TipoMovimientoEnVivo): string {
    return this.opcionesMovimiento.find((o) => o.tipo === tipo)?.etiqueta ?? tipo;
  }
}
