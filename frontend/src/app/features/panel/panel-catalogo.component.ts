import { ChangeDetectionStrategy, Component, computed, inject, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { CdkDrag, CdkDragDrop, CdkDragHandle, CdkDragPlaceholder, CdkDragPreview, CdkDropList } from '@angular/cdk/drag-drop';
import { InsumoPanel, PanelDatosService } from './panel-datos.service';
import { DialogoService } from '../../core/services/dialogo.service';
import { ExcelExportService } from '../../core/services/excel-export.service';
import { DetalleError, interpretarError } from '../../core/nube/errores';
import { ItemCatalogo, nombreVisible, TipoSuelto } from '../../core/models/producto.model';
import { coincideBusqueda, normalizarTexto } from '../../shared/busqueda';
import { DetalleErrorComponent } from '../../shared/components/detalle-error/detalle-error.component';

interface Borrador {
  id: string;
  nombre: string;
  nombre_display: string;
  unidad: string;
  equivalencia: number | null;
  categoria: string;
  visible: boolean;
  tipoSuelto: TipoSuelto | '';
  equivalenciaKg: number | null;
  info: string;
  codigo_barras: string;
}

const TIPOS: { valor: TipoSuelto | ''; texto: string }[] = [
  { valor: '', texto: 'Unidades sueltas' },
  { valor: 'gramos', texto: 'Gramos' },
  { valor: 'kg', texto: 'Kilos' },
  { valor: 'fraccion', texto: 'Fracción (0,50 = media)' },
];

@Component({
  selector: 'app-panel-catalogo',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CommonModule, FormsModule, DetalleErrorComponent, CdkDropList, CdkDrag, CdkDragHandle, CdkDragPreview, CdkDragPlaceholder],
  template: `
    <div class="p-8">
      <div class="flex flex-wrap items-end justify-between gap-4 mb-5">
        <div>
          <h1 class="text-2xl font-bold text-carbon dark:text-cream">Catálogo</h1>
          <p class="text-sm text-stone-500 dark:text-stone-400">
            {{ activos().length }} insumos · {{ ocultos() }} ocultos. Los cambios les llegan solos a los teléfonos (al abrir la app o en unos minutos).
          </p>
        </div>
        <div class="flex gap-2">
          <button type="button" (click)="exportar()" class="px-4 py-2.5 rounded-lg bg-white dark:bg-stone-800 shadow-sm text-sm font-semibold text-carbon dark:text-cream">⬇ Excel</button>
          <button type="button" (click)="abrir()" class="px-4 py-2.5 rounded-lg bg-primary-600 hover:bg-primary-700 text-white text-sm font-semibold">+ Agregar insumo</button>
        </div>
      </div>

      <div class="flex flex-wrap items-center gap-3 mb-4">
        <input type="search" [ngModel]="busqueda()" (ngModelChange)="busqueda.set($event)" placeholder="Buscar insumo..." class="campo max-w-xs" />
        <select [ngModel]="categoria()" (ngModelChange)="categoria.set($event)" class="campo max-w-[14rem]" aria-label="Categoría">
          <option value="">Todas las categorías</option>
          <option *ngFor="let c of categorias()" [value]="c">{{ c }}</option>
        </select>
        <label class="flex items-center gap-2 text-sm text-carbon dark:text-cream">
          <input type="checkbox" [ngModel]="verQuitados()" (ngModelChange)="verQuitados.set($event)" /> Ver quitados ({{ quitados().length }})
        </label>
      </div>

      <app-detalle-error *ngIf="error() as e" [error]="e" class="block mb-4"></app-detalle-error>

      <div class="bg-white dark:bg-stone-800 rounded-2xl shadow overflow-x-auto">
        <table class="w-full text-sm">
          <thead class="bg-stone-50 dark:bg-stone-900/50 text-left text-xs uppercase tracking-wide text-stone-500 dark:text-stone-400">
            <tr>
              <th class="pl-4 pr-1 py-3 w-16">Orden</th>
              <th class="px-3 py-3">Insumo</th>
              <th class="px-3 py-3">Unidad</th>
              <th class="px-3 py-3 text-right">Equiv.</th>
              <th class="px-3 py-3">Unidad menor</th>
              <th class="px-3 py-3">Categoría</th>
              <th class="px-3 py-3 text-center">Visible</th>
              <th class="px-3 py-3"></th>
            </tr>
          </thead>
          <tbody *ngIf="(cargando() && !datos.insumos().length) || (!cargando() && !filas().length)">
            <tr *ngIf="cargando() && !datos.insumos().length"><td colspan="8" class="px-4 py-8 text-center text-stone-500">Cargando...</td></tr>
            <tr *ngIf="!cargando() && !filas().length"><td colspan="8" class="px-4 py-8 text-center text-stone-500">No hay insumos con ese filtro.</td></tr>
          </tbody>
          <!-- Arrastrar y soltar (Angular CDK): se agarra del ⠿ y las demás filas se corren solas. -->
          <tbody
            cdkDropList
            cdkDropListLockAxis="y"
            [cdkDropListDisabled]="!puedeOrdenar() || ocupado()"
            (cdkDropListDropped)="soltar($event)"
            class="divide-y divide-stone-100 dark:divide-stone-700"
          >
            <tr
              *ngFor="let i of filas(); trackBy: porId"
              cdkDrag
              [cdkDragData]="i"
              [cdkDragDisabled]="i.quitado"
              (cdkDragStarted)="arrastrando.set(i.id)"
              (cdkDragEnded)="arrastrando.set(null)"
              class="fila"
              [class.opacity-50]="i.quitado || !i.visible"
              [class.fila-movida]="recienMovido() === i.id"
            >
              <!-- Mientras se arrastra: una tarjeta que sigue al mouse... -->
              <ng-template cdkDragPreview>
                <!-- El CDK mueve la caja de afuera con transform; la inclinación va en la de adentro. -->
                <div class="tarjeta-raiz">
                  <div class="tarjeta-arrastre">
                    <span class="agarre-icono" aria-hidden="true">⠿</span>
                    <span class="font-semibold">{{ nombreVisible(i) }}</span>
                    <span class="text-xs text-stone-500">{{ i.unidad }}{{ i.categoria ? ' · ' + i.categoria : '' }}</span>
                  </div>
                </div>
              </ng-template>
              <!-- ...y en la tabla, el hueco donde va a caer. -->
              <ng-template cdkDragPlaceholder>
                <tr class="hueco">
                  <td colspan="8"><div class="hueco-caja">Soltá acá</div></td>
                </tr>
              </ng-template>

              <td class="pl-3 pr-1 py-2 whitespace-nowrap">
                <ng-container *ngIf="!i.quitado && puedeOrdenar()">
                  <button
                    type="button"
                    cdkDragHandle
                    class="agarre"
                    [attr.aria-label]="'Arrastrar ' + nombreVisible(i) + ' para cambiar el orden'"
                    title="Arrastrá para cambiar el orden"
                  >
                    ⠿
                  </button>
                  <button type="button" (click)="mover(i, -1)" [disabled]="ocupado()" class="flecha" aria-label="Subir">▲</button>
                  <button type="button" (click)="mover(i, 1)" [disabled]="ocupado()" class="flecha" aria-label="Bajar">▼</button>
                </ng-container>
              </td>
              <td class="px-3 py-2">
                <p class="font-medium text-carbon dark:text-cream">{{ nombreVisible(i) }} <span *ngIf="i.info" class="text-stone-400" [title]="i.info">ⓘ</span></p>
                <p *ngIf="i.nombre_display" class="text-xs text-stone-500">{{ i.nombre }}</p>
                <p *ngIf="i.quitado" class="text-xs font-semibold text-primary-600">Quitado</p>
              </td>
              <td class="px-3 py-2 text-carbon dark:text-cream">{{ i.unidad || '—' }}</td>
              <td class="px-3 py-2 text-right text-carbon dark:text-cream">{{ i.equivalencia }}</td>
              <td class="px-3 py-2 text-stone-600 dark:text-stone-300">{{ textoTipo(i) }}</td>
              <td class="px-3 py-2 text-stone-600 dark:text-stone-300">{{ i.categoria || '—' }}</td>
              <td class="px-3 py-2 text-center">
                <button
                  *ngIf="!i.quitado"
                  type="button"
                  role="switch"
                  [attr.aria-checked]="i.visible"
                  [attr.aria-label]="(i.visible ? 'Ocultar ' : 'Mostrar ') + nombreVisible(i)"
                  (click)="alternarVisible(i)"
                  [disabled]="ocupado()"
                  class="relative inline-flex h-6 w-11 rounded-full transition-colors"
                  [ngClass]="i.visible ? 'bg-sage-500' : 'bg-stone-300 dark:bg-stone-600'"
                >
                  <span class="absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all" [ngClass]="i.visible ? 'left-[1.375rem]' : 'left-0.5'"></span>
                </button>
              </td>
              <td class="px-3 py-2 text-right whitespace-nowrap">
                <ng-container *ngIf="!i.quitado; else restaurar">
                  <button type="button" (click)="abrir(i)" class="accion">Editar</button>
                  <button type="button" (click)="quitar(i)" class="accion text-primary-600">Quitar</button>
                </ng-container>
                <ng-template #restaurar>
                  <button type="button" (click)="restaurarInsumo(i)" class="accion">Restaurar</button>
                </ng-template>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <p *ngIf="!puedeOrdenar()" class="text-xs text-stone-500 mt-2">Para cambiar el orden, borrá la búsqueda y elegí "Todas las categorías".</p>
      <p *ngIf="puedeOrdenar()" class="text-xs text-stone-500 mt-2">
        Para cambiar el orden, agarrá un insumo del <strong>⠿</strong> y arrastralo (o usá las flechas). Es el orden en que se cuenta al cargar stock.
      </p>

      <!-- Estado del guardado del orden -->
      <div *ngIf="estadoOrden() as e" class="aviso-orden" [class.aviso-error]="e === 'error'" role="status">
        {{ e === 'guardando' ? 'Guardando el nuevo orden…' : e === 'listo' ? '✓ Orden guardado' : 'No se pudo guardar el orden: volvió a como estaba' }}
      </div>
      <p class="text-xs text-stone-500 dark:text-stone-400 mt-2">
        Oculto = sigue en el catálogo pero no aparece al cargar stock (ej. reemplazos). Quitado = ya no está en el catálogo; los stocks viejos lo conservan.
      </p>
    </div>

    <!-- Modal agregar / editar -->
    <div *ngIf="borrador() as b" class="fixed inset-0 z-40 bg-black/40 flex items-center justify-center p-4" (click)="cerrar()">
      <form (ngSubmit)="guardar()" (click)="$event.stopPropagation()" class="w-full max-w-2xl max-h-[92vh] overflow-y-auto bg-white dark:bg-stone-800 rounded-2xl shadow-xl p-6 space-y-4">
        <h2 class="text-lg font-bold text-carbon dark:text-cream">{{ editandoId() ? 'Editar insumo' : 'Agregar insumo' }}</h2>

        <div class="grid grid-cols-2 gap-3">
          <div class="col-span-2 sm:col-span-1">
            <label class="etiqueta" for="nombre">Nombre (técnico / del proveedor)</label>
            <input id="nombre" name="nombre" class="campo" [(ngModel)]="b.nombre" (ngModelChange)="tocar()" />
          </div>
          <div class="col-span-2 sm:col-span-1">
            <label class="etiqueta" for="display">Nombre que ve el encargado (opcional)</label>
            <input id="display" name="display" class="campo" [(ngModel)]="b.nombre_display" (ngModelChange)="tocar()" placeholder="Ej: Pan" />
          </div>
          <div>
            <label class="etiqueta" for="unidad">Unidad mayor</label>
            <input id="unidad" name="unidad" class="campo uppercase" [(ngModel)]="b.unidad" (ngModelChange)="tocar()" placeholder="CAJA, BOLSA, PACK, KG..." />
          </div>
          <div>
            <label class="etiqueta" for="equiv">Equivalencia (sueltos por unidad mayor)</label>
            <input id="equiv" name="equiv" type="number" min="0" step="any" class="campo" [(ngModel)]="b.equivalencia" (ngModelChange)="tocar()" />
          </div>
          <div>
            <label class="etiqueta" for="tipo">Unidad menor (sueltos)</label>
            <select id="tipo" name="tipo" class="campo" [(ngModel)]="b.tipoSuelto" (ngModelChange)="tocar()">
              <option *ngFor="let t of tipos" [ngValue]="t.valor">{{ t.texto }}</option>
            </select>
          </div>
          <div *ngIf="b.tipoSuelto === 'gramos' || b.tipoSuelto === 'kg'">
            <label class="etiqueta" for="eqkg">Kilos que pesa 1 {{ (b.unidad || 'unidad').toLowerCase() }}</label>
            <input id="eqkg" name="eqkg" type="number" min="0" step="any" class="campo" [(ngModel)]="b.equivalenciaKg" (ngModelChange)="tocar()" />
          </div>
          <div>
            <label class="etiqueta" for="cat">Categoría</label>
            <input id="cat" name="cat" class="campo" list="categorias" [(ngModel)]="b.categoria" (ngModelChange)="tocar()" />
            <datalist id="categorias"><option *ngFor="let c of categorias()" [value]="c"></option></datalist>
          </div>
          <div>
            <label class="etiqueta" for="cb">Código de barras (opcional)</label>
            <input id="cb" name="cb" class="campo font-mono" [(ngModel)]="b.codigo_barras" (ngModelChange)="tocar()" />
          </div>
          <div class="col-span-2">
            <label class="etiqueta" for="info">Información para el que carga (opcional)</label>
            <textarea id="info" name="info" rows="2" class="campo" [(ngModel)]="b.info" (ngModelChange)="tocar()" placeholder="Ej: contar solo las cajas cerradas"></textarea>
          </div>
          <label class="col-span-2 flex items-center gap-2 text-sm text-carbon dark:text-cream">
            <input type="checkbox" name="visible" [(ngModel)]="b.visible" /> Visible al cargar stock
          </label>
        </div>

        <ul *ngIf="erroresBorrador().length && intento()" class="text-xs text-primary-700 dark:text-primary-300 space-y-0.5" role="alert">
          <li *ngFor="let e of erroresBorrador()">• {{ e }}</li>
        </ul>
        <app-detalle-error *ngIf="errorModal() as e" [error]="e"></app-detalle-error>

        <div class="flex justify-end gap-2 pt-2">
          <button type="button" (click)="cerrar()" class="px-4 py-2.5 rounded-lg bg-stone-100 dark:bg-stone-700 text-sm font-medium text-carbon dark:text-cream">Cancelar</button>
          <button type="submit" [disabled]="ocupado()" class="px-4 py-2.5 rounded-lg bg-primary-600 hover:bg-primary-700 text-white text-sm font-semibold disabled:opacity-60">
            {{ ocupado() ? 'Guardando...' : editandoId() ? 'Guardar' : 'Agregar' }}
          </button>
        </div>
      </form>
    </div>
  `,
  styles: [
    `
      .accion { margin-left: 0.25rem; padding: 0.35rem 0.6rem; border-radius: 0.4rem; font-size: 0.8rem; font-weight: 600; }
      .accion:hover { background: #f1ece3; }
      :host-context(.dark) .accion:hover { background: #44403c; }
      /* ---------- Arrastrar y soltar ---------- */
      .fila { background: white; }
      :host-context(.dark) .fila { background: #292524; }
      .agarre {
        width: 1.6rem; height: 1.6rem; border-radius: 0.4rem; font-size: 1.05rem; line-height: 1;
        color: #9a9186; cursor: grab; touch-action: none; vertical-align: middle;
        transition: background-color 120ms, color 120ms, transform 120ms;
      }
      .agarre:hover { background: #f1ece3; color: #1c1b1a; }
      .agarre:active { cursor: grabbing; transform: scale(0.92); }
      :host-context(.dark) .agarre:hover { background: #44403c; color: #faf7f2; }

      /* Mientras se arrastra, las demás filas se corren suave para hacer lugar. */
      .cdk-drop-list-dragging .fila:not(.cdk-drag-placeholder) { transition: transform 220ms cubic-bezier(0.2, 0, 0, 1); }
      /* Al soltar, la tarjeta "vuela" a su lugar en la tabla. */
      .cdk-drag-animating { transition: transform 240ms cubic-bezier(0.2, 0, 0, 1); }

      /* El CDK muestra la tarjeta como "popover" del navegador, que trae overflow/borde/padding
         propios: sin esto aparecen barras de desplazamiento y se recorta la sombra. */
      .tarjeta-raiz {
        cursor: grabbing; overflow: visible !important; background: transparent !important;
        border: 0 !important; padding: 0.75rem !important; margin: -0.75rem 0 0 -0.75rem !important;
      }
      .tarjeta-arrastre {
        display: flex; align-items: center; gap: 0.65rem; min-width: 22rem; padding: 0.75rem 1rem;
        background: white; color: #1c1b1a; border: 1px solid #e8e1d4; border-radius: 0.8rem;
        box-shadow: 0 22px 44px -14px rgba(28, 27, 26, 0.45), 0 6px 14px -6px rgba(28, 27, 26, 0.25);
        transform: rotate(-1.5deg) scale(1.03);
        animation: levantar 160ms cubic-bezier(0.2, 0, 0, 1);
      }
      .agarre-icono { color: #c33e33; font-size: 1.15rem; }
      @keyframes levantar {
        from { transform: rotate(0) scale(1); box-shadow: 0 1px 2px rgba(28, 27, 26, 0.15); }
      }

      /* El hueco donde va a caer. */
      .hueco td { padding: 0.35rem 0.75rem; background: transparent; }
      .hueco-caja {
        height: 2.9rem; display: flex; align-items: center; justify-content: center;
        border: 2px dashed #eb958d; background: #fdf2f1; border-radius: 0.6rem;
        color: #b3261e; font-size: 0.75rem; font-weight: 700; letter-spacing: 0.02em;
        animation: aparecer 140ms ease-out;
      }
      :host-context(.dark) .hueco-caja { background: rgba(179, 38, 30, 0.15); color: #f5beb9; }
      @keyframes aparecer { from { opacity: 0; transform: scaleY(0.6); } }

      /* La fila que se acaba de mover se ilumina un momento. */
      .fila-movida { animation: destello 1.3s ease-out; }
      @keyframes destello {
        0%, 25% { background-color: rgba(74, 146, 112, 0.22); }
        100% { background-color: transparent; }
      }

      .aviso-orden {
        position: fixed; right: 1.5rem; bottom: 1.5rem; z-index: 50;
        padding: 0.65rem 1rem; border-radius: 0.65rem; font-size: 0.85rem; font-weight: 600;
        background: #1c1b1a; color: #faf7f2; box-shadow: 0 12px 30px -10px rgba(28, 27, 26, 0.5);
        animation: entrar 180ms cubic-bezier(0.2, 0, 0, 1);
      }
      .aviso-error { background: #b3261e; }
      @keyframes entrar { from { opacity: 0; transform: translateY(8px); } }

      @media (prefers-reduced-motion: reduce) {
        .cdk-drop-list-dragging .fila, .cdk-drag-animating { transition: none; }
        .tarjeta-arrastre, .hueco-caja, .fila-movida, .aviso-orden { animation: none; }
        .tarjeta-arrastre { transform: none; }
      }

      .flecha { width: 1.5rem; height: 1.5rem; border-radius: 0.35rem; font-size: 0.6rem; color: #9a9186; }
      .flecha:hover:not(:disabled) { background: #f1ece3; color: #1c1b1a; }
      .flecha:disabled { opacity: 0.4; }
      .etiqueta { display: block; font-size: 0.75rem; font-weight: 600; margin-bottom: 0.25rem; color: #1c1b1a; }
      :host-context(.dark) .etiqueta { color: #faf7f2; }
      .campo { width: 100%; border-radius: 0.5rem; border: 1px solid #c9c2b8; padding: 0.55rem 0.7rem; font-size: 0.9rem; background: white; color: #1c1b1a; }
      :host-context(.dark) .campo { background: #44403c; border-color: #57534e; color: #faf7f2; }
      .campo:focus { outline: 2px solid #c33e33; outline-offset: 0; }
    `,
  ],
})
export class PanelCatalogoComponent implements OnInit {
  datos = inject(PanelDatosService);
  private dialogo = inject(DialogoService);
  private excel = inject(ExcelExportService);

