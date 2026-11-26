import { ChangeDetectionStrategy, Component, computed, inject, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { LIMITE_STOCKS, PanelDatosService } from './panel-datos.service';
import { CuentaService } from '../../core/services/cuenta.service';
import { ExcelExportService } from '../../core/services/excel-export.service';
import { DetalleError, interpretarError } from '../../core/nube/errores';
import { ResumenStock } from '../../core/nube/stocks-nube';
import { calcularTotalItem, ItemStock, nombreVisible, Stock } from '../../core/models/producto.model';
import { formatearFechaHora } from '../../shared/fechas';
import { CantidadPipe } from '../../shared/pipes/cantidad.pipe';
import { DetalleErrorComponent } from '../../shared/components/detalle-error/detalle-error.component';

/** AAAA-MM-DD en la hora de la PC (lo que usan los <input type="date">). */
function dia(fecha: Date): string {
  const dos = (n: number) => String(n).padStart(2, '0');
  return `${fecha.getFullYear()}-${dos(fecha.getMonth() + 1)}-${dos(fecha.getDate())}`;
}

/**
 * Stocks que subieron los teléfonos: filtrar, ver el detalle y descargarlos.
 * El Excel de cada stock es el mismo que exporta el teléfono, así que sirve
 * tal cual para el agente de sumas de stock; el consolidado junta varios en
 * una sola tabla para trabajarlos aparte.
 */
@Component({
  selector: 'app-panel-stocks',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CommonModule, FormsModule, CantidadPipe, DetalleErrorComponent],
  template: `
    <div class="p-8 max-w-6xl">
      <div class="mb-6">
        <h1 class="text-2xl font-bold text-carbon dark:text-cream">Stocks</h1>
        <p class="text-sm text-stone-500 dark:text-stone-400">
          Los stocks que subieron los teléfonos. El Excel de cada uno es el mismo que manda el encargado: sirve tal cual para el agente de sumas de stock.
        </p>
      </div>

      <!-- Filtros -->
      <div class="flex flex-wrap items-end gap-3 mb-4">
        <div>
          <label class="etiqueta" for="desde">Desde</label>
          <input id="desde" type="date" class="campo" [ngModel]="desde()" (ngModelChange)="desde.set($event)" [max]="hasta()" />
        </div>
        <div>
          <label class="etiqueta" for="hasta">Hasta</label>
          <input id="hasta" type="date" class="campo" [ngModel]="hasta()" (ngModelChange)="hasta.set($event)" [min]="desde()" />
        </div>
        <button type="button" (click)="cargar()" [disabled]="cargando() || !desde() || !hasta()" class="px-4 py-2.5 rounded-lg bg-carbon text-cream text-sm font-semibold disabled:opacity-60">
          {{ cargando() ? 'Buscando...' : 'Buscar' }}
        </button>
        <div class="w-px self-stretch bg-stone-200 dark:bg-stone-700 mx-1"></div>
        <div>
          <label class="etiqueta" for="sucursal">Sucursal</label>
          <select id="sucursal" class="campo" [ngModel]="sucursal()" (ngModelChange)="sucursal.set($event)">
            <option value="">Todas</option>
            <option *ngFor="let s of sucursales()" [value]="s">{{ s }}</option>
          </select>
        </div>
        <div>
          <label class="etiqueta" for="tipo">Tipo</label>
          <select id="tipo" class="campo" [ngModel]="tipo()" (ngModelChange)="tipo.set($event)">
            <option value="">Todos</option>
            <option *ngFor="let t of tipos()" [value]="t">{{ t }}</option>
          </select>
        </div>
        <div>
          <label class="etiqueta" for="origen">Origen</label>
          <select id="origen" class="campo" [ngModel]="origen()" (ngModelChange)="origen.set($event)">
            <option value="">Todos</option>
            <option value="conteo">Conteo</option>
            <option value="vivo">Stock en vivo</option>
          </select>
        </div>
        <label class="flex items-center gap-2 text-sm text-carbon dark:text-cream pb-2.5">
          <input type="checkbox" [ngModel]="verBorrados()" (ngModelChange)="verBorrados.set($event)" /> Ver borrados
        </label>
      </div>

      <app-detalle-error *ngIf="error() as e" [error]="e" class="block mb-4"></app-detalle-error>
      <p *ngIf="datos.stocks().length >= limite" class="mb-4 text-sm text-amber-800 dark:text-amber-300">
        Se muestran los {{ limite }} más nuevos: achicá las fechas para ver los demás.
      </p>

      <!-- Acciones sobre la selección -->
      <div class="flex items-center gap-3 mb-3 min-h-[2.5rem]">
        <ng-container *ngIf="seleccion().size as n; else ayudaSeleccion">
          <span class="text-sm font-semibold text-carbon dark:text-cream">{{ n === 1 ? '1 seleccionado' : n + ' seleccionados' }}</span>
          <button type="button" (click)="descargarSeleccionados()" [disabled]="!!descargando()" class="boton">Un Excel por stock</button>
          <button type="button" (click)="descargarConsolidado()" [disabled]="!!descargando()" class="boton">Todo en un Excel</button>
          <button type="button" (click)="quitarSeleccion()" class="text-xs text-stone-500 underline">Quitar selección</button>
          <span *ngIf="descargando() as d" class="text-sm text-stone-500">{{ d }}</span>
        </ng-container>
        <ng-template #ayudaSeleccion>
          <span class="text-sm text-stone-500 dark:text-stone-400">
            {{ visibles().length === 1 ? '1 stock' : visibles().length + ' stocks' }} · marcá varios para descargarlos juntos
          </span>
        </ng-template>
      </div>

      <div class="bg-white dark:bg-stone-800 rounded-2xl shadow overflow-hidden">
        <table class="w-full text-sm">
          <thead class="bg-stone-50 dark:bg-stone-900/50 text-left text-xs uppercase tracking-wide text-stone-500 dark:text-stone-400">
            <tr>
              <th class="pl-5 py-3 w-8">
                <input type="checkbox" aria-label="Seleccionar todos" [checked]="todosMarcados()" (change)="marcarTodos()" [disabled]="!visibles().length" />
              </th>
              <th class="px-4 py-3 font-semibold">Fecha</th>
              <th class="px-4 py-3 font-semibold">Sucursal</th>
              <th class="px-4 py-3 font-semibold">Encargado</th>
              <th class="px-4 py-3 font-semibold">Tipo</th>
              <th class="px-4 py-3 font-semibold text-right">Insumos</th>
              <th class="px-4 py-3"></th>
            </tr>
          </thead>
          <tbody class="divide-y divide-stone-100 dark:divide-stone-700">
            <tr *ngIf="cargando() && !datos.stocks().length"><td colspan="7" class="px-5 py-8 text-center text-stone-500">Cargando...</td></tr>
            <tr *ngIf="!cargando() && !visibles().length">
              <td colspan="7" class="px-5 py-8 text-center text-stone-500">No hay stocks con esos filtros.</td>
            </tr>
            <ng-container *ngFor="let s of visibles(); trackBy: porId">
              <tr [class.opacity-50]="s.borrado" [ngClass]="abierto() === s.id ? 'bg-stone-50 dark:bg-stone-900/40' : ''">
                <td class="pl-5 py-3">
                  <input type="checkbox" [attr.aria-label]="'Seleccionar ' + s.tipo + ' de ' + s.sucursal" [checked]="seleccion().has(s.id)" (change)="alternar(s.id)" />
                </td>
                <td class="px-4 py-3 whitespace-nowrap text-carbon dark:text-cream">{{ fecha(s.fecha_hora) }}</td>
                <td class="px-4 py-3 text-carbon dark:text-cream">{{ s.sucursal }}</td>
                <td class="px-4 py-3 text-carbon dark:text-cream">{{ s.encargado }}</td>
                <td class="px-4 py-3">
                  <span class="text-carbon dark:text-cream">{{ s.tipo }}</span>
                  <span *ngIf="s.origen === 'vivo'" class="ml-1.5 text-[11px] font-semibold px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300">⚡ En vivo</span>
                  <span *ngIf="s.borrado" class="ml-1.5 text-[11px] font-semibold px-1.5 py-0.5 rounded bg-stone-200 text-stone-600 dark:bg-stone-700 dark:text-stone-300">Borrado</span>
                </td>
                <td class="px-4 py-3 text-right tabular-nums text-carbon dark:text-cream">{{ s.insumos }}</td>
                <td class="px-4 py-3 text-right whitespace-nowrap">
                  <button type="button" (click)="verDetalle(s)" class="accion" [attr.aria-expanded]="abierto() === s.id">{{ abierto() === s.id ? 'Cerrar' : 'Ver' }}</button>
                  <button type="button" (click)="descargar(s)" [disabled]="!!descargando()" class="accion">Excel</button>
                </td>
              </tr>
              <!-- Detalle -->
              <tr *ngIf="abierto() === s.id">
                <td colspan="7" class="px-5 pb-5 pt-1 bg-stone-50 dark:bg-stone-900/40">
                  <p *ngIf="!detalle()" class="py-4 text-sm text-stone-500">Cargando insumos...</p>
                  <table *ngIf="detalle() as d" class="w-full text-xs bg-white dark:bg-stone-800 rounded-xl overflow-hidden">
                    <thead class="text-left text-stone-500 dark:text-stone-400">
                      <tr>
                        <th class="px-3 py-2 font-semibold">Insumo</th>
                        <th class="px-3 py-2 font-semibold">Unidad</th>
                        <th class="px-3 py-2 font-semibold text-right">Cantidad</th>
                        <th class="px-3 py-2 font-semibold text-right">Sueltos</th>
                        <th class="px-3 py-2 font-semibold text-right">Total</th>
                      </tr>
                    </thead>
                    <tbody class="divide-y divide-stone-100 dark:divide-stone-700">
                      <tr *ngFor="let i of d.items" [class.text-stone-400]="sinCargar(i)">
                        <td class="px-3 py-1.5">
                          <span class="font-medium text-carbon dark:text-cream" [class.!text-stone-400]="sinCargar(i)">{{ visible(i) }}</span>
                          <span *ngIf="i.nombre_display && i.nombre_display !== i.nombre" class="ml-1 text-stone-400">{{ i.nombre }}</span>
                        </td>
                        <td class="px-3 py-1.5">{{ i.unidad }}{{ etiquetaSuelto(i) }}</td>
                        <td class="px-3 py-1.5 text-right tabular-nums">{{ i.cantidad ?? '—' }}</td>
                        <td class="px-3 py-1.5 text-right tabular-nums">{{ i.suelto ?? '—' }}</td>
                        <td class="px-3 py-1.5 text-right tabular-nums font-semibold">{{ sinCargar(i) ? 'Sin cargar' : (total(i) | cantidad) }}</td>
                      </tr>
                    </tbody>
                  </table>
                </td>
              </tr>
            </ng-container>
          </tbody>
        </table>
      </div>
      <p class="text-xs text-stone-500 dark:text-stone-400 mt-3">
        "Un Excel por stock" baja cada uno por separado (el navegador puede preguntar si dejás descargar varios archivos). "Todo en un Excel" arma una sola tabla con una fila por insumo y por stock, para filtrar o hacer cuentas.
      </p>
    </div>
  `,
  styles: [
    `
      .accion { margin-left: 0.25rem; padding: 0.35rem 0.6rem; border-radius: 0.4rem; font-size: 0.8rem; font-weight: 600; color: #57534e; }
      .accion:hover { background: #f1ece3; }
      .accion:disabled { opacity: 0.5; }
      :host-context(.dark) .accion { color: #d6d3d1; }
      :host-context(.dark) .accion:hover { background: #44403c; }
      .boton { padding: 0.45rem 0.8rem; border-radius: 0.5rem; font-size: 0.8rem; font-weight: 600; background: #b3261e; color: white; }
      .boton:disabled { opacity: 0.6; }
      .etiqueta { display: block; font-size: 0.75rem; font-weight: 600; margin-bottom: 0.25rem; color: #1c1b1a; }
      :host-context(.dark) .etiqueta { color: #faf7f2; }
      .campo { border-radius: 0.5rem; border: 1px solid #c9c2b8; padding: 0.5rem 0.65rem; font-size: 0.875rem; background: white; color: #1c1b1a; }
      :host-context(.dark) .campo { background: #44403c; border-color: #57534e; color: #faf7f2; color-scheme: dark; }
      .campo:focus { outline: 2px solid #c33e33; outline-offset: 0; }
    `,
  ],
})
export class PanelStocksComponent implements OnInit {
  datos = inject(PanelDatosService);
  private cuenta = inject(CuentaService);
  private excel = inject(ExcelExportService);

