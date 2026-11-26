import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { LocalStockService, DIAS_SEMANA } from '../../core/services/local-stock.service';
import { AlertasService } from '../../core/services/alertas.service';
import { AlarmaStock } from '../../core/models/alerta.model';
import { TIPO_GENERAL } from '../../core/models/producto.model';
import { DialogoService } from '../../core/services/dialogo.service';

const DIAS_ABREV = ['D', 'L', 'M', 'M', 'J', 'V', 'S'];

/**
 * Alertas: el calendario semanal (qué tipo sugerir al abrir "Nuevo stock" cada
 * día) más las alarmas propiamente dichas, recordatorios con hora, días y
 * uno o más tipos de stock, que disparan una notificación nativa.
 */
@Component({
  selector: 'app-alertas',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CommonModule, FormsModule],
  template: `
    <div class="max-w-xl mx-auto px-4 py-6">
      <h1 class="text-2xl font-bold text-carbon dark:text-cream mb-6">Alertas</h1>

      <!-- Calendario de tipo sugerido -->
      <div class="bg-white dark:bg-stone-800 rounded-2xl shadow p-4 mb-6">
        <h2 class="text-sm font-semibold text-carbon dark:text-cream mb-1">Calendario de stocks</h2>
        <p class="text-xs text-stone-500 dark:text-stone-400 mb-3">
          Qué tipo de stock sugerir cada día al arrancar "Nuevo stock" (siempre se puede elegir otro ahí).
        </p>

        <div class="space-y-2">
          <div *ngFor="let dia of diasSemana; let i = index" class="flex items-center justify-between gap-2">
            <span class="text-sm text-carbon dark:text-cream">{{ dia }}</span>
            <select
              [ngModel]="calendario()[i]"
              (ngModelChange)="actualizarDiaCalendario(i, $event)"
              class="select-custom rounded-lg border border-stone-400 dark:border-stone-600 dark:bg-stone-700 dark:text-cream pl-2 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
            >
              <option value="">Sin asignar (General)</option>
              <option *ngFor="let tipo of tiposDisponibles()" [value]="tipo">{{ tipo }}</option>
            </select>
          </div>
        </div>

        <p *ngIf="mensajeCalendario()" class="text-xs text-sage-600 dark:text-sage-500 mt-2 text-center">{{ mensajeCalendario() }}</p>
      </div>

      <!-- Alarmas -->
      <div class="bg-white dark:bg-stone-800 rounded-2xl shadow p-4">
        <h2 class="text-sm font-semibold text-carbon dark:text-cream mb-1">Alarmas</h2>
        <p class="text-xs text-stone-500 dark:text-stone-400 mb-3">
          Recordatorios que avisan a una hora elegida para cargar uno o más tipos de stock. Podés crear las que
          quieras.
        </p>

        <p *ngIf="!permisoConcedido()" class="text-xs text-primary-700 dark:text-primary-300 bg-primary-50 dark:bg-primary-900 border border-primary-200 dark:border-primary-700 rounded-lg px-3 py-2 mb-3">
          Falta habilitar las notificaciones para que las alarmas suenen. Se piden al guardar la primera.
        </p>

        <div *ngFor="let alarma of alarmas()" class="flex items-center justify-between gap-2 bg-stone-100 dark:bg-stone-700 rounded-lg px-3 py-2 mb-2">
          <div class="min-w-0">
            <p class="text-sm font-medium text-carbon dark:text-cream truncate">
              {{ alarma.hora }} — {{ alarma.nombre.trim() || alarma.tipos.join(', ') }}
            </p>
            <p class="text-xs text-stone-500 dark:text-stone-400 truncate">
              {{ diasTexto(alarma.dias) }} · {{ alarma.tipos.join(', ') }}
            </p>
          </div>
          <div class="flex items-center gap-3 shrink-0">
            <label class="flex items-center gap-1 text-xs text-stone-500 dark:text-stone-400">
              <input type="checkbox" class="chk-custom" [checked]="alarma.activa" (change)="alternarActiva(alarma)" />
              Activa
            </label>
            <button type="button" (click)="editar(alarma)" class="text-primary-600 dark:text-primary-400 text-xs underline">Editar</button>
            <button type="button" (click)="eliminar(alarma)" class="text-stone-500 dark:text-stone-400 text-xs underline">Eliminar</button>
          </div>
        </div>

        <p *ngIf="alarmas().length === 0 && editandoId() === null" class="text-xs text-stone-500 dark:text-stone-400 mb-2">
          Todavía no creaste ninguna alarma.
        </p>

        <button
          type="button"
          *ngIf="editandoId() === null"
          (click)="abrirNueva()"
          class="w-full bg-stone-200 dark:bg-stone-700 hover:bg-stone-300 dark:hover:bg-stone-600 text-carbon dark:text-cream font-semibold py-2.5 rounded-lg transition-colors text-sm"
        >
          + Nueva alarma
        </button>

        <div *ngIf="editandoId() !== null" class="mt-2 border border-stone-300 dark:border-stone-600 rounded-lg p-3">
          <label class="block text-xs font-medium text-carbon dark:text-cream mb-1">Nombre (opcional)</label>
          <input
            type="text"
            [(ngModel)]="formNombre"
            placeholder="Ej: Antes de cerrar"
            class="w-full rounded-lg border border-stone-400 dark:border-stone-600 dark:bg-stone-700 dark:text-cream px-3 py-2 text-sm mb-3 focus:outline-none focus:ring-2 focus:ring-primary-500"
          />

          <label class="block text-xs font-medium text-carbon dark:text-cream mb-1">Hora</label>
          <input
            type="time"
            [(ngModel)]="formHora"
            class="w-full rounded-lg border border-stone-400 dark:border-stone-600 dark:bg-stone-700 dark:text-cream px-3 py-2 text-sm mb-3 focus:outline-none focus:ring-2 focus:ring-primary-500"
          />

          <label class="block text-xs font-medium text-carbon dark:text-cream mb-1">Días</label>
          <div class="flex gap-1 mb-3">
            <button
              type="button"
              *ngFor="let dia of diasAbrev; let i = index"
              (click)="alternarDiaForm(i)"
              class="w-9 h-9 rounded-full text-xs font-semibold"
              [class.bg-primary-600]="formDias().has(i)"
              [class.text-white]="formDias().has(i)"
              [class.bg-stone-200]="!formDias().has(i)"
              [class.dark:bg-stone-700]="!formDias().has(i)"
              [class.text-carbon]="!formDias().has(i)"
              [class.dark:text-cream]="!formDias().has(i)"
            >
              {{ dia }}
            </button>
          </div>

          <label class="block text-xs font-medium text-carbon dark:text-cream mb-1">Tipos de stock a recordar</label>
          <div class="max-h-40 overflow-y-auto border border-stone-300 dark:border-stone-600 rounded-lg divide-y divide-stone-200 dark:divide-stone-700 mb-3">
            <label *ngFor="let tipo of tiposDisponibles()" class="flex items-center gap-2 px-3 py-2 text-sm dark:text-cream">
              <input type="checkbox" class="chk-custom" [checked]="formTipos().has(tipo)" (change)="alternarTipoForm(tipo)" />
              <span class="truncate">{{ tipo }}</span>
            </label>
          </div>

          <p *ngIf="mensajeForm()" class="text-xs text-primary-700 dark:text-primary-400 mb-2">{{ mensajeForm() }}</p>

          <div class="flex gap-2">
            <button type="button" (click)="cancelar()" class="flex-1 py-2 rounded-lg bg-stone-200 dark:bg-stone-700 text-carbon dark:text-cream text-sm font-medium">
              Cancelar
            </button>
            <button
              type="button"
              (click)="guardar()"
              [disabled]="guardando()"
              class="flex-1 py-2 rounded-lg bg-primary-600 text-white text-sm font-semibold disabled:opacity-50"
            >
              {{ guardando() ? 'Guardando...' : 'Guardar' }}
            </button>
          </div>
        </div>
      </div>
    </div>
  `,
})
export class AlertasComponent {
  private localStock = inject(LocalStockService);
  private alertasService = inject(AlertasService);
  private dialogo = inject(DialogoService);

