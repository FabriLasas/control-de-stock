import { ChangeDetectionStrategy, Component, computed, inject, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { PanelDatosService, UsuarioPanel } from './panel-datos.service';
import { CuentaService } from '../../core/services/cuenta.service';
import { DialogoService } from '../../core/services/dialogo.service';
import { DetalleError, interpretarError } from '../../core/nube/errores';
import { generarClave, normalizarUsuario, revisarClave, revisarUsuario, sugerirUsuario } from '../../core/nube/usuarios';
import { DetalleErrorComponent } from '../../shared/components/detalle-error/detalle-error.component';

type Modo = 'nuevo' | 'editar' | 'clave';

@Component({
  selector: 'app-panel-usuarios',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CommonModule, FormsModule, DetalleErrorComponent],
  template: `
    <div class="p-8 max-w-5xl">
      <div class="flex items-end justify-between gap-4 mb-6">
        <div>
          <h1 class="text-2xl font-bold text-carbon dark:text-cream">Usuarios</h1>
          <p class="text-sm text-stone-500 dark:text-stone-400">Quiénes pueden entrar a la app, con qué rol y en qué sucursal.</p>
        </div>
        <button type="button" (click)="abrir('nuevo')" class="px-4 py-2.5 rounded-lg bg-primary-600 hover:bg-primary-700 text-white text-sm font-semibold">+ Nuevo usuario</button>
      </div>

      <app-detalle-error *ngIf="errorLista() as e" [error]="e" class="block mb-4"></app-detalle-error>

      <div class="bg-white dark:bg-stone-800 rounded-2xl shadow overflow-hidden">
        <table class="w-full text-sm">
          <thead class="bg-stone-50 dark:bg-stone-900/50 text-left text-xs uppercase tracking-wide text-stone-500 dark:text-stone-400">
            <tr>
              <th class="px-5 py-3 font-semibold">Nombre</th>
              <th class="px-5 py-3 font-semibold">Usuario</th>
              <th class="px-5 py-3 font-semibold">Rol</th>
              <th class="px-5 py-3 font-semibold">Sucursal</th>
              <th class="px-5 py-3 font-semibold">Estado</th>
              <th class="px-5 py-3"></th>
            </tr>
          </thead>
          <tbody class="divide-y divide-stone-100 dark:divide-stone-700">
            <tr *ngIf="cargando() && !datos.usuarios().length"><td colspan="6" class="px-5 py-8 text-center text-stone-500">Cargando...</td></tr>
            <tr *ngFor="let u of datos.usuarios(); trackBy: porId" [class.opacity-50]="!u.activo">
              <td class="px-5 py-3 font-medium text-carbon dark:text-cream">
                {{ u.nombre }} <span *ngIf="u.id === yo()" class="text-xs text-stone-400">(vos)</span>
              </td>
              <td class="px-5 py-3">
                <span *ngIf="u.usuario; else sinUsuario" class="font-mono text-carbon dark:text-cream">{{ u.usuario }}</span>
                <ng-template #sinUsuario>
                  <span class="text-xs text-amber-700 dark:text-amber-400" title="Entra con el mail. Asignale un usuario con Editar.">Sin usuario · {{ u.email }}</span>
                </ng-template>
              </td>
              <td class="px-5 py-3">
                <span class="text-xs font-semibold px-2 py-0.5 rounded-full" [ngClass]="u.rol === 'admin' ? 'bg-carbon text-cream' : 'bg-stone-100 dark:bg-stone-700 text-carbon dark:text-cream'">
                  {{ u.rol === 'admin' ? 'Administrador' : 'Encargado' }}
                </span>
              </td>
              <td class="px-5 py-3 text-carbon dark:text-cream">{{ sucursal(u.sucursal_id) }}</td>
              <td class="px-5 py-3">
                <span class="text-xs font-semibold" [ngClass]="u.activo ? 'text-sage-600' : 'text-stone-500'">{{ u.activo ? '● Activo' : '○ Desactivado' }}</span>
              </td>
              <td class="px-5 py-3 text-right whitespace-nowrap">
                <button type="button" (click)="abrir('editar', u)" class="accion">Editar</button>
                <button type="button" (click)="abrir('clave', u)" class="accion">Contraseña</button>
                <button *ngIf="u.id !== yo()" type="button" (click)="alternarActivo(u)" class="accion" [class.text-primary-600]="u.activo">
                  {{ u.activo ? 'Desactivar' : 'Reactivar' }}
                </button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <p class="text-xs text-stone-500 dark:text-stone-400 mt-3">
        Los usuarios no se borran: sus stocks quedan a su nombre. Desactivar le corta el acceso al instante (también si tenía la app abierta).
      </p>
    </div>

    <!-- Modal -->
    <div *ngIf="modo() as m" class="fixed inset-0 z-40 bg-black/40 flex items-center justify-center p-4" (click)="cerrar()">
      <form (ngSubmit)="guardar()" (click)="$event.stopPropagation()" class="w-full max-w-md bg-white dark:bg-stone-800 rounded-2xl shadow-xl p-6 space-y-4">
        <h2 class="text-lg font-bold text-carbon dark:text-cream">
          {{ m === 'nuevo' ? 'Nuevo usuario' : m === 'editar' ? 'Editar ' + objetivo()?.nombre : 'Contraseña de ' + objetivo()?.nombre }}
        </h2>

        <ng-container *ngIf="m !== 'clave'">
          <div>
            <label class="etiqueta" for="nombre">Nombre (como se va a ver)</label>
            <input id="nombre" name="nombre" class="campo" [ngModel]="nombre()" (ngModelChange)="cambiarNombre($event)" placeholder="Ej: Juan Pérez" />
          </div>
          <div>
            <label class="etiqueta" for="usuario">Usuario (para entrar)</label>
            <input id="usuario" name="usuario" class="campo font-mono" [ngModel]="usuario()" (ngModelChange)="cambiarUsuario($event)" autocomplete="off" spellcheck="false" placeholder="ej: juan.perez" />
            <p class="ayuda">Minúsculas, sin espacios ni tildes. Es lo que escribe al iniciar sesión.</p>
          </div>
          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="etiqueta" for="rol">Rol</label>
              <select id="rol" name="rol" class="campo" [ngModel]="rol()" (ngModelChange)="rol.set($event)" [disabled]="objetivo()?.id === yo()">
                <option value="encargado">Encargado</option>
                <option value="admin">Administrador</option>
              </select>
            </div>
            <div>
              <label class="etiqueta" for="sucursal">Sucursal</label>
              <select id="sucursal" name="sucursal" class="campo" [ngModel]="sucursalId()" (ngModelChange)="sucursalId.set($event)" [disabled]="rol() === 'admin'">
                <option [ngValue]="null">{{ rol() === 'admin' ? 'Todas' : 'Elegí...' }}</option>
                <option *ngFor="let s of cuenta.sucursales()" [ngValue]="s.id">{{ s.nombre }}</option>
              </select>
            </div>
          </div>
          <p *ngIf="objetivo()?.id === yo()" class="ayuda">No podés cambiarte tu propio rol (para no quedarte sin administrador).</p>
        </ng-container>

        <div *ngIf="m !== 'editar'">
          <label class="etiqueta" for="clave">{{ m === 'clave' ? 'Contraseña nueva' : 'Contraseña' }}</label>
          <div class="flex gap-2">
            <input id="clave" name="clave" class="campo font-mono" [ngModel]="clave()" (ngModelChange)="clave.set($event)" autocomplete="new-password" />
            <button type="button" (click)="clave.set(nuevaClave())" class="shrink-0 px-3 rounded-lg bg-stone-100 dark:bg-stone-700 text-xs font-semibold text-carbon dark:text-cream">Generar</button>
          </div>
          <p class="ayuda">Al menos 6 caracteres. Anotala y pasásela a la persona: después no se puede ver, solo cambiar.</p>
        </div>

        <ul *ngIf="errores().length && intento()" class="text-xs text-primary-700 dark:text-primary-300 space-y-0.5" role="alert">
          <li *ngFor="let e of errores()">• {{ e }}</li>
        </ul>
        <app-detalle-error *ngIf="errorModal() as e" [error]="e"></app-detalle-error>

        <div class="flex justify-end gap-2 pt-2">
          <button type="button" (click)="cerrar()" class="px-4 py-2.5 rounded-lg bg-stone-100 dark:bg-stone-700 text-sm font-medium text-carbon dark:text-cream">Cancelar</button>
          <button type="submit" [disabled]="ocupado()" class="px-4 py-2.5 rounded-lg bg-primary-600 hover:bg-primary-700 text-white text-sm font-semibold disabled:opacity-60">
            {{ ocupado() ? 'Guardando...' : m === 'nuevo' ? 'Crear usuario' : 'Guardar' }}
          </button>
        </div>
      </form>
    </div>
  `,
  styles: [
    `
      .accion { margin-left: 0.25rem; padding: 0.35rem 0.6rem; border-radius: 0.4rem; font-size: 0.8rem; font-weight: 600; color: #57534e; }
      .accion:hover { background: #f1ece3; }
      :host-context(.dark) .accion { color: #d6d3d1; }
      :host-context(.dark) .accion:hover { background: #44403c; }
      .etiqueta { display: block; font-size: 0.75rem; font-weight: 600; margin-bottom: 0.25rem; color: #1c1b1a; }
      :host-context(.dark) .etiqueta { color: #faf7f2; }
      .ayuda { font-size: 0.72rem; color: #9a9186; margin-top: 0.25rem; }
      .campo { width: 100%; border-radius: 0.5rem; border: 1px solid #c9c2b8; padding: 0.55rem 0.7rem; font-size: 0.9rem; background: white; color: #1c1b1a; }
      .campo:disabled { opacity: 0.6; }
      :host-context(.dark) .campo { background: #44403c; border-color: #57534e; color: #faf7f2; }
      .campo:focus { outline: 2px solid #c33e33; outline-offset: 0; }
    `,
  ],
})
export class PanelUsuariosComponent implements OnInit {
  datos = inject(PanelDatosService);
  cuenta = inject(CuentaService);
  private dialogo = inject(DialogoService);

