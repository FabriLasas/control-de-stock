import { ChangeDetectionStrategy, Component, computed, inject, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ExcelExportService } from '../../core/services/excel-export.service';
import { LocalStockService } from '../../core/services/local-stock.service';
import { DialogoService } from '../../core/services/dialogo.service';
import { SincronizacionService } from '../../core/services/sincronizacion.service';
import { formatearFechaHora } from '../../shared/fechas';
import { calcularTotalItem, ItemStock, nombreVisible, Stock } from '../../core/models/producto.model';
import { CantidadPipe } from '../../shared/pipes/cantidad.pipe';
import { coincideBusqueda } from '../../shared/busqueda';
import { LongPressDirective } from '../../shared/directives/long-press.directive';
import { MenuAccionesStockComponent } from '../../shared/components/menu-acciones-stock/menu-acciones-stock.component';

/**
 * Historial de stocks: muestra automáticamente todos los stocks finalizados en
 * este teléfono (solo lectura, para corregir uno hay que hacerlo desde
 * "Stock" dentro de la ventana de edición; el cambio se refleja acá solo). Al
 * ser una pantalla de solo lectura también sirve, desde una PC, para importar
 * y consolidar los Excel de otras sucursales/encargados.
 */
@Component({
  selector: 'app-dashboard',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CommonModule, FormsModule, LongPressDirective, MenuAccionesStockComponent, CantidadPipe],
  template: `
    <div class="max-w-5xl mx-auto px-4 py-6">
      <div class="flex items-center justify-between flex-wrap gap-3 mb-6">
        <div>
          <h1 class="text-2xl font-bold text-carbon dark:text-cream">Historial de stocks</h1>
          <p class="text-sm text-stone-500 dark:text-stone-400">
            Los stocks finalizados en este teléfono aparecen acá, de solo lectura. Tocá el ⋮ (o mantenelo apretado) para compartir o eliminar.
          </p>
        </div>

        <div class="flex gap-2">
          <label
            class="bg-stone-200 dark:bg-stone-700 hover:bg-stone-300 dark:hover:bg-stone-600 text-carbon dark:text-cream font-semibold px-4 py-2 rounded-lg cursor-pointer text-sm"
            [class.opacity-60]="importando()"
          >
            {{ importando() ? 'Importando...' : '⬆ Importar Excel' }}
            <input type="file" accept=".xlsx,.xls" multiple class="hidden" [disabled]="importando()" (change)="onArchivosSeleccionados($event)" />
          </label>
          <button
            (click)="exportarConsolidado()"
            [disabled]="seleccionados().size === 0 || exportandoConsolidado()"
            class="bg-primary-600 hover:bg-primary-700 disabled:opacity-40 text-white font-semibold px-4 py-2 rounded-lg text-sm"
          >
            {{ exportandoConsolidado() ? 'Generando...' : '⬇ Exportar seleccionados (' + seleccionados().size + ')' }}
          </button>
        </div>
      </div>

      <!-- Aviso de duplicados omitidos -->
      <div *ngIf="duplicadosOmitidos().length" class="bg-amber-50 border border-amber-200 text-amber-800 rounded-xl px-4 py-3 mb-6 text-sm">
        <div class="flex items-start justify-between gap-3">
          <div>
            <p class="font-semibold">Se omitieron {{ duplicadosOmitidos().length }} archivo(s) por estar duplicados:</p>
            <ul class="list-disc list-inside mt-1 space-y-0.5">
              <li *ngFor="let descripcion of duplicadosOmitidos()">{{ descripcion }}</li>
            </ul>
            <p class="text-xs text-amber-600 mt-1">Ya había un stock importado con la misma sucursal, encargado y fecha/hora.</p>
          </div>
          <button (click)="duplicadosOmitidos.set([])" class="text-amber-500 hover:text-amber-700 font-bold px-1">✕</button>
        </div>
      </div>

      <!-- Filtros -->
      <div class="bg-white dark:bg-stone-800 rounded-2xl shadow p-4 mb-6 grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div>
          <label class="block text-sm font-medium text-carbon dark:text-cream mb-1">Buscar</label>
          <input
            type="text"
            [ngModel]="filtroSucursal()"
            (ngModelChange)="filtroSucursal.set($event)"
            placeholder="Sucursal, encargado o tipo"
            class="w-full rounded-lg border border-stone-400 dark:border-stone-600 dark:bg-stone-700 dark:text-cream px-3 py-2 focus:outline-none focus:ring-2 focus:ring-primary-500"
          />
        </div>
        <div>
          <label class="block text-sm font-medium text-carbon dark:text-cream mb-1">Desde</label>
          <input
            type="date"
            [ngModel]="filtroDesde()"
            (ngModelChange)="filtroDesde.set($event)"
            class="w-full rounded-lg border border-stone-400 dark:border-stone-600 dark:bg-stone-700 dark:text-cream px-3 py-2 focus:outline-none focus:ring-2 focus:ring-primary-500"
          />
        </div>
        <div>
          <label class="block text-sm font-medium text-carbon dark:text-cream mb-1">Hasta</label>
          <input
            type="date"
            [ngModel]="filtroHasta()"
            (ngModelChange)="filtroHasta.set($event)"
            class="w-full rounded-lg border border-stone-400 dark:border-stone-600 dark:bg-stone-700 dark:text-cream px-3 py-2 focus:outline-none focus:ring-2 focus:ring-primary-500"
          />
        </div>
      </div>

      <!-- Lista de stocks -->
      <div class="space-y-3">
        <label class="flex items-center gap-2 text-sm text-stone-500 dark:text-stone-400 px-1" *ngIf="stocksFiltrados().length > 0">
          <input
            type="checkbox"
            class="chk-custom"
            [checked]="todosSeleccionados()"
            (change)="alternarSeleccionarTodos()"
          />
          Seleccionar todos los que se ven ({{ stocksFiltrados().length }})
        </label>

        <div
          *ngFor="let stock of stocksFiltrados(); trackBy: trackByStockId"
          (appLongPress)="menuAbiertoId.set(stock.id)"
          class="relative bg-white dark:bg-stone-800 rounded-2xl shadow overflow-hidden"
        >
          <div class="w-full flex items-center gap-2 px-3 py-2">
            <input
              type="checkbox"
              class="chk-custom"
              [checked]="seleccionados().has(stock.id)"
              (change)="alternarSeleccion(stock.id)"
              (click)="$event.stopPropagation()"
            />
            <button
              (click)="alternarExpandido(stock.id)"
              class="flex-1 flex items-center justify-between px-2 py-2 text-left hover:bg-stone-100 dark:hover:bg-stone-700 rounded-lg"
            >
              <div>
                <p class="font-semibold text-carbon dark:text-cream flex items-center gap-1.5">
                  <span *ngIf="stock.origen === 'vivo'" class="text-[10px] font-bold px-1.5 py-0.5 rounded bg-primary-600 text-white shrink-0">⚡ En vivo</span>
                  {{ stock.sucursal }} · {{ stock.encargado }} · {{ stock.tipo || 'General' }}
                </p>
                <p class="text-xs text-stone-500 dark:text-stone-400">{{ stock.fecha_hora | date: 'dd/MM/yy HH:mm' }} — {{ stock.items.length }} insumos</p>
              </div>
              <span class="text-stone-500 dark:text-stone-400 text-sm">{{ expandidoId() === stock.id ? '▲' : '▼' }}</span>
            </button>
            <button
              type="button"
              (click)="$event.stopPropagation(); menuAbiertoId.set(stock.id)"
              aria-label="Más acciones"
              class="p-2 text-stone-500 dark:text-stone-400 hover:text-carbon dark:hover:text-cream shrink-0"
            >
              <svg viewBox="0 0 24 24" fill="currentColor" class="w-5 h-5">
                <circle cx="12" cy="5" r="1.6" />
                <circle cx="12" cy="12" r="1.6" />
                <circle cx="12" cy="19" r="1.6" />
              </svg>
            </button>
          </div>

          <table *ngIf="expandidoId() === stock.id" class="min-w-full text-sm border-t border-stone-300 dark:border-stone-700">
            <thead class="bg-stone-100 dark:bg-stone-700 text-stone-500 dark:text-stone-400 uppercase text-xs">
              <tr>
                <th class="px-4 py-2 text-left">Insumo</th>
                <th class="px-4 py-2 text-right">Total</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-gray-100 dark:divide-stone-700 dark:text-cream">
              <tr *ngFor="let item of stock.items; trackBy: trackByProductoId">
                <td class="px-4 py-2">{{ nombreVisible(item) }}</td>
                <td class="px-4 py-2 text-right font-semibold">{{ calcularTotal(item) | cantidad }}</td>
              </tr>
            </tbody>
          </table>

          <app-menu-acciones-stock
            *ngIf="menuAbiertoId() === stock.id"
            (compartir)="exportarStock(stock)"
            (eliminar)="eliminarStockConDobleConfirmacion(stock)"
          ></app-menu-acciones-stock>
        </div>

        <div *ngIf="stocksFiltrados().length === 0" class="bg-white dark:bg-stone-800 rounded-2xl shadow px-4 py-8 text-center text-stone-500 dark:text-stone-400">
          Todavía no hay stocks en el historial.
        </div>
      </div>
    </div>

    <!-- Fondo invisible para cerrar el menú de compartir/eliminar al tocar afuera -->
    <div *ngIf="menuAbiertoId()" class="fixed inset-0 z-[5]" (click)="menuAbiertoId.set(null)"></div>
  `,
})
export class DashboardComponent implements OnInit {
  private excelExportService = inject(ExcelExportService);
  private localStock = inject(LocalStockService);
  private dialogo = inject(DialogoService);
  private sincronizacion = inject(SincronizacionService);
  readonly nombreVisible = nombreVisible;

