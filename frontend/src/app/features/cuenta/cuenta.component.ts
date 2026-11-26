import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { CuentaService } from '../../core/services/cuenta.service';
import { SincronizacionService } from '../../core/services/sincronizacion.service';
import { EmergenciaService } from '../../core/services/emergencia.service';
import { LocalStockService } from '../../core/services/local-stock.service';
import { DialogoService } from '../../core/services/dialogo.service';
import { DetalleError, interpretarError } from '../../core/nube/errores';
import { formatearFechaHora } from '../../shared/fechas';
import { DetalleErrorComponent } from '../../shared/components/detalle-error/detalle-error.component';

/**
 * Cuenta en la base central: iniciar/cerrar sesión, ver con qué usuario y
 * sucursal está cargando este teléfono, y el estado de la sincronización.
 */
@Component({
  selector: 'app-cuenta',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CommonModule, FormsModule, DetalleErrorComponent],
  template: `
    <div class="max-w-xl mx-auto px-4 py-6">
      <h1 class="text-2xl font-bold text-carbon dark:text-cream mb-6">Cuenta</h1>

      <!-- Sin sesión: login -->
      <ng-container *ngIf="!cuenta.usuario(); else conSesion">
        <div class="bg-white dark:bg-stone-800 rounded-2xl shadow p-5">
          <p class="text-sm text-stone-500 dark:text-stone-400 mb-5">
            Con tu usuario, cada stock que finalices se guarda también en la base central y lo pueden ver tus
            superiores. Sin usuario, la app sigue funcionando igual y todo queda sólo en este teléfono.
          </p>

          <form (ngSubmit)="ingresar()" class="space-y-4">
            <div>
              <label for="email" class="block text-sm font-medium text-carbon dark:text-cream mb-1">Usuario</label>
              <input
                id="email"
                type="text"
                name="email"
                autocomplete="username"
                autocorrect="off"
                spellcheck="false"
                autocapitalize="none"
                [(ngModel)]="email"
                required
                class="w-full rounded-lg border border-stone-400 dark:border-stone-600 dark:bg-stone-700 dark:text-cream px-3 py-3 text-base focus:outline-none focus:ring-2 focus:ring-primary-500"
              />
            </div>

            <div>
              <label for="password" class="block text-sm font-medium text-carbon dark:text-cream mb-1">Contraseña</label>
              <div class="relative">
                <input
                  id="password"
                  [type]="verPassword() ? 'text' : 'password'"
                  name="password"
                  autocomplete="current-password"
                  [(ngModel)]="password"
                  required
                  class="w-full rounded-lg border border-stone-400 dark:border-stone-600 dark:bg-stone-700 dark:text-cream pl-3 pr-20 py-3 text-base focus:outline-none focus:ring-2 focus:ring-primary-500"
                />
                <button
                  type="button"
                  (click)="verPassword.set(!verPassword())"
                  class="absolute inset-y-0 right-0 px-3 text-xs font-medium text-stone-500 dark:text-stone-400"
                >
                  {{ verPassword() ? 'Ocultar' : 'Mostrar' }}
                </button>
              </div>
            </div>

            <app-detalle-error *ngIf="error() as e" [error]="e"></app-detalle-error>

            <button
              type="submit"
              [disabled]="!email || !password || ingresando()"
              class="w-full bg-primary-600 hover:bg-primary-700 disabled:opacity-60 text-white font-semibold py-3 rounded-lg transition-colors"
            >
              {{ ingresando() ? 'Ingresando...' : 'Ingresar' }}
            </button>
          </form>

          <p class="text-xs text-stone-500 dark:text-stone-400 mt-4 text-center">
            Los usuarios los crea el administrador. Si no tenés uno, pedíselo.
          </p>
        </div>
      </ng-container>

      <!-- Con sesión -->
      <ng-template #conSesion>
        <div *ngIf="cuenta.usuario() as usuario" class="space-y-4">
          <app-detalle-error
            *ngIf="cuenta.errorCuenta() as e"
            [error]="e"
            contexto="No se pudieron actualizar los datos de tu cuenta"
          ></app-detalle-error>

          <div class="bg-white dark:bg-stone-800 rounded-2xl shadow p-5">
            <div class="flex items-center gap-3">
              <div
                class="w-12 h-12 rounded-full bg-primary-100 dark:bg-primary-900 text-primary-700 dark:text-primary-200 flex items-center justify-center font-display font-extrabold text-lg shrink-0"
                aria-hidden="true"
              >
                {{ usuario.nombre.charAt(0).toUpperCase() }}
              </div>
              <div class="min-w-0">
                <p class="font-semibold text-carbon dark:text-cream truncate">{{ usuario.nombre }}</p>
                <p class="text-xs text-stone-500 dark:text-stone-400 truncate">{{ usuario.usuario ? 'Usuario: ' + usuario.usuario : usuario.email }}</p>
              </div>
              <span
                class="ml-auto text-xs font-semibold px-2.5 py-1 rounded-full shrink-0"
                [class]="usuario.rol === 'admin'
                  ? 'bg-carbon text-cream dark:bg-cream dark:text-carbon'
                  : 'bg-stone-200 dark:bg-stone-700 text-carbon dark:text-cream'"
              >
                {{ usuario.rol === 'admin' ? 'Administrador' : 'Encargado' }}
              </span>
            </div>

            <div class="mt-5 pt-4 border-t border-stone-200 dark:border-stone-700">
              <p class="text-xs font-medium text-stone-500 dark:text-stone-400 mb-1">Sucursal de este teléfono</p>
              <ng-container *ngIf="cuenta.esAdmin(); else sucursalFija">
                <select
                  [ngModel]="sucursalActual()"
                  (ngModelChange)="cambiarSucursal($event)"
                  aria-label="Sucursal de este teléfono"
                  class="w-full rounded-lg border border-stone-400 dark:border-stone-600 bg-white dark:bg-stone-700 dark:text-cream px-3 py-2.5 text-base focus:outline-none focus:ring-2 focus:ring-primary-500"
                >
                  <option *ngFor="let s of cuenta.sucursales()" [value]="s.nombre">{{ s.nombre }}</option>
                </select>
                <p class="text-xs text-stone-500 dark:text-stone-400 mt-1">Como administrador podés cargar stock en cualquier sucursal.</p>
              </ng-container>
              <ng-template #sucursalFija>
                <p class="font-semibold text-carbon dark:text-cream">{{ sucursalActual() || '—' }}</p>
              </ng-template>
            </div>
          </div>

          <!-- Sincronización -->
          <div class="bg-white dark:bg-stone-800 rounded-2xl shadow p-5">
            <div class="flex items-start gap-3">
              <span class="mt-1.5 w-2.5 h-2.5 rounded-full shrink-0" [ngClass]="colorEstado()" aria-hidden="true"></span>
              <div class="min-w-0 flex-1">
                <p class="font-semibold text-carbon dark:text-cream">{{ tituloEstado() }}</p>
                <p class="text-xs text-stone-500 dark:text-stone-400">{{ detalleEstado() }}</p>
              </div>
            </div>

            <ul *ngIf="sync.fallidos().length" class="mt-4 space-y-2">
              <li *ngFor="let f of sync.fallidos()">
                <app-detalle-error [error]="f.error" [contexto]="contextoFallido(f)">
                  <!-- Solo para errores que no se arreglan reintentando (sin señal o falla del servidor sí). -->
                  <button
                    *ngIf="!esTransitorio(f.error)"
                    type="button"
                    (click)="descartar(f.stockId, f.accion)"
                    class="mt-2 block text-xs font-semibold text-primary-700 dark:text-primary-300 underline"
                  >
                    {{ f.accion === 'eliminar' ? 'No reintentar el borrado' : 'Dejarlo sólo en este teléfono' }}
                  </button>
                </app-detalle-error>
              </li>
            </ul>

            <button
              type="button"
              (click)="sincronizarAhora()"
              [disabled]="sync.sincronizando() || !sync.conectado() || !sync.pendientes()"
              class="mt-4 w-full bg-stone-200 dark:bg-stone-700 hover:bg-stone-300 dark:hover:bg-stone-600 disabled:opacity-60 text-carbon dark:text-cream font-semibold py-2.5 rounded-lg transition-colors"
            >
              {{ sync.sincronizando() ? 'Subiendo...' : 'Sincronizar ahora' }}
            </button>
          </div>

          <button
            type="button"
            (click)="salir()"
            class="w-full py-3 rounded-lg text-primary-600 dark:text-primary-400 font-semibold hover:bg-primary-50 dark:hover:bg-stone-800 transition-colors"
          >
            Cerrar sesión
          </button>
        </div>
      </ng-template>
    </div>
  `,
})
export class CuentaComponent {
  cuenta = inject(CuentaService);
  sync = inject(SincronizacionService);
  private emergencia = inject(EmergenciaService);
  private localStock = inject(LocalStockService);
  private dialogo = inject(DialogoService);
  private router = inject(Router);