  readonly limite = LIMITE_STOCKS;
  readonly desde = signal(dia(new Date(Date.now() - 13 * 864e5)));
  readonly hasta = signal(dia(new Date()));
  readonly sucursal = signal('');
  readonly tipo = signal('');
  readonly origen = signal<'' | 'conteo' | 'vivo'>('');
  readonly verBorrados = signal(false);

  cargando = signal(false);
  error = signal<DetalleError | null>(null);
  seleccion = signal(new Set<string>());
  abierto = signal<string | null>(null);
  detalle = signal<Stock | null>(null);
  descargando = signal<string | null>(null);

  porId = (_: number, s: ResumenStock) => s.id;
  fecha = formatearFechaHora;
  visible = nombreVisible;
  total = calcularTotalItem;

  /** Las sucursales de la empresa y, por las dudas, las que aparezcan en los stocks. */
  sucursales = computed(() => [...new Set([...this.cuenta.sucursales().map((s) => s.nombre), ...this.datos.stocks().map((s) => s.sucursal)])].sort());
  tipos = computed(() => [...new Set(this.datos.stocks().map((s) => s.tipo))].sort());

  visibles = computed(() =>
    this.datos
      .stocks()
      .filter(
        (s) =>
          (this.verBorrados() || !s.borrado) &&
          (!this.sucursal() || s.sucursal === this.sucursal()) &&
          (!this.tipo() || s.tipo === this.tipo()) &&
          (!this.origen() || s.origen === this.origen())
      )
  );

