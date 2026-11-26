import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { LocalStockService } from '../../core/services/local-stock.service';
import { CuentaService } from '../../core/services/cuenta.service';
import { CatalogoNubeService } from '../../core/services/catalogo-nube.service';
import { EmergenciaService } from '../../core/services/emergencia.service';
import { DetalleErrorComponent } from '../../shared/components/detalle-error/detalle-error.component';
import { ExcelExportService } from '../../core/services/excel-export.service';
import { DialogoService } from '../../core/services/dialogo.service';
import { ItemCatalogo, nombreVisible } from '../../core/models/producto.model';
import { VistaCatalogoService } from '../../core/services/vista-catalogo.service';
import { coincideBusqueda } from '../../shared/busqueda';

interface ItemModificado {
  item: ItemCatalogo;
  cambios: string[];
}

interface PreviewImportacion {
  catalogo: ItemCatalogo[];
  nuevos: ItemCatalogo[];
  modificados: ItemModificado[];
  sinCambios: number;
  advertencias: string[];
}

/** Catálogo de insumos: descargar el actual, importar uno nuevo, o volver al original de fábrica. */
@Component({
  selector: 'app-catalogo',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CommonModule, DetalleErrorComponent],
  template: `
    <div class="max-w-xl mx-auto px-4 py-6">
      <h1 class="text-2xl font-bold text-carbon dark:text-cream mb-6">Catálogo de insumos</h1>

      <!-- Catálogo central (solo con la cuenta iniciada) -->
      <div *ngIf="cuenta.usuario()" class="bg-white dark:bg-stone-800 rounded-2xl shadow p-4 mb-4 space-y-3">
        <div class="flex items-start gap-3">
          <span class="mt-1.5 w-2.5 h-2.5 rounded-full shrink-0" [ngClass]="nube.activo() ? 'bg-sage-500' : 'bg-stone-400'" aria-hidden="true"></span>
          <div class="min-w-0">
            <p class="text-sm font-semibold text-carbon dark:text-cream">
              {{ nube.activo() ? 'Catálogo central' : 'Todavía no hay un catálogo central' }}
            </p>
            <p class="text-xs text-stone-500 dark:text-stone-400">
              <ng-container *ngIf="nube.activo(); else sinCentral">
                <ng-container *ngIf="cuenta.esAdmin(); else encargado">
                  Lo que cambies acá se publica para todas las sucursales.
                </ng-container>
                <ng-template #encargado>Lo maneja el administrador y se actualiza solo en este teléfono.</ng-template>
                <span *ngIf="nube.ultimaDescarga() as u"> Última actualización: {{ u | date: 'dd/MM/yy HH:mm' }}.</span>
              </ng-container>
              <ng-template #sinCentral>
                {{ cuenta.esAdmin()
                  ? 'Publicá este catálogo para que les llegue solo a todas las sucursales, sin pasar el Excel.'
                  : 'Cuando el administrador lo publique, se va a actualizar solo en este teléfono. Mientras, se usa el de este teléfono.' }}
              </ng-template>
            </p>
          </div>
        </div>

        <div
          *ngIf="cuenta.esAdmin() && nube.publicacionPendiente()"
          class="rounded-lg bg-amber-50 dark:bg-amber-900/30 border border-amber-300 dark:border-amber-700 p-3 text-xs text-amber-800 dark:text-amber-300"
        >
          Hay cambios en el catálogo de este teléfono que todavía no se publicaron. Se publican solos cuando haya señal.
          <button type="button" (click)="descartarPendiente()" class="block mt-1.5 font-semibold underline">
            Descartarlos y usar el de la base
          </button>
        </div>

        <p *ngIf="emergencia.activo()" class="rounded-lg bg-amber-50 dark:bg-amber-900/30 border border-amber-300 dark:border-amber-700 p-3 text-xs text-amber-800 dark:text-amber-300">
          Modo emergencia activado: el catálogo central está en pausa y cada teléfono usa el que tiene.
        </p>

        <app-detalle-error *ngIf="nube.error() as e" [error]="e"></app-detalle-error>

        <button
          *ngIf="cuenta.esAdmin() && (!nube.activo() || nube.publicacionPendiente()) && !emergencia.activo()"
          type="button"
          (click)="publicarActual()"
          [disabled]="nube.trabajando() || catalogoCantidad() === 0"
          class="w-full bg-primary-600 hover:bg-primary-700 disabled:opacity-60 text-white font-semibold py-2.5 rounded-lg transition-colors"
        >
          {{ nube.trabajando() ? 'Publicando...' : 'Publicar este catálogo para todas las sucursales' }}
        </button>
        <button
          *ngIf="nube.activo() && !nube.publicacionPendiente() && !emergencia.activo()"
          type="button"
          (click)="actualizarAhora()"
          [disabled]="nube.trabajando()"
          class="w-full text-sm font-medium text-stone-600 dark:text-stone-300 underline disabled:opacity-60"
        >
          {{ nube.trabajando() ? 'Actualizando...' : 'Buscar cambios ahora' }}
        </button>
      </div>

      <!-- (Admin) Vista de prueba: qué insumos ve él al contar, sin tocar a los locales -->
      <div *ngIf="cuenta.esAdmin()" class="bg-white dark:bg-stone-800 rounded-2xl shadow p-4 mb-4">
        <div class="flex items-start justify-between gap-3">
          <div class="min-w-0">
            <p class="text-sm font-semibold text-carbon dark:text-cream">Mi vista de prueba</p>
            <p class="text-xs text-stone-500 dark:text-stone-400">
              Elegí qué insumos te aparecen a vos al contar. Es solo para tu usuario en este teléfono: los locales siguen con su catálogo.
            </p>
          </div>
          <button
            type="button"
            role="switch"
            [attr.aria-checked]="vista.activa()"
            aria-label="Usar mi vista de prueba"
            (click)="alternarVista()"
            class="interruptor shrink-0 mt-0.5"
            [class.prendido]="vista.activa()"
          ><span></span></button>
        </div>
        <div *ngIf="vista.activa()" class="mt-3 flex flex-wrap items-center gap-2">
          <span class="text-xs font-semibold text-primary-700 dark:text-primary-300 mr-1">{{ enMiVista() }} de {{ insumos().length }} en tu vista</span>
          <button type="button" (click)="vistaTodos()" class="chip">Todos</button>
          <button type="button" (click)="vistaNinguno()" class="chip">Ninguno</button>
          <button type="button" (click)="vistaComoLocales()" class="chip">Igual que los locales</button>
        </div>
      </div>

      <!-- (Admin) Todos los insumos, también los ocultos -->
      <div *ngIf="cuenta.esAdmin() && insumos().length" class="bg-white dark:bg-stone-800 rounded-2xl shadow mb-4 overflow-hidden">
        <div class="p-4 pb-2 space-y-2">
          <p class="text-sm font-semibold text-carbon dark:text-cream">Insumos ({{ insumos().length }})</p>
          <input
            type="search"
            [value]="busqueda()"
            (input)="busqueda.set($any($event.target).value)"
            placeholder="Buscar insumo..."
            aria-label="Buscar insumo"
            class="w-full rounded-lg border border-stone-300 dark:border-stone-600 dark:bg-stone-700 dark:text-cream px-3 py-2 text-sm"
          />
          <div class="flex justify-end gap-4 pr-0.5 text-[11px] font-semibold uppercase tracking-wide text-stone-500 dark:text-stone-400">
            <span class="w-11 text-center whitespace-nowrap">Locales</span>
            <span *ngIf="vista.activa()" class="w-11 text-center whitespace-nowrap">Mi vista</span>
          </div>
        </div>
        <ul class="divide-y divide-stone-100 dark:divide-stone-700">
          <li *ngFor="let item of insumosFiltrados(); trackBy: porId" class="flex items-center gap-4 px-4 py-2.5">
            <div class="flex-1 min-w-0">
              <p class="text-sm font-medium text-carbon dark:text-cream truncate">{{ nombreVisible(item) }}</p>
              <p class="text-xs text-stone-500 dark:text-stone-400 truncate">{{ detalle(item) }}</p>
            </div>
            <button
              type="button"
              role="switch"
              [attr.aria-checked]="item.visible"
              [attr.aria-label]="'Visible para los locales: ' + nombreVisible(item)"
              (click)="alternarLocales(item)"
              [disabled]="!puedeCambiarLocales()"
              class="interruptor shrink-0"
              [class.prendido]="item.visible"
            ><span></span></button>
            <button
              *ngIf="vista.activa()"
              type="button"
              role="switch"
              [attr.aria-checked]="vista.ids().has(item.id)"
              [attr.aria-label]="'En mi vista: ' + nombreVisible(item)"
              (click)="vista.alternar(item.id)"
              class="interruptor interruptor-mio shrink-0"
              [class.prendido]="vista.ids().has(item.id)"
            ><span></span></button>
          </li>
          <li *ngIf="!insumosFiltrados().length" class="px-4 py-6 text-center text-sm text-stone-500">Ningún insumo coincide.</li>
        </ul>
        <p class="px-4 py-3 text-xs text-stone-500 dark:text-stone-400 border-t border-stone-100 dark:border-stone-700">
          "Locales" muestra u oculta el insumo para todas las sucursales al instante. Para cambiar unidades o equivalencias, usá el Excel de abajo o el panel.
        </p>
      </div>

      <div class="bg-white dark:bg-stone-800 rounded-2xl shadow p-4">
        <p class="text-xs text-stone-500 dark:text-stone-400 mb-1">
          {{ catalogoCantidad() > 0 ? catalogoCantidad() + ' insumo(s) cargado(s).' : 'Todavía no cargaste ningún catálogo.' }}
        </p>
        <p class="text-xs text-stone-500 dark:text-stone-400 mb-3">
          Columnas esperadas: <strong>Insumo</strong>, NombreMostrado, Unidad, Equivalencia, CodigoBarras, Categoria, Visible,
          TipoSuelto, EquivalenciaKg, Informacion (opcionales estas últimas). NombreMostrado es un alias corto para el usuario; Visible
          en "No" oculta el insumo al cargar un stock (útil para reemplazos que no se usan siempre) sin borrarlo del catálogo.
          TipoSuelto define cómo se carga el campo "sueltos" de la unidad menor: "Unidades" (por defecto, unidades sueltas
          normales), "Gramos" (ej. Papas, Aros, Nuggets), "Kilos" (ej. Maizena: 1 bolsa + 5kg sueltos) o "Fracción" (ej.
          Aluminio: 2 rollos + 0,50 = medio rollo abierto). Con Gramos o Kilos, la unidad mayor (paquetes/bolsas) sigue
          contándose normal y EquivalenciaKg dice cuántos kilos pesa 1 paquete completo, para convertir el suelto a paquetes
          en el total; con Fracción no hace falta. Informacion es una aclaración libre para el que carga el
          stock (ej. "contar solo las cajas cerradas"): si tiene texto, al lado del insumo aparece un ícono ⓘ que la muestra.
        </p>

        <div class="flex flex-col gap-2">
          <button
            type="button"
            (click)="descargarCatalogoActual()"
            class="w-full bg-stone-200 dark:bg-stone-700 hover:bg-stone-300 dark:hover:bg-stone-600 text-carbon dark:text-cream font-semibold py-2.5 rounded-lg transition-colors"
          >
            ⬇ Descargar catálogo actual
          </button>

          <ng-container *ngIf="puedeModificar()">
          <label
            class="w-full text-center bg-stone-200 dark:bg-stone-700 hover:bg-stone-300 dark:hover:bg-stone-600 text-carbon dark:text-cream font-semibold py-2.5 rounded-lg cursor-pointer transition-colors"
            [class.opacity-60]="importandoCatalogo()"
          >
            {{ importandoCatalogo() ? 'Importando...' : '⬆ Importar catálogo (Excel/CSV)' }}
            <input
              type="file"
              accept=".xlsx,.xls,.csv"
              class="hidden"
              [disabled]="importandoCatalogo()"
              (change)="onArchivoCatalogoSeleccionado($event)"
            />
          </label>

          <button
            type="button"
            (click)="restablecerCatalogo()"
            class="w-full text-stone-500 dark:text-stone-400 hover:text-carbon dark:hover:text-cream text-sm underline py-1"
          >
            ↺ Restablecer al catálogo de fábrica
          </button>

          <!-- Con catálogo central no se ofrece vaciarlo: dejaría a todas las sucursales sin insumos. -->
          <button
            type="button"
            *ngIf="catalogoCantidad() > 0 && !cuenta.esAdmin()"
            (click)="eliminarCatalogo()"
            class="w-full text-red-600 dark:text-red-400 hover:text-red-700 dark:hover:text-red-300 text-sm underline py-1"
          >
            🗑 Eliminar catálogo actual
          </button>
          </ng-container>
        </div>

        <p *ngIf="mensajeCatalogo()" class="text-xs text-sage-600 dark:text-sage-500 mt-2 text-center">{{ mensajeCatalogo() }}</p>
      </div>
    </div>

    <!-- Vista previa antes de aplicar un catálogo importado -->
    <div *ngIf="preview() as p" class="fixed inset-0 bg-black/40 flex items-end sm:items-center justify-center z-30 px-4">
      <div
        class="bg-white dark:bg-stone-800 rounded-t-2xl sm:rounded-2xl shadow-lg w-full sm:max-w-lg max-h-[85vh] flex flex-col"
        style="padding-bottom: max(1.25rem, env(safe-area-inset-bottom));"
      >
        <div class="p-5 pb-3">
          <h3 class="text-lg font-bold text-carbon dark:text-cream mb-1">Confirmá los cambios</h3>
          <p class="text-xs text-stone-500 dark:text-stone-400">
            {{ p.nuevos.length }} insumo(s) nuevo(s), {{ p.modificados.length }} modificado(s), {{ p.sinCambios }} sin cambios.
          </p>
          <p *ngIf="cuenta.esAdmin()" class="text-xs font-semibold text-primary-700 dark:text-primary-300 mt-1">
            Se va a publicar para todas las sucursales.
          </p>
        </div>

        <div class="overflow-y-auto px-5 flex-1 space-y-4">
          <div *ngIf="p.advertencias.length" class="rounded-lg bg-amber-50 dark:bg-amber-900/30 border border-amber-300 dark:border-amber-700 p-3">
            <p class="text-xs font-semibold uppercase text-amber-700 dark:text-amber-400 mb-1">Revisar ({{ p.advertencias.length }})</p>
            <ul class="text-xs text-amber-800 dark:text-amber-300 space-y-1">
              <li *ngFor="let advertencia of p.advertencias">⚠ {{ advertencia }}</li>
            </ul>
          </div>

          <div *ngIf="p.nuevos.length">
            <p class="text-xs font-semibold uppercase text-sage-600 dark:text-sage-500 mb-1">Nuevos ({{ p.nuevos.length }})</p>
            <ul class="text-sm text-carbon dark:text-cream space-y-1">
              <li *ngFor="let item of p.nuevos">+ {{ nombreVisible(item) }}</li>
            </ul>
          </div>

          <div *ngIf="p.modificados.length">
            <p class="text-xs font-semibold uppercase text-primary-600 dark:text-primary-400 mb-1">Modificados ({{ p.modificados.length }})</p>
            <ul class="text-sm space-y-2">
              <li *ngFor="let m of p.modificados">
                <p class="text-carbon dark:text-cream font-medium">{{ nombreVisible(m.item) }}</p>
                <p class="text-xs text-stone-500 dark:text-stone-400" *ngFor="let cambio of m.cambios">{{ cambio }}</p>
              </li>
            </ul>
          </div>

          <p *ngIf="!p.nuevos.length && !p.modificados.length" class="text-sm text-stone-500 dark:text-stone-400">
            No hay cambios respecto al catálogo actual.
          </p>
        </div>

        <div class="flex gap-2 p-5 pt-3">
          <button (click)="cancelarImportacion()" class="flex-1 py-3 rounded-lg bg-stone-200 dark:bg-stone-700 text-carbon dark:text-cream font-medium">Cancelar</button>
          <button (click)="confirmarImportacion()" class="flex-1 py-3 rounded-lg bg-primary-600 text-white font-semibold">
            {{ cuenta.esAdmin() ? 'Aplicar y publicar' : 'Aplicar' }}
          </button>
        </div>
      </div>
    </div>
  `,
  styles: [
    `
      .interruptor { position: relative; width: 2.75rem; height: 1.6rem; border-radius: 999px; background: #d6d3d1; transition: background-color 160ms ease; }
      .interruptor span { position: absolute; top: 0.2rem; left: 0.2rem; width: 1.2rem; height: 1.2rem; border-radius: 999px; background: white; box-shadow: 0 1px 2px rgba(0,0,0,.25); transition: transform 160ms ease; }
      .interruptor.prendido { background: #4f7a5a; }
      .interruptor-mio.prendido { background: #b3261e; }
      .interruptor.prendido span { transform: translateX(1.15rem); }
      .interruptor:disabled { opacity: 0.45; }
      :host-context(.dark) .interruptor:not(.prendido) { background: #57534e; }
      .chip { font-size: 0.75rem; font-weight: 600; padding: 0.3rem 0.65rem; border-radius: 999px; background: #f1ece3; color: #1c1b1a; }
      :host-context(.dark) .chip { background: #44403c; color: #faf7f2; }
      @media (prefers-reduced-motion: reduce) { .interruptor, .interruptor span { transition: none; } }
    `,
  ],
})
export class CatalogoComponent {
  vista = inject(VistaCatalogoService);
  busqueda = signal('');