  readonly tipos = TIPOS;
  readonly nombreVisible = nombreVisible;
  porId = (_: number, i: InsumoPanel) => i.id;

  cargando = signal(false);
  ocupado = signal(false);
  error = signal<DetalleError | null>(null);

  busqueda = signal('');
  categoria = signal('');
  verQuitados = signal(false);

  activos = computed(() => this.datos.insumos().filter((i) => !i.quitado));
  quitados = computed(() => this.datos.insumos().filter((i) => i.quitado));
  ocultos = computed(() => this.activos().filter((i) => !i.visible).length);
  categorias = computed(() => [...new Set(this.datos.insumos().map((i) => i.categoria).filter(Boolean))].sort());
  puedeOrdenar = computed(() => !this.busqueda().trim() && !this.categoria());
  filas = computed(() => {
    const q = this.busqueda().trim();
    const cat = this.categoria();
    return [...this.activos(), ...(this.verQuitados() ? this.quitados() : [])].filter(
      (i) => (!cat || i.categoria === cat) && (!q || coincideBusqueda(q, i.nombre, i.nombre_display, i.categoria))
    );
  });

  async ngOnInit(): Promise<void> {
    this.cargando.set(true);
    await this.hacer('Leer el catálogo central', () => this.datos.cargarInsumos());
    this.cargando.set(false);
  }