  cargando = signal(false);
  errorLista = signal<DetalleError | null>(null);
  yo = computed(() => this.cuenta.usuario()?.id ?? null);

  modo = signal<Modo | null>(null);
  objetivo = signal<UsuarioPanel | null>(null);
  nombre = signal('');
  usuario = signal('');
  private usuarioTocado = false;
  rol = signal<'admin' | 'encargado'>('encargado');
  sucursalId = signal<string | null>(null);
  clave = signal('');
  intento = signal(false);
  ocupado = signal(false);
  errorModal = signal<DetalleError | null>(null);

  porId = (_: number, u: UsuarioPanel) => u.id;
  readonly nuevaClave = () => generarClave();

  errores = computed(() => {
    const m = this.modo();
    const lista: string[] = [];
    if (m !== 'clave') {
      if (!this.nombre().trim()) lista.push('Poné el nombre.');
      const errorUsuario = revisarUsuario(this.usuario());
      if (errorUsuario) lista.push(errorUsuario);
      else if (this.datos.usuarios().some((u) => u.usuario === this.usuario() && u.id !== this.objetivo()?.id)) {
        lista.push(`Ya existe alguien con el usuario "${this.usuario()}".`);
      }
      if (this.rol() === 'encargado' && !this.sucursalId()) lista.push('Elegí la sucursal del encargado.');
    }
    if (m !== 'editar') {
      const errorClave = revisarClave(this.clave());
      if (errorClave) lista.push(errorClave);
    }
    return lista;
  });