  email = '';
  password = '';
  verPassword = signal(false);
  ingresando = signal(false);
  error = signal<DetalleError | null>(null);

  /** Se refresca al cambiar la sucursal (el perfil vive en localStorage, no es un signal). */
  private versionPerfil = signal(0);
  sucursalActual = computed(() => {
    this.versionPerfil();
    this.cuenta.usuario();
    return this.localStock.obtenerPerfil()?.sucursal ?? '';
  });

  colorEstado = computed(() => {
    if (this.sync.errores().length) return 'bg-primary-500';
    if (this.sync.pendientes()) return 'bg-amber-500';
    return 'bg-sage-500';
  });

  tituloEstado = computed(() => {
    const pendientes = this.sync.pendientes();
    if (this.sync.sincronizando()) return 'Subiendo stocks...';
    if (!pendientes) return 'Todo sincronizado';
    return pendientes === 1 ? '1 cambio por subir' : `${pendientes} cambios por subir`;
  });

  detalleEstado = computed(() => {
    if (this.emergencia.activo()) return 'Modo emergencia activado: no se sube nada; queda guardado y se sube al desactivarlo.';
    if (this.sync.pendientes() && !this.sync.conectado()) return 'Sin conexión: se suben solos cuando vuelva la señal.';
    if (this.sync.errores().length) return 'Algo no se pudo subir. Se vuelve a intentar solo cada 2 minutos.';
    const ultima = this.sync.ultimaSincronizacion();
    return ultima ? `Última vez: ${formatearHace(ultima)}` : 'Los stocks que finalices se suben solos.';
  });