  textoTipo(i: ItemCatalogo): string {
    const t = TIPOS.find((x) => x.valor === (i.tipoSuelto ?? ''))?.texto ?? 'Unidades sueltas';
    return i.equivalenciaKg && (i.tipoSuelto === 'gramos' || i.tipoSuelto === 'kg') ? `${t} (${i.equivalenciaKg} kg)` : t;
  }

  async alternarVisible(i: InsumoPanel): Promise<void> {
    await this.hacer(i.visible ? 'Ocultar el insumo' : 'Mostrar el insumo', () => this.datos.cambiarVisible(i, !i.visible));
  }

  // ---- Orden: arrastrar y soltar, o flechas ----
  arrastrando = signal<string | null>(null);
  recienMovido = signal<string | null>(null);
  estadoOrden = signal<'guardando' | 'listo' | 'error' | null>(null);
  private temporizadorOrden?: ReturnType<typeof setTimeout>;

  async mover(i: InsumoPanel, direccion: -1 | 1): Promise<void> {
    const desde = this.activos().findIndex((a) => a.id === i.id);
    await this.reordenar(desde, desde + direccion, i.id);
  }

  /** Al soltar: los índices son de las filas visibles; con el orden habilitado, primero van todos los activos. */
  async soltar(e: CdkDragDrop<unknown, unknown, InsumoPanel>): Promise<void> {
    const hasta = Math.min(e.currentIndex, this.activos().length - 1);
    if (e.previousIndex === hasta) return;
    await this.reordenar(e.previousIndex, hasta, e.item.data.id);
  }

