import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { LocalStockService } from '../../core/services/local-stock.service';
import { AlertasService } from '../../core/services/alertas.service';
import { ThemeService } from '../../core/services/theme.service';
import { CuentaService } from '../../core/services/cuenta.service';
import { SincronizacionService } from '../../core/services/sincronizacion.service';
import { VersionService } from '../../core/services/version.service';
import { EmergenciaService } from '../../core/services/emergencia.service';
import { VistaCatalogoService } from '../../core/services/vista-catalogo.service';
import { DetalleErrorComponent } from '../../shared/components/detalle-error/detalle-error.component';

interface Apartado {
  titulo: string;
  ruta: string;
  descripcion: () => string;
  visible?: () => boolean;
}

/**
 * Ajustes: la cuenta arriba de todo (es el único lugar donde está; desde ahí
 * se cierra sesión) y abajo los apartados agrupados. Cada fila abre su propia
 * pantalla.
 */
@Component({
  selector: 'app-configuracion',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CommonModule, RouterLink, DetalleErrorComponent],
  template: `
    <div class="max-w-xl mx-auto px-4 pt-2 pb-6">
      <h1 class="font-display font-extrabold text-2xl text-carbon dark:text-cream mb-4">Ajustes</h1>

      <!-- Cuenta -->
      <a
        routerLink="/configuracion/cuenta"
        class="flex items-center gap-3 bg-white dark:bg-stone-800 rounded-2xl shadow-sm p-4 mb-6 active:scale-[0.99] transition-transform"
      >
        <ng-container *ngIf="cuenta.usuario() as usuario; else sinSesion">
          <span class="relative shrink-0 w-12 h-12 rounded-full bg-carbon text-cream flex items-center justify-center font-display font-extrabold text-lg">
            {{ iniciales() }}
            <span class="absolute bottom-0 right-0 w-3.5 h-3.5 rounded-full ring-2 ring-white dark:ring-stone-800" [ngClass]="estadoCuenta().color" aria-hidden="true"></span>
          </span>
          <span class="flex-1 min-w-0">
            <span class="block font-bold text-carbon dark:text-cream truncate">{{ usuario.nombre }}</span>
            <span class="block text-xs text-stone-500 dark:text-stone-400 truncate">{{ subtituloCuenta() }}</span>
          </span>
        </ng-container>
        <ng-template #sinSesion>
          <span class="shrink-0 w-12 h-12 rounded-full bg-stone-100 dark:bg-stone-700 text-stone-500 dark:text-stone-300 flex items-center justify-center">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="w-6 h-6" aria-hidden="true"><circle cx="12" cy="8" r="4" /><path d="M4 21c0-4 4-6 8-6s8 2 8 6" /></svg>
          </span>
          <span class="flex-1 min-w-0">
            <span class="block font-bold text-carbon dark:text-cream">Iniciar sesión</span>
            <span class="block text-xs text-stone-500 dark:text-stone-400">Sin usuario, los stocks quedan sólo en este teléfono</span>
          </span>
        </ng-template>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="w-5 h-5 text-stone-400 shrink-0" aria-hidden="true"><path d="M9 18l6-6-6-6" /></svg>
      </a>

      <section *ngFor="let grupo of gruposVisibles()" class="mb-6">
        <h2 class="px-1 mb-2 text-xs font-semibold uppercase tracking-widest text-stone-500 dark:text-stone-400">{{ grupo.titulo }}</h2>
        <div class="bg-white dark:bg-stone-800 rounded-2xl shadow-sm overflow-hidden divide-y divide-stone-100 dark:divide-stone-700">
          <a
            *ngFor="let apartado of grupo.apartados"
            [routerLink]="apartado.ruta"
            class="flex items-center justify-between gap-3 px-4 py-3.5 hover:bg-stone-50 dark:hover:bg-stone-700 transition-colors"
          >
            <span class="min-w-0">
              <span class="block text-sm font-semibold text-carbon dark:text-cream">{{ apartado.titulo }}</span>
              <span class="block text-xs text-stone-500 dark:text-stone-400">{{ apartado.descripcion() }}</span>
            </span>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="w-5 h-5 text-stone-400 shrink-0" aria-hidden="true"><path d="M9 18l6-6-6-6" /></svg>
          </a>
        </div>
      </section>

      <div class="text-center space-y-2">
        <p class="text-xs text-stone-500 dark:text-stone-400">
          Versión {{ version.instalada }}
          <span *ngIf="version.nueva() as n" class="font-semibold text-primary-600 dark:text-primary-400"> · hay una nueva ({{ n.version }})</span>
        </p>
        <app-detalle-error
          *ngIf="version.error() as e"
          [error]="e"
          contexto="No se pudo comprobar si hay una versión nueva"
          class="block text-left"
        ></app-detalle-error>
      </div>
    </div>
  `,
})
export class ConfiguracionComponent {
  private localStock = inject(LocalStockService);
  private alertasService = inject(AlertasService);
  private themeService = inject(ThemeService);
  cuenta = inject(CuentaService);
  private emergencia = inject(EmergenciaService);
  private sync = inject(SincronizacionService);
  private vista = inject(VistaCatalogoService);
  version = inject(VersionService);