  stocks = signal<Stock[]>([]);
  expandidoId = signal<string | null>(null);
  importando = signal(false);
  exportandoConsolidado = signal(false);
  duplicadosOmitidos = signal<string[]>([]);

  filtroSucursal = signal('');
  filtroDesde = signal('');
  filtroHasta = signal('');
  seleccionados = signal<Set<string>>(new Set());
  menuAbiertoId = signal<string | null>(null);

  ngOnInit(): void {
    // Se recarga cada vez que se entra a la pantalla, para reflejar ediciones
    // hechas desde "Stock" mientras el stock seguía dentro del plazo permitido.
    const stocks = this.localStock.listarStocks();
    this.stocks.set(stocks);
  }

  stocksFiltrados = computed(() => {
    const sucursal = this.filtroSucursal();
    const desde = this.filtroDesde();
    const hasta = this.filtroHasta();
    return this.stocks().filter((stock) => {
      if (sucursal && !coincideBusqueda(sucursal, stock.sucursal, stock.encargado, stock.tipo)) {
        return false;
      }
      const fecha = new Date(stock.fecha_hora);
      // "desde" y "hasta" vienen como "2026-09-03" (input date). Sin la hora,
      // el navegador los interpreta en UTC y no en la hora local, así que
      // "desde el 3" dejaba pasar stocks del 2 a la noche (UTC-3).
      if (desde && fecha < new Date(desde + 'T00:00:00')) return false;
      if (hasta && fecha > new Date(hasta + 'T23:59:59')) return false;
      return true;
    });
  });

