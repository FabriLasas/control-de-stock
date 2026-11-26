import { ChangeDetectionStrategy, Component, computed, inject, OnInit } from '@angular/core';
import { PanelDatosService } from './panel-datos.service';
import { AvisosComponent } from '../avisos/avisos.component';

/**
 * Avisos de pedido en el panel: la misma pantalla que usa el admin en la app
 * (crear, editar, cancelar, revisar reportes), en modo PC y con el catálogo
 * central para elegir los insumos.
 */
@Component({
  selector: 'app-panel-avisos',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AvisosComponent],
  template: `<app-avisos [enPanel]="true" [catalogo]="catalogo()"></app-avisos>`,
})
export class PanelAvisosComponent implements OnInit {
  private datos = inject(PanelDatosService);

  /** Los insumos dados de baja no se ofrecen para un aviso nuevo. */
  catalogo = computed(() => {
    const insumos = this.datos.insumos().filter((i) => !i.quitado);
    return insumos.length ? insumos : null;
  });

  async ngOnInit(): Promise<void> {
    // Si falla, la pantalla usa el catálogo guardado en esta PC (el error de la base ya se ve en Catálogo).
    if (!this.datos.insumos().length) await this.datos.cargarInsumos().catch(() => undefined);
  }
}
