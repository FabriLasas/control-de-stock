import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { LocalStockService } from '../../core/services/local-stock.service';
import { DialogoService } from '../../core/services/dialogo.service';
import { nombreVisible, StockPersonalizado } from '../../core/models/producto.model';
import { coincideBusqueda } from '../../shared/busqueda';

/** Stocks personalizados: armar un tipo de stock a medida (ej. "Stock LDT jueves") con insumos elegidos a mano. */
@Component({
  selector: 'app-personalizados',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CommonModule, FormsModule],
  template: `
    <div class="max-w-xl mx-auto px-4 py-6">
      <h1 class="text-2xl font-bold text-carbon dark:text-cream mb-1">Stocks personalizados</h1>
      <p class="text-sm text-stone-500 dark:text-stone-400 mb-6">
        Armá un stock con insumos específicos (ej. "Stock LDT jueves"). Después le podés asignar un día o una alarma
        desde Ajustes → Alertas, igual que a Bebidas o Frescos.
      </p>

      <div class="bg-white dark:bg-stone-800 rounded-2xl shadow p-4">
        <div *ngFor="let stock of stocksPersonalizados()" class="flex items-center justify-between gap-2 bg-stone-100 dark:bg-stone-700 rounded-lg px-3 py-2 mb-2">
          <div class="min-w-0">
            <p class="text-sm font-medium text-carbon dark:text-cream truncate">{{ stock.nombre }}</p>
            <p class="text-xs text-stone-500 dark:text-stone-400">{{ stock.productoIds.length }} insumo(s)</p>
          </div>
          <div class="flex items-center gap-3 shrink-0">
            <button type="button" (click)="editarPersonalizado(stock)" class="text-primary-600 dark:text-primary-400 text-xs underline">Editar</button>
            <button type="button" (click)="eliminarPersonalizado(stock)" class="text-stone-500 dark:text-stone-400 text-xs underline">Eliminar</button>
          </div>
        </div>

        <p *ngIf="stocksPersonalizados().length === 0 && editandoPersonalizadoId() === null" class="text-xs text-stone-500 dark:text-stone-400 mb-2">
          Todavía no armaste ninguno.
        </p>

        <button
          type="button"
          *ngIf="editandoPersonalizadoId() === null"
          (click)="abrirNuevoPersonalizado()"
          class="w-full bg-stone-200 dark:bg-stone-700 hover:bg-stone-300 dark:hover:bg-stone-600 text-carbon dark:text-cream font-semibold py-2.5 rounded-lg transition-colors text-sm"
        >
          + Nuevo stock personalizado
        </button>

        <div *ngIf="editandoPersonalizadoId() !== null" class="mt-2 border border-stone-300 dark:border-stone-600 rounded-lg p-3">
          <input
            type="text"
            [(ngModel)]="nombrePersonalizado"
            placeholder="Nombre (ej. Stock LDT jueves)"
            class="w-full rounded-lg border border-stone-400 dark:border-stone-600 dark:bg-stone-700 dark:text-cream px-3 py-2 text-sm mb-2 focus:outline-none focus:ring-2 focus:ring-primary-500"
          />
          <input
            type="text"
            [ngModel]="busquedaPersonalizado()"
            (ngModelChange)="busquedaPersonalizado.set($event)"
            placeholder="Buscar insumo..."
            class="w-full rounded-lg border border-stone-400 dark:border-stone-600 dark:bg-stone-700 dark:text-cream px-3 py-2 text-sm mb-2 focus:outline-none focus:ring-2 focus:ring-primary-500"
          />
          <div class="max-h-52 overflow-y-auto border border-stone-300 dark:border-stone-600 rounded-lg divide-y divide-stone-200 dark:divide-stone-700 mb-2">
            <label *ngFor="let item of insumosFiltradosPersonalizado()" class="flex items-center gap-2 px-3 py-2 text-sm dark:text-cream">
              <input
                type="checkbox"
                class="chk-custom"
                [checked]="seleccionPersonalizado().has(item.id)"
                (change)="alternarInsumoPersonalizado(item.id)"
              />
              <span class="truncate">{{ nombreVisible(item) }}</span>
            </label>
            <p *ngIf="insumosFiltradosPersonalizado().length === 0" class="text-xs text-stone-500 dark:text-stone-400 px-3 py-2">
              Ningún insumo coincide.
            </p>
          </div>
          <p class="text-xs text-stone-500 dark:text-stone-400 mb-3">{{ seleccionPersonalizado().size }} insumo(s) seleccionado(s)</p>
          <div class="flex gap-2">
            <button type="button" (click)="cancelarPersonalizado()" class="flex-1 py-2 rounded-lg bg-stone-200 dark:bg-stone-700 text-carbon dark:text-cream text-sm font-medium">
              Cancelar
            </button>
            <button
              type="button"
              (click)="guardarPersonalizado()"
              [disabled]="!nombrePersonalizado.trim() || seleccionPersonalizado().size === 0"
              class="flex-1 py-2 rounded-lg bg-primary-600 text-white text-sm font-semibold disabled:opacity-50"
            >
              Guardar
            </button>
          </div>
        </div>

        <p *ngIf="mensajePersonalizado()" class="text-xs text-sage-600 dark:text-sage-500 mt-2 text-center">{{ mensajePersonalizado() }}</p>
      </div>
    </div>
  `,
})
export class PersonalizadosComponent {
  private localStock = inject(LocalStockService);
  private dialogo = inject(DialogoService);