  trackByStockId(_indice: number, stock: Stock): string {
    return stock.id;
  }

  trackByProductoId(_indice: number, item: ItemStock): string {
    return item.producto_id;
  }

  calcularTotal(item: ItemStock): number | null {
    return calcularTotalItem(item);
  }

  async onArchivosSeleccionados(evento: Event): Promise<void> {
    const input = evento.target as HTMLInputElement;
    if (!input.files?.length) return;

    this.importando.set(true);
    this.duplicadosOmitidos.set([]);
    try {
      const importados = await Promise.all(
        Array.from(input.files).map((archivo) => this.excelExportService.importarStock(archivo, this.localStock.catalogo))
      );

      // Un stock se considera "el mismo" si coincide sucursal + encargado + fecha_hora
      // (el id no sirve para esto: se regenera al azar en cada importación).
      const clavesExistentes = new Set(this.stocks().map((stock) => this.claveStock(stock)));
      const nuevos: Stock[] = [];
      const omitidos: string[] = [];

      for (const stock of importados) {
        const clave = this.claveStock(stock);
        if (clavesExistentes.has(clave)) {
          omitidos.push(this.describirStock(stock));
          continue;
        }
        clavesExistentes.add(clave);
        nuevos.push(stock);
      }

      this.stocks.update((actual) => [...actual, ...nuevos]);
      this.seleccionados.update((actual) => new Set([...actual, ...nuevos.map((s) => s.id)]));
      this.duplicadosOmitidos.set(omitidos);
    } finally {
      this.importando.set(false);
      input.value = ''; // permite volver a importar el mismo archivo si hace falta
    }
  }