  readonly diasSemana = DIAS_SEMANA;
  readonly diasAbrev = DIAS_ABREV;

  calendario = signal(this.localStock.obtenerCalendario());
  tiposDisponibles = signal(this.localStock.obtenerTiposDeStock().filter((t) => t !== TIPO_GENERAL));
  mensajeCalendario = signal<string | null>(null);

  alarmas = signal(this.alertasService.obtenerAlarmas());
  permisoConcedido = signal(true);
  editandoId = signal<string | null>(null); // null = sin formulario, 'nueva' = creando
  formNombre = '';
  formHora = '09:00';
  formDias = signal<Set<number>>(new Set());
  formTipos = signal<Set<string>>(new Set());
  mensajeForm = signal<string | null>(null);
  guardando = signal(false);

  constructor() {
    this.alertasService.tienePermiso().then((ok) => this.permisoConcedido.set(ok));
  }

  actualizarDiaCalendario(diaIndice: number, tipo: string): void {
    const nuevoCalendario = [...this.calendario()];
    nuevoCalendario[diaIndice] = tipo;
    this.calendario.set(nuevoCalendario);
    this.localStock.guardarCalendario(nuevoCalendario);
    this.mensajeCalendario.set('Calendario actualizado.');
  }

  diasTexto(dias: number[]): string {
    if (dias.length === 7) return 'Todos los días';
    return [...dias]
      .sort((a, b) => a - b)
      .map((d) => DIAS_SEMANA[d].slice(0, 3))
      .join(', ');
  }