  todosMarcados = computed(() => this.visibles().length > 0 && this.visibles().every((s) => this.seleccion().has(s.id)));

  async ngOnInit(): Promise<void> {
    await this.cargar();
  }

  async cargar(): Promise<void> {
    this.cargando.set(true);
    this.error.set(null);
    this.abierto.set(null);
    try {
      await this.datos.cargarStocks(this.desde(), this.hasta());
      // La selección solo puede tener stocks que siguen en la lista.
      const ids = new Set(this.datos.stocks().map((s) => s.id));
      this.seleccion.update((actual) => new Set([...actual].filter((id) => ids.has(id))));
    } catch (e) {
      this.error.set(interpretarError(e, 'Leer los stocks'));
    } finally {
      this.cargando.set(false);
    }
  }

  alternar(id: string): void {
    this.seleccion.update((actual) => {
      const nueva = new Set(actual);
      if (nueva.has(id)) nueva.delete(id);
      else nueva.add(id);
      return nueva;
    });
  }

  quitarSeleccion(): void {
    this.seleccion.set(new Set());
  }

  marcarTodos(): void {
    this.seleccion.set(this.todosMarcados() ? new Set() : new Set(this.visibles().map((s) => s.id)));
  }

  async verDetalle(s: ResumenStock): Promise<void> {
    if (this.abierto() === s.id) {
      this.abierto.set(null);
      return;
    }
    this.abierto.set(s.id);
    this.detalle.set(null);
    try {
      const [stock] = await this.datos.stocksCompletos([s]);
      if (this.abierto() === s.id) this.detalle.set(stock);
    } catch (e) {
      this.abierto.set(null);
      this.error.set(interpretarError(e, 'Leer los insumos del stock'));
    }
  }