  /** Huella única de un stock, usada para detectar duplicados al importar. */
  private claveStock(stock: Stock): string {
    return [stock.sucursal.trim().toLowerCase(), stock.encargado.trim().toLowerCase(), stock.fecha_hora].join('|');
  }

  private describirStock(stock: Stock): string {
    const fechaTexto = formatearFechaHora(stock.fecha_hora);
    return `${stock.sucursal} · ${stock.encargado} (${fechaTexto})`;
  }

  alternarExpandido(id: string): void {
    this.expandidoId.set(this.expandidoId() === id ? null : id);
  }

  alternarSeleccion(id: string): void {
    const seleccion = new Set(this.seleccionados());
    if (seleccion.has(id)) {
      seleccion.delete(id);
    } else {
      seleccion.add(id);
    }
    this.seleccionados.set(seleccion);
  }

  todosSeleccionados(): boolean {
    const filtrados = this.stocksFiltrados();
    return filtrados.length > 0 && filtrados.every((s) => this.seleccionados().has(s.id));
  }

  alternarSeleccionarTodos(): void {
    const seleccion = new Set(this.seleccionados());
    const filtrados = this.stocksFiltrados();
    if (this.todosSeleccionados()) {
      filtrados.forEach((s) => seleccion.delete(s.id));
    } else {
      filtrados.forEach((s) => seleccion.add(s.id));
    }
    this.seleccionados.set(seleccion);
  }

  async exportarConsolidado(): Promise<void> {
    if (this.exportandoConsolidado()) return;
    const stocksAExportar = this.stocksFiltrados().filter((s) => this.seleccionados().has(s.id));
    if (stocksAExportar.length === 0) return;

    this.exportandoConsolidado.set(true);
    try {
      await this.excelExportService.exportarConsolidado(stocksAExportar);
    } finally {
      this.exportandoConsolidado.set(false);
    }
  }

  async exportarStock(stock: Stock): Promise<void> {
    this.menuAbiertoId.set(null);
    await this.excelExportService.exportarStock(stock);
  }

  /** Pide confirmar dos veces antes de borrar: es una acción irreversible (y acá puede ser un stock de otra sucursal). */
  async eliminarStockConDobleConfirmacion(stock: Stock): Promise<void> {
    this.menuAbiertoId.set(null);
    const descripcion = `${stock.sucursal} · ${stock.encargado} · ${stock.tipo || 'General'} (${formatearFechaHora(stock.fecha_hora)})`;

    const primera = await this.dialogo.confirmar(`¿Eliminar el stock "${descripcion}"? Esta acción no se puede deshacer.`, 'Eliminar');
    if (!primera) return;

    const enLaBase = this.sincronizacion.estaSubido(stock.id) || this.sincronizacion.estaPendiente(stock.id);
    const segunda = await this.dialogo.confirmar(
      `Confirmá de nuevo: se va a borrar definitivamente de este teléfono${enLaBase ? ' y de la base central' : ''}.`,
      'Eliminar'
    );
    if (!segunda) return;

    this.localStock.eliminarStock(stock.id);
    this.stocks.set(this.localStock.listarStocks());
  }
}