  async ngOnInit(): Promise<void> {
    this.cargando.set(true);
    try {
      await this.datos.cargarUsuarios();
      this.errorLista.set(null);
    } catch (e) {
      this.errorLista.set(interpretarError(e, 'Leer los usuarios'));
    } finally {
      this.cargando.set(false);
    }
  }

  sucursal(id: string | null): string {
    if (!id) return 'Todas';
    return this.cuenta.sucursales().find((s) => s.id === id)?.nombre ?? '—';
  }

  abrir(modo: Modo, u?: UsuarioPanel): void {
    this.objetivo.set(u ?? null);
    this.nombre.set(u?.nombre ?? '');
    this.usuario.set(u?.usuario ?? (u ? sugerirUsuario(u.nombre) : ''));
    this.usuarioTocado = !!u;
    this.rol.set(u?.rol ?? 'encargado');
    this.sucursalId.set(u?.sucursal_id ?? null);
    this.clave.set(modo === 'editar' ? '' : generarClave());
    this.intento.set(false);
    this.errorModal.set(null);
    this.modo.set(modo);
  }

  cerrar(): void {
    if (!this.ocupado()) this.modo.set(null);
  }

  cambiarNombre(nombre: string): void {
    this.nombre.set(nombre);
    // Mientras no lo escriba a mano, el usuario se arma solo con el nombre.
    if (!this.usuarioTocado) this.usuario.set(sugerirUsuario(nombre));
  }