  private async reordenar(desde: number, hasta: number, id: string): Promise<void> {
    if (hasta < 0 || hasta >= this.activos().length) return;
    clearTimeout(this.temporizadorOrden);
    this.estadoOrden.set('guardando');
    this.ocupado.set(true);
    try {
      await this.datos.moverA(desde, hasta);
      this.error.set(null);
      this.recienMovido.set(id);
      this.estadoOrden.set('listo');
      navigator.vibrate?.(15);
    } catch (e) {
      this.estadoOrden.set('error');
      this.error.set(interpretarError(e, 'Guardar el nuevo orden'));
    } finally {
      this.ocupado.set(false);
      this.temporizadorOrden = setTimeout(() => {
        this.estadoOrden.set(null);
        this.recienMovido.set(null);
      }, 2200);
    }
  }

  async quitar(i: InsumoPanel): Promise<void> {
    const ok = await this.dialogo.confirmar(
      `¿Quitar "${nombreVisible(i)}" del catálogo? Deja de aparecer en todos los teléfonos. Los stocks viejos lo conservan, y se puede restaurar desde "Ver quitados".`,
      'Quitar'
    );
    if (ok) await this.hacer('Quitar el insumo', () => this.datos.quitarInsumo(i));
  }

  async restaurarInsumo(i: InsumoPanel): Promise<void> {
    await this.hacer('Restaurar el insumo', () => this.datos.restaurarInsumo(i));
  }