  /** El catálogo tal cual (con los ocultos), en el orden del central. */
  insumos = computed(() => {
    this.nube.versionLocal();
    this.cantidadLocal();
    return this.localStock.obtenerCatalogo();
  });
  insumosFiltrados = computed(() => {
    const q = this.busqueda().trim();
    return q ? this.insumos().filter((i) => coincideBusqueda(q, i.nombre, i.nombre_display, i.categoria)) : this.insumos();
  });
  enMiVista = computed(() => this.insumos().filter((i) => this.vista.ids().has(i.id)).length);
  puedeCambiarLocales = computed(() => this.nube.activo() && !this.nube.trabajando() && !this.nube.publicacionPendiente() && !this.emergencia.activo());

  porId = (_: number, item: ItemCatalogo) => item.id;

  detalle(item: ItemCatalogo): string {
    const suelto = item.tipoSuelto === 'gramos' ? ' + g' : item.tipoSuelto === 'kg' ? ' + kg' : item.tipoSuelto === 'fraccion' ? ' + fracción' : '';
    const unidad = item.unidad ? `${item.unidad}${item.equivalencia > 1 ? ` ×${item.equivalencia}` : ''}${suelto}` : '';
    return [item.categoria, unidad].filter(Boolean).join(' · ');
  }

  alternarVista(): void {
    if (this.vista.activa()) this.vista.desactivar();
    else this.vista.activar(this.localStock.obtenerCatalogo());
  }

