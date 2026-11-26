import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Capacitor } from '@capacitor/core';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { LocalStockService } from '../../core/services/local-stock.service';
import { DialogoService } from '../../core/services/dialogo.service';

/** Backup completo del teléfono (perfil + stocks + alarmas), como .json exportable/restaurable. */
@Component({
  selector: 'app-backup',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CommonModule],
  template: `
    <div class="max-w-xl mx-auto px-4 py-6">
      <h1 class="text-2xl font-bold text-carbon dark:text-cream mb-6">Backup completo</h1>

      <div class="bg-white dark:bg-stone-800 rounded-2xl shadow p-4">
        <p class="text-xs text-stone-500 dark:text-stone-400 mb-3">
          Guarda una copia de todo lo cargado en este teléfono (perfil + stocks + alarmas). Usalo antes de desinstalar
          la app o cambiar de celular.
        </p>

        <div class="flex flex-col gap-2">
          <button
            type="button"
            (click)="exportarBackup()"
            [disabled]="exportando()"
            class="w-full bg-stone-200 dark:bg-stone-700 hover:bg-stone-300 dark:hover:bg-stone-600 disabled:opacity-60 text-carbon dark:text-cream font-semibold py-2.5 rounded-lg transition-colors"
          >
            {{ exportando() ? 'Generando...' : '⬇ Exportar backup' }}
          </button>

          <label
            class="w-full text-center bg-stone-200 dark:bg-stone-700 hover:bg-stone-300 dark:hover:bg-stone-600 text-carbon dark:text-cream font-semibold py-2.5 rounded-lg cursor-pointer transition-colors"
            [class.opacity-60]="importando()"
          >
            {{ importando() ? 'Restaurando...' : '⬆ Restaurar backup' }}
            <input type="file" accept="application/json,.json" class="hidden" [disabled]="importando()" (change)="onArchivoBackupSeleccionado($event)" />
          </label>
        </div>

        <p *ngIf="mensajeRestauracion()" class="text-xs text-sage-600 dark:text-sage-500 mt-2 text-center">{{ mensajeRestauracion() }}</p>
      </div>
    </div>
  `,
})
export class BackupComponent {
  private localStock = inject(LocalStockService);
  private dialogo = inject(DialogoService);

  exportando = signal(false);
  importando = signal(false);
  mensajeRestauracion = signal<string | null>(null);

  async exportarBackup(): Promise<void> {
    this.exportando.set(true);
    try {
      const json = this.localStock.exportarBackup();
      const nombreArchivo = `backup_stock_${new Date().toISOString().slice(0, 10)}.json`;

      if (!Capacitor.isNativePlatform()) {
        // Navegador (npm start): descarga clásica.
        const blob = new Blob([json], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const enlace = document.createElement('a');
        enlace.href = url;
        enlace.download = nombreArchivo;
        enlace.click();
        URL.revokeObjectURL(url);
        return;
      }

      // APK: se escribe el archivo y se abre el selector nativo de "Compartir".
      const resultado = await Filesystem.writeFile({
        path: nombreArchivo,
        data: json,
        directory: Directory.Cache,
        encoding: Encoding.UTF8,
      });
      await Share.share({ title: nombreArchivo, url: resultado.uri });
    } finally {
      this.exportando.set(false);
    }
  }

  async onArchivoBackupSeleccionado(evento: Event): Promise<void> {
    const input = evento.target as HTMLInputElement;
    const archivo = input.files?.[0];
    if (!archivo) return;

    const confirmar = await this.dialogo.confirmar(
      'Esto va a reemplazar el perfil y los stocks guardados en este teléfono por los del backup. ¿Continuar?'
    );
    if (!confirmar) {
      input.value = '';
      return;
    }

    this.importando.set(true);
    this.mensajeRestauracion.set(null);
    try {
      const contenido = await archivo.text();
      const resultado = await this.localStock.restaurarBackup(contenido);
      this.mensajeRestauracion.set(
        `Backup restaurado: ${resultado.cantidadStocks} stock(s)${resultado.perfil ? ' y perfil' : ''}.`
      );
    } catch (error) {
      await this.dialogo.alertar(error instanceof Error ? error.message : 'No se pudo restaurar el backup.');
    } finally {
      this.importando.set(false);
      input.value = '';
    }
  }
}