  cambiarUsuario(usuario: string): void {
    this.usuarioTocado = true;
    this.usuario.set(normalizarUsuario(usuario));
  }

  async guardar(): Promise<void> {
    this.intento.set(true);
    if (this.errores().length) return;
    const m = this.modo();
    const u = this.objetivo();
    this.ocupado.set(true);
    this.errorModal.set(null);
    try {
      if (m === 'nuevo') {
        await this.datos.crearUsuario({ nombre: this.nombre(), usuario: this.usuario(), clave: this.clave(), rol: this.rol(), sucursal_id: this.sucursalId() });
        await this.dialogo.alertar(`Usuario creado.\n\nUsuario: ${this.usuario()}\nContraseña: ${this.clave()}\n\nPasáselos a ${this.nombre().trim()}. La contraseña después no se puede ver.`);
      } else if (m === 'editar' && u) {
        await this.datos.actualizarUsuario(u, { nombre: this.nombre(), usuario: this.usuario(), rol: this.rol(), sucursal_id: this.sucursalId() });
      } else if (m === 'clave' && u) {
        await this.datos.cambiarClave(u, this.clave());
        await this.dialogo.alertar(`Contraseña cambiada.\n\nNueva contraseña de ${u.nombre}: ${this.clave()}`);
      }
      this.modo.set(null);
    } catch (e) {
      this.errorModal.set(interpretarError(e, m === 'nuevo' ? 'Crear el usuario' : m === 'editar' ? 'Guardar el usuario' : 'Cambiar la contraseña'));
    } finally {
      this.ocupado.set(false);
    }
  }

  async alternarActivo(u: UsuarioPanel): Promise<void> {
    const texto = u.activo
      ? `¿Desactivar a ${u.nombre}? No va a poder entrar a la app (si la tiene abierta, se le cierra la sesión). Sus stocks quedan guardados.`
      : `¿Reactivar a ${u.nombre}? Va a poder volver a entrar con su usuario y contraseña.`;
    if (!(await this.dialogo.confirmar(texto, u.activo ? 'Desactivar' : 'Reactivar'))) return;
    try {
      await this.datos.cambiarActivo(u, !u.activo);
    } catch (e) {
      const d = interpretarError(e, u.activo ? 'Desactivar el usuario' : 'Reactivar el usuario');
      await this.dialogo.alertar(`${d.titulo}\n\n${d.mensaje}\n\nDetalle: ${d.tecnico}`);
    }
  }
}