  vistaTodos(): void {
    this.vista.elegir(this.insumos().map((i) => i.id));
  }

  vistaNinguno(): void {
    this.vista.elegir([]);
  }

  vistaComoLocales(): void {
    this.vista.elegir(this.insumos().filter((i) => i.visible).map((i) => i.id));
  }

  /** Mostrar/ocultar para todas las sucursales: afecta a todos, así que se confirma. */
  async alternarLocales(item: ItemCatalogo): Promise<void> {
    const mostrar = !item.visible;
    const ok = await this.dialogo.confirmar(
      mostrar
        ? `¿Mostrar "${nombreVisible(item)}" a todas las sucursales? Les va a aparecer al contar.`
        : `¿Ocultar "${nombreVisible(item)}" a todas las sucursales? Deja de aparecerles al contar (no se borra).`,
      mostrar ? 'Mostrar' : 'Ocultar'
    );
    if (!ok) return;
    try {
      await this.nube.cambiarVisibleCentral(item.id, mostrar);
      this.mensajeCatalogo.set(`"${nombreVisible(item)}" ${mostrar ? 'ahora se muestra' : 'quedó oculto'} para todas las sucursales.`);
    } catch (e) {
      await this.dialogo.alertar(e instanceof Error ? e.message : 'No se pudo cambiar el insumo.');
    }
  }