  async exportar(): Promise<void> {
    await this.excel.exportarCatalogo(this.activos());
  }

  // ---- Agregar / editar ----
  borrador = signal<Borrador | null>(null);
  editandoId = signal<string | null>(null);
  intento = signal(false);
  errorModal = signal<DetalleError | null>(null);
  private version = signal(0); // para recalcular errores al tipear (el borrador se edita en el lugar)

  erroresBorrador = computed(() => {
    this.version();
    const b = this.borrador();
    if (!b) return [];
    const e: string[] = [];
    if (!b.nombre.trim()) e.push('Poné el nombre del insumo.');
    if (!(Number(b.equivalencia) > 0)) e.push('La equivalencia tiene que ser mayor a 0 (1 si no se cuentan sueltos).');
    if ((b.tipoSuelto === 'gramos' || b.tipoSuelto === 'kg') && !(Number(b.equivalenciaKg) > 0)) {
      e.push('Con gramos o kilos, poné cuántos kilos pesa 1 unidad mayor.');
    }
    const id = this.editandoId() ?? idDesdeNombre(b.nombre);
    if (!this.editandoId() && b.nombre.trim() && this.datos.insumos().some((i) => i.id === id)) {
      e.push(`Ya hay un insumo con ese nombre${this.datos.insumos().find((i) => i.id === id)?.quitado ? ' (quitado: restauralo desde "Ver quitados")' : ''}.`);
    }
    return e;
  });