  readonly nombreVisible = nombreVisible;
  stocksPersonalizados = signal(this.localStock.obtenerStocksPersonalizados());
  editandoPersonalizadoId = signal<string | null>(null); // null = no hay formulario abierto, 'nuevo' = creando
  nombrePersonalizado = '';
  busquedaPersonalizado = signal('');
  seleccionPersonalizado = signal<Set<string>>(new Set());
  mensajePersonalizado = signal<string | null>(null);

  insumosFiltradosPersonalizado = computed(() => {
    const texto = this.busquedaPersonalizado();
    const catalogo = this.localStock.obtenerCatalogo().filter((p) => p.visible);
    if (!texto.trim()) return catalogo;
    return catalogo.filter((p) => coincideBusqueda(texto, p.nombre, p.nombre_display, p.categoria));
  });

  abrirNuevoPersonalizado(): void {
    this.editandoPersonalizadoId.set('nuevo');
    this.nombrePersonalizado = '';
    this.seleccionPersonalizado.set(new Set());
    this.busquedaPersonalizado.set('');
  }

  editarPersonalizado(stock: StockPersonalizado): void {
    this.editandoPersonalizadoId.set(stock.id);
    this.nombrePersonalizado = stock.nombre;
    this.seleccionPersonalizado.set(new Set(stock.productoIds));
    this.busquedaPersonalizado.set('');
  }

  cancelarPersonalizado(): void {
    this.editandoPersonalizadoId.set(null);
  }

  alternarInsumoPersonalizado(id: string): void {
    const seleccion = new Set(this.seleccionPersonalizado());
    if (seleccion.has(id)) {
      seleccion.delete(id);
    } else {
      seleccion.add(id);
    }
    this.seleccionPersonalizado.set(seleccion);
  }

  guardarPersonalizado(): void {
    const nombre = this.nombrePersonalizado.trim();
    if (!nombre || this.seleccionPersonalizado().size === 0) return;

    const idActual = this.editandoPersonalizadoId();
    const id = !idActual || idActual === 'nuevo' ? crypto.randomUUID() : idActual;

    this.localStock.guardarStockPersonalizado({
      id,
      nombre,
      productoIds: Array.from(this.seleccionPersonalizado()),
    });

    this.stocksPersonalizados.set(this.localStock.obtenerStocksPersonalizados());
    this.editandoPersonalizadoId.set(null);
    this.mensajePersonalizado.set(`"${nombre}" guardado.`);
  }

  async eliminarPersonalizado(stock: StockPersonalizado): Promise<void> {
    const confirmar = await this.dialogo.confirmar(
      `¿Eliminar el stock personalizado "${stock.nombre}"? Los stocks ya finalizados con este tipo no se ven afectados.`,
      'Eliminar'
    );
    if (!confirmar) return;

    this.localStock.eliminarStockPersonalizado(stock.id);
    this.stocksPersonalizados.set(this.localStock.obtenerStocksPersonalizados());
    this.mensajePersonalizado.set(`"${stock.nombre}" eliminado.`);
  }
}