  private localStock = inject(LocalStockService);
  private excelExportService = inject(ExcelExportService);
  private dialogo = inject(DialogoService);

  cuenta = inject(CuentaService);
  nube = inject(CatalogoNubeService);
  emergencia = inject(EmergenciaService);

  private cantidadLocal = signal(this.localStock.obtenerCatalogo().length);
  /** Se recalcula también cuando el catálogo llega de la base. */
  catalogoCantidad = computed(() => {
    this.nube.versionLocal();
    this.cantidadLocal();
    return this.localStock.obtenerCatalogo().length;
  });
  /** Con catálogo central, el encargado solo lo ve: lo cambia el admin. */
  puedeModificar = computed(() => !(this.cuenta.usuario() && this.nube.activo() && !this.cuenta.esAdmin()));
  catalogoPersonalizado = signal(this.localStock.tieneCatalogoPersonalizado());
  importandoCatalogo = signal(false);
  mensajeCatalogo = signal<string | null>(null);
  preview = signal<PreviewImportacion | null>(null);

  nombreVisible = nombreVisible;

  private readonly camposComparados: { clave: keyof ItemCatalogo; etiqueta: string }[] = [
    { clave: 'nombre_display', etiqueta: 'Nombre mostrado' },
    { clave: 'unidad', etiqueta: 'Unidad' },
    { clave: 'equivalencia', etiqueta: 'Equivalencia' },
    { clave: 'equivalenciaKg', etiqueta: 'Equivalencia (kg)' },
    { clave: 'tipoSuelto', etiqueta: 'Unidad menor' },
    { clave: 'info', etiqueta: 'Información' },
    { clave: 'codigo_barras', etiqueta: 'Código de barras' },
    { clave: 'categoria', etiqueta: 'Categoría' },
    { clave: 'visible', etiqueta: 'Visible' },
  ];