  async ingresar(): Promise<void> {
    if (!this.email || !this.password) return;
    const teniaPerfil = !!this.localStock.obtenerPerfil();
    this.ingresando.set(true);
    this.error.set(null);
    try {
      await this.cuenta.iniciarSesion(this.email, this.password);
      this.password = '';
      this.versionPerfil.update((v) => v + 1);
      // Primera vez en el teléfono: el perfil ya salió de la cuenta, directo a cargar stock.
      if (!teniaPerfil && this.localStock.obtenerPerfil()) this.router.navigate(['/inicio']);
    } catch (e) {
      this.error.set(interpretarError(e, 'Iniciar sesión'));
    } finally {
      this.ingresando.set(false);
    }
  }

  cambiarSucursal(nombre: string): void {
    this.cuenta.elegirSucursal(nombre);
    this.versionPerfil.update((v) => v + 1);
  }

  async descartar(stockId: string, accion: 'subir' | 'eliminar'): Promise<void> {
    const ok = await this.dialogo.confirmar(
      accion === 'eliminar'
        ? 'No se va a volver a intentar borrarlo: en la base central el stock queda como está.'
        : 'Este cambio no se va a subir a la base central. El stock sigue guardado en este teléfono.',
      accion === 'eliminar' ? 'No reintentar' : 'No subirlo'
    );
    if (ok) this.sync.descartar(stockId);
  }

  /** Sin señal, falla del servidor o sesión vencida se arreglan solos o reingresando: no conviene descartar. */
  esTransitorio(error: DetalleError): boolean {
    return error.tipo === 'conexion' || error.tipo === 'servidor' || error.tipo === 'sesion';
  }

  contextoFallido(f: { accion: 'subir' | 'eliminar'; stock: { tipo: string; sucursal: string; fecha_hora: string } | null }): string {
    const que = f.accion === 'eliminar' ? 'Borrar el stock' : 'Subir el stock';
    return f.stock ? `${que} ${f.stock.tipo || 'General'} · ${f.stock.sucursal} · ${formatearFechaHora(f.stock.fecha_hora)}` : que;
  }

  sincronizarAhora(): void {
    void this.sync.procesar();
  }

  salir(): Promise<boolean> {
    return cerrarSesionConfirmando(this.dialogo, this.sync, this.cuenta);
  }
}

/**
 * Pregunta antes de cerrar sesión (avisando si quedó algo sin subir) y, si
 * confirma, cierra. Se usa desde Cuenta y desde Ajustes. Devuelve si cerró.
 */
export async function cerrarSesionConfirmando(
  dialogo: DialogoService,
  sync: SincronizacionService,
  cuenta: CuentaService
): Promise<boolean> {
  const pendientes = sync.pendientes();
  const mensaje = pendientes
    ? `Hay ${pendientes} cambio(s) que todavía no se subieron. Si cerrás sesión, quedan sólo en este teléfono.\n\n¿Cerrar sesión igual?`
    : '¿Cerrar sesión? Los stocks que cargues después quedan sólo en este teléfono hasta que vuelvas a ingresar.';
  if (!(await dialogo.confirmar(mensaje, 'Cerrar sesión'))) return false;
  sync.descartarPendientes();
  await cuenta.cerrarSesion();
  return true;
}

function formatearHace(iso: string): string {
  const minutos = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (minutos < 1) return 'recién';
  if (minutos < 60) return `hace ${minutos} min`;
  const horas = Math.round(minutos / 60);
  if (horas < 24) return `hace ${horas} h`;
  return new Date(iso).toLocaleDateString('es-AR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}