  tocar(): void {
    this.version.update((v) => v + 1);
  }

  abrir(i?: InsumoPanel): void {
    this.editandoId.set(i?.id ?? null);
    this.borrador.set({
      id: i?.id ?? '',
      nombre: i?.nombre ?? '',
      nombre_display: i?.nombre_display ?? '',
      unidad: i?.unidad ?? '',
      equivalencia: i?.equivalencia ?? 1,
      categoria: i?.categoria ?? this.categoria(),
      visible: i?.visible ?? true,
      tipoSuelto: i?.tipoSuelto ?? '',
      equivalenciaKg: i?.equivalenciaKg ?? null,
      info: i?.info ?? '',
      codigo_barras: i?.codigo_barras ?? '',
    });
    this.intento.set(false);
    this.errorModal.set(null);
  }

  cerrar(): void {
    if (!this.ocupado()) this.borrador.set(null);
  }

  async guardar(): Promise<void> {
    const b = this.borrador();
    if (!b) return;
    this.intento.set(true);
    this.tocar();
    if (this.erroresBorrador().length) return;
    const id = this.editandoId() ?? idDesdeNombre(b.nombre);
    const existente = this.datos.insumos().find((i) => i.id === id);
    const orden = existente?.orden ?? Math.max(-1, ...this.datos.insumos().map((i) => i.orden)) + 1;
    const item: ItemCatalogo = {
      id,
      nombre: b.nombre.trim(),
      nombre_display: b.nombre_display.trim(),
      unidad: b.unidad.trim().toUpperCase(),
      equivalencia: Number(b.equivalencia),
      codigo_barras: b.codigo_barras.trim(),
      categoria: b.categoria.trim(),
      visible: b.visible,
      ...(b.tipoSuelto ? { tipoSuelto: b.tipoSuelto } : {}),
      ...((b.tipoSuelto === 'gramos' || b.tipoSuelto === 'kg') && b.equivalenciaKg ? { equivalenciaKg: Number(b.equivalenciaKg) } : {}),
      ...(b.info.trim() ? { info: b.info.trim() } : {}),
    };
    this.ocupado.set(true);
    this.errorModal.set(null);
    try {
      await this.datos.guardarInsumo(item, orden);
      this.borrador.set(null);
    } catch (e) {
      this.errorModal.set(interpretarError(e, 'Guardar el insumo'));
    } finally {
      this.ocupado.set(false);
    }
  }

  /** Corre una acción del listado; el error queda a la vista arriba de la tabla. */
  private async hacer(paso: string, accion: () => Promise<void>): Promise<void> {
    this.ocupado.set(true);
    try {
      await accion();
      this.error.set(null);
    } catch (e) {
      this.error.set(interpretarError(e, paso));
    } finally {
      this.ocupado.set(false);
    }
  }
}

/** IdInsumo de un insumo nuevo, como los del catálogo actual ("Pan Golden Liso" → "pan-golden-liso"). */
function idDesdeNombre(nombre: string): string {
  return normalizarTexto(nombre)
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
}