  async descargarCatalogoActual(): Promise<void> {
    await this.excelExportService.exportarCatalogo(this.localStock.obtenerCatalogo());
    this.mensajeCatalogo.set('Catálogo descargado.');
  }

  async onArchivoCatalogoSeleccionado(evento: Event): Promise<void> {
    const input = evento.target as HTMLInputElement;
    const archivo = input.files?.[0];
    if (!archivo) return;

    this.importandoCatalogo.set(true);
    this.mensajeCatalogo.set(null);
    try {
      const catalogoNuevo = await this.excelExportService.importarCatalogo(archivo);
      this.preview.set(this.calcularDiferencias(this.localStock.obtenerCatalogo(), catalogoNuevo));
    } catch (error) {
      await this.dialogo.alertar(error instanceof Error ? error.message : 'No se pudo importar el catálogo.');
    } finally {
      this.importandoCatalogo.set(false);
      input.value = '';
    }
  }

  async confirmarImportacion(): Promise<void> {
    const p = this.preview();
    if (!p) return;

    this.localStock.importarCatalogo(p.catalogo);
    this.cantidadLocal.set(p.catalogo.length);
    this.catalogoPersonalizado.set(true);
    this.preview.set(null);
    const resumen = `${p.nuevos.length} nuevo(s), ${p.modificados.length} modificado(s)`;
    this.mensajeCatalogo.set(`Catálogo actualizado: ${resumen}.`);
    if (this.cuenta.esAdmin() && !this.emergencia.activo()) await this.publicarActual(`Catálogo publicado para todas las sucursales: ${resumen}.`);
  }