  abrirNueva(): void {
    this.editandoId.set('nueva');
    this.formNombre = '';
    this.formHora = '09:00';
    this.formDias.set(new Set());
    this.formTipos.set(new Set());
    this.mensajeForm.set(null);
  }

  editar(alarma: AlarmaStock): void {
    this.editandoId.set(alarma.id);
    this.formNombre = alarma.nombre;
    this.formHora = alarma.hora;
    this.formDias.set(new Set(alarma.dias));
    this.formTipos.set(new Set(alarma.tipos));
    this.mensajeForm.set(null);
  }

  cancelar(): void {
    this.editandoId.set(null);
  }

  alternarDiaForm(dia: number): void {
    const dias = new Set(this.formDias());
    if (dias.has(dia)) dias.delete(dia);
    else dias.add(dia);
    this.formDias.set(dias);
  }

  alternarTipoForm(tipo: string): void {
    const tipos = new Set(this.formTipos());
    if (tipos.has(tipo)) tipos.delete(tipo);
    else tipos.add(tipo);
    this.formTipos.set(tipos);
  }

  async guardar(): Promise<void> {
    if (this.formDias().size === 0) {
      this.mensajeForm.set('Elegí al menos un día.');
      return;
    }
    if (this.formTipos().size === 0) {
      this.mensajeForm.set('Elegí al menos un tipo de stock.');
      return;
    }

    this.guardando.set(true);
    this.mensajeForm.set(null);
    try {
      const permiso = await this.alertasService.solicitarPermiso();
      this.permisoConcedido.set(permiso);
      if (!permiso) {
        this.mensajeForm.set('Sin permiso de notificaciones la alarma queda guardada pero no va a sonar.');
      }

      const idActual = this.editandoId();
      const id = !idActual || idActual === 'nueva' ? crypto.randomUUID() : idActual;

      const alarma: AlarmaStock = {
        id,
        nombre: this.formNombre.trim(),
        hora: this.formHora,
        dias: Array.from(this.formDias()),
        tipos: Array.from(this.formTipos()),
        activa: true,
      };

      await this.alertasService.guardarAlarma(alarma);
      this.alarmas.set(this.alertasService.obtenerAlarmas());
      this.editandoId.set(null);
    } finally {
      this.guardando.set(false);
    }
  }

  async alternarActiva(alarma: AlarmaStock): Promise<void> {
    await this.alertasService.guardarAlarma({ ...alarma, activa: !alarma.activa });
    this.alarmas.set(this.alertasService.obtenerAlarmas());
  }

  async eliminar(alarma: AlarmaStock): Promise<void> {
    const confirmar = await this.dialogo.confirmar(`¿Eliminar la alarma "${alarma.nombre.trim() || alarma.tipos.join(', ')}"?`, 'Eliminar');
    if (!confirmar) return;

    await this.alertasService.eliminarAlarma(alarma.id);
    this.alarmas.set(this.alertasService.obtenerAlarmas());
  }
}