  iniciales = computed(() => {
    const partes = (this.cuenta.usuario()?.nombre ?? '').trim().split(/\s+/).filter(Boolean);
    return ((partes[0]?.[0] ?? '') + (partes[1]?.[0] ?? '')).toUpperCase() || '?';
  });

  estadoCuenta = computed(() => {
    if (this.sync.errores().length) return { color: 'bg-primary-600', texto: 'algo no se pudo subir' };
    const pendientes = this.sync.pendientes();
    if (pendientes) return { color: 'bg-amber-500', texto: `${pendientes} cambio(s) por subir` };
    return { color: 'bg-sage-500', texto: 'todo sincronizado' };
  });

  subtituloCuenta = computed(() => {
    const sucursal = this.cuenta.esAdmin() ? 'Administrador' : this.localStock.obtenerPerfil()?.sucursal;
    return [sucursal, this.estadoCuenta().texto].filter(Boolean).join(' · ');
  });

  private readonly grupos: { titulo: string; apartados: Apartado[] }[] = [
    {
      titulo: 'Stock',
      apartados: [
        {
          titulo: 'Catálogo de insumos',
          ruta: '/configuracion/catalogo',
          descripcion: () => {
            const cantidad = this.localStock.obtenerCatalogo().length;
            if (!cantidad) return 'Sin cargar — no se puede iniciar stock';
            return `${cantidad} insumo(s) cargado(s)${this.vista.activa() ? ' · vista de prueba activa' : ''}`;
          },
        },
        {
          titulo: 'Stocks personalizados',
          ruta: '/configuracion/personalizados',
          descripcion: () => `${this.localStock.obtenerStocksPersonalizados().length} armado(s) a medida`,
        },
        {
          titulo: 'Alertas y calendario',
          ruta: '/configuracion/alertas',
          descripcion: () =>
            `${this.alertasService.obtenerAlarmas().filter((a) => a.activa).length} alarma(s) activa(s) · qué stock toca cada día`,
        },
      ],
    },
    {
      titulo: 'App',
      apartados: [
        {
          titulo: 'Aspecto',
          ruta: '/configuracion/aspecto',
          descripcion: () => (this.themeService.tema() === 'oscuro' ? 'Modo oscuro' : 'Modo claro'),
        },
        {
          titulo: 'Tutoriales',
          ruta: '/configuracion/tutoriales',
          descripcion: () => 'Guías paso a paso para usar la app',
        },
        {
          titulo: 'Backup completo',
          ruta: '/configuracion/backup',
          descripcion: () => 'Exportar o restaurar perfil, stocks y alarmas',
        },
        {
          titulo: 'Funciones adicionales',
          ruta: '/configuracion/funciones-adicionales',
          descripcion: () => 'Pide contraseña — activá o desactivá herramientas avanzadas',
        },
      ],
    },
    {
      titulo: 'Administración',
      apartados: [
        {
          titulo: 'Modo emergencia',
          ruta: '/configuracion/emergencia',
          visible: () => this.cuenta.esAdmin() || this.emergencia.activo(),
          descripcion: () =>
            this.emergencia.activo()
              ? 'ACTIVADO: todos los teléfonos funcionan sin la nube'
              : 'Apagado · desde acá se vuelve la app a lo básico en todos los teléfonos',
        },
      ],
    },
  ];

  readonly gruposVisibles = () =>
    this.grupos
      .map((g) => ({ titulo: g.titulo, apartados: g.apartados.filter((a) => !a.visible || a.visible()) }))
      .filter((g) => g.apartados.length);
}