  /** (Admin) Publica el catálogo de este teléfono; si falla, el error queda a la vista y se reintenta solo. */
  async publicarActual(mensajeOk = 'Catálogo publicado para todas las sucursales.'): Promise<void> {
    try {
      await this.nube.publicar(this.localStock.obtenerCatalogo());
      this.mensajeCatalogo.set(mensajeOk);
    } catch {
      this.mensajeCatalogo.set('Se aplicó en este teléfono, pero todavía no se publicó: mirá el detalle arriba.');
    }
  }

  async actualizarAhora(): Promise<void> {
    try {
      const cambio = await this.nube.descargar();
      this.mensajeCatalogo.set(cambio ? 'Catálogo actualizado con la última versión de la base.' : 'Ya tenés la última versión del catálogo.');
    } catch {
      this.mensajeCatalogo.set(null); // el detalle del error se muestra arriba
    }
  }

  async descartarPendiente(): Promise<void> {
    const ok = await this.dialogo.confirmar(
      'Se van a perder los cambios de este teléfono que no se publicaron, y se va a usar el catálogo de la base.',
      'Descartar'
    );
    if (!ok) return;
    this.nube.descartarPublicacionPendiente();
    await this.actualizarAhora();
  }

  cancelarImportacion(): void {
    this.preview.set(null);
  }