  async descargar(s: ResumenStock): Promise<void> {
    await this.conDescarga('Preparando el Excel...', async () => {
      const [stock] = await this.datos.stocksCompletos([s]);
      await this.excel.exportarStock(stock);
    });
  }

  async descargarSeleccionados(): Promise<void> {
    const elegidos = this.elegidos();
    await this.conDescarga(`Preparando ${elegidos.length} Excel...`, async () => {
      const stocks = await this.datos.stocksCompletos(elegidos);
      for (const [i, stock] of stocks.entries()) {
        this.descargando.set(`Descargando ${i + 1} de ${stocks.length}...`);
        await this.excel.exportarStock(stock);
        // Una pausa entre archivos: algunos navegadores descartan descargas seguidas.
        await new Promise((r) => setTimeout(r, 400));
      }
    });
  }

  async descargarConsolidado(): Promise<void> {
    const elegidos = this.elegidos();
    await this.conDescarga('Armando el Excel...', async () => {
      const stocks = await this.datos.stocksCompletos(elegidos);
      await this.excel.exportarConsolidado(stocks, `stocks_${this.desde()}_al_${this.hasta()}.xlsx`);
    });
  }

  /** Los seleccionados, del más viejo al más nuevo (así quedan ordenados en el consolidado). */
  private elegidos(): ResumenStock[] {
    return this.datos
      .stocks()
      .filter((s) => this.seleccion().has(s.id))
      .reverse();
  }

  private async conDescarga(mensaje: string, accion: () => Promise<void>): Promise<void> {
    this.descargando.set(mensaje);
    this.error.set(null);
    try {
      await accion();
    } catch (e) {
      this.error.set(interpretarError(e, 'Descargar los stocks'));
    } finally {
      this.descargando.set(null);
    }
  }

  sinCargar(i: ItemStock): boolean {
    return i.cantidad === null && i.suelto === null;
  }

  etiquetaSuelto(i: ItemStock): string {
    return i.tipoSuelto === 'gramos' ? ' · sueltos en g' : i.tipoSuelto === 'kg' ? ' · sueltos en kg' : i.tipoSuelto === 'fraccion' ? ' · fracción' : '';
  }
}