  /** Compara el catálogo actual contra uno recién importado, insumo por insumo (por id), para armar la vista previa. */
  private calcularDiferencias(actual: ItemCatalogo[], nuevo: ItemCatalogo[]): PreviewImportacion {
    const actualPorId = new Map(actual.map((item) => [item.id, item]));
    const nuevos: ItemCatalogo[] = [];
    const modificados: ItemModificado[] = [];
    let sinCambios = 0;

    for (const item of nuevo) {
      const anterior = actualPorId.get(item.id);
      if (!anterior) {
        nuevos.push(item);
        continue;
      }
      const cambios = this.camposComparados
        .filter(({ clave }) => (anterior[clave] ?? '') !== (item[clave] ?? ''))
        .map(({ clave, etiqueta }) => `${etiqueta}: ${this.formatearValor(anterior[clave])} → ${this.formatearValor(item[clave])}`);

      if (cambios.length) {
        modificados.push({ item, cambios });
      } else {
        sinCambios++;
      }
    }

    return { catalogo: nuevo, nuevos, modificados, sinCambios, advertencias: this.detectarAdvertencias(nuevo) };
  }

  /**
   * Configuraciones que la app acepta pero que casi seguro no son lo que se
   * quiso cargar: valores que se ignoran en silencio al calcular el total.
   */
  private detectarAdvertencias(catalogo: ItemCatalogo[]): string[] {
    const advertencias: string[] = [];
    for (const item of catalogo) {
      const nombre = nombreVisible(item);
      if (item.unidad.toUpperCase() === 'KG' && !item.tipoSuelto && item.equivalencia !== 1) {
        advertencias.push(
          `${nombre}: la unidad es KG, así que la Equivalencia (${item.equivalencia}) no se usa en el total. Si se cuentan piezas/bolsas, cambiá la Unidad y usá TipoSuelto + EquivalenciaKg.`
        );
      }
      if ((item.tipoSuelto === 'gramos' || item.tipoSuelto === 'kg') && !item.equivalenciaKg) {
        advertencias.push(`${nombre}: tiene TipoSuelto pero no EquivalenciaKg — se toma 1 kg por unidad.`);
      }
    }
    return advertencias;
  }

  private formatearValor(valor: unknown): string {
    if (valor === undefined || valor === null || valor === '') return '—';
    if (typeof valor === 'boolean') return valor ? 'Sí' : 'No';
    return String(valor);
  }

  async restablecerCatalogo(): Promise<void> {
    const admin = this.cuenta.esAdmin();
    const confirmar = await this.dialogo.confirmar(
      admin
        ? 'Esto va a reemplazar el catálogo por el de fábrica de la app y publicarlo para TODAS las sucursales. ¿Continuar?'
        : 'Esto va a reemplazar el catálogo actual por el de fábrica de la app. ¿Continuar?'
    );
    if (!confirmar) return;

    this.localStock.restablecerCatalogoPorDefecto();
    this.cantidadLocal.set(this.localStock.obtenerCatalogo().length);
    this.catalogoPersonalizado.set(true);
    this.mensajeCatalogo.set('Se cargó el catálogo de fábrica.');
    if (admin && !this.emergencia.activo()) await this.publicarActual('Se cargó el catálogo de fábrica y se publicó para todas las sucursales.');
  }

  async eliminarCatalogo(): Promise<void> {
    const cantidad = this.catalogoCantidad();
    const primeraConfirmacion = await this.dialogo.confirmar(
      `Esto va a borrar los ${cantidad} insumo(s) del catálogo. No vas a poder cargar ningún stock hasta que importes uno nuevo (o cargues el de fábrica). ¿Continuar?`
    );
    if (!primeraConfirmacion) return;

    const segundaConfirmacion = await this.dialogo.confirmar(
      'Confirmá de nuevo: esta acción no se puede deshacer. ¿Eliminar el catálogo?',
      'Eliminar'
    );
    if (!segundaConfirmacion) return;

    this.localStock.importarCatalogo([]);
    this.cantidadLocal.set(0);
    this.catalogoPersonalizado.set(true);
    this.mensajeCatalogo.set('Catálogo eliminado. Importá uno nuevo o cargá el de fábrica para poder cargar stock.');
  }
}
