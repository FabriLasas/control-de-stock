import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { LocalStockService } from '../../core/services/local-stock.service';
import { FuncionesService } from '../../core/services/funciones.service';

type Seccion = 'basico' | 'configurar' | 'seguridad' | 'adicionales';

interface Tutorial {
  id: string;
  seccion: Seccion;
  /** Contenido interno de un <svg viewBox="0 0 24 24"> de trazo, mismo estilo que la navbar. */
  icono: string;
  titulo: string;
  resumen: string;
  pasos: string[];
  ruta?: string;
  textoAccion?: string;
}

/** Fragmento de un paso: texto común, o el nombre de algo de la pantalla (lo que va entre comillas). */
interface Fragmento {
  texto: string;
  esEtiqueta: boolean;
}

interface TutorialVista extends Omit<Tutorial, 'icono' | 'pasos'> {
  icono: SafeHtml;
  pasos: Fragmento[][];
}

const TITULOS_SECCION: Record<Seccion, string> = {
  basico: 'Lo básico',
  configurar: 'Configurar la app',
  seguridad: 'Respaldo y atajos',
  adicionales: 'Funciones adicionales',
};

const ICONOS = {
  cargar: '<rect x="8" y="2.5" width="8" height="4" rx="1"/><path d="M16 4.5h2a2 2 0 012 2V20a2 2 0 01-2 2H6a2 2 0 01-2-2V6.5a2 2 0 012-2h2"/><path d="M9 14l2 2 4-4"/>',
  corregir: '<path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 013 3L7 19l-4 1 1-4 12.5-12.5z"/>',
  historial: '<path d="M3 3v18h18"/><path d="M8 16v-4M13 16V8M18 16v-6"/>',
  catalogo: '<path d="M9 6h11M9 12h11M9 18h11"/><circle cx="4.5" cy="6" r="1"/><circle cx="4.5" cy="12" r="1"/><circle cx="4.5" cy="18" r="1"/>',
  oscuro: '<path d="M21 12.79A9 9 0 1111.21 3 7 7 0 0021 12.79z"/>',
  personalizados: '<path d="M12 2.5l9 5-9 5-9-5 9-5z"/><path d="M3 12l9 5 9-5"/><path d="M3 16.5l9 5 9-5"/>',
  alertas: '<path d="M18 8a6 6 0 00-12 0c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 01-3.46 0"/>',
  backup: '<path d="M21 8v12a1 1 0 01-1 1H4a1 1 0 01-1-1V8"/><rect x="1.5" y="3" width="21" height="5" rx="1"/><path d="M10 12h4"/>',
  perfil: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 4-6 8-6s8 2 8 6"/>',
  gestos: '<path d="M7 8l-4 4 4 4"/><path d="M17 8l4 4-4 4"/><path d="M3 12h18"/>',
  enVivo: '<path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z"/>',
};

const ID_DESTACADO = 'cargar-stock';

/** Guías paso a paso de las acciones principales de la app, agrupadas por tema. */
@Component({
  selector: 'app-tutoriales',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CommonModule, RouterLink],
  styles: `
    :host {
      display: block;
      --ease-out: cubic-bezier(0.23, 1, 0.32, 1);
    }

    /* Entrada escalonada de los bloques: pantalla que se visita poco, admite algo de movimiento */
    .bloque {
      animation: aparecer 320ms var(--ease-out) both;
      animation-delay: calc(var(--i, 0) * 45ms);
    }
    @keyframes aparecer {
      from { opacity: 0; transform: translateY(6px); }
    }

    /* Despliegue: grid 0fr → 1fr lleva a la altura justa del contenido (acordeón: única excepción a "solo transform/opacity") */
    .panel {
      display: grid;
      grid-template-rows: 0fr;
      transition: grid-template-rows 260ms var(--ease-out);
    }
    .panel.abierto { grid-template-rows: 1fr; }
    .panel-contenido { min-height: 0; overflow: hidden; }
    .panel-interior {
      opacity: 0;
      transform: translateY(-4px);
      transition: opacity 160ms ease-out, transform 260ms var(--ease-out);
    }
    .panel.abierto .panel-interior {
      opacity: 1;
      transform: none;
      transition-delay: 50ms;
    }

    .chevron { transition: transform 260ms var(--ease-out); }
    .chevron.girado { transform: rotate(180deg); }

    /* Resaltado al tocar: entra al instante, se va suave */
    .fila {
      -webkit-tap-highlight-color: transparent;
      transition: background-color 200ms ease;
    }
    .fila:active { background-color: rgb(241 236 227 / 0.75); transition-duration: 0ms; }
    :host-context(.dark) .fila:active { background-color: rgb(68 64 60 / 0.55); }
    @media (hover: hover) and (pointer: fine) {
      .fila:hover { background-color: rgb(241 236 227 / 0.45); }
      :host-context(.dark) .fila:hover { background-color: rgb(68 64 60 / 0.35); }
    }

    .boton {
      -webkit-tap-highlight-color: transparent;
      transition: transform 140ms ease-out, background-color 200ms ease;
    }
    .boton:active { transform: scale(0.97); }

    @media (prefers-reduced-motion: reduce) {
      .bloque { animation-name: aparecer-suave; }
      .panel, .chevron { transition: none; }
      .panel-interior { transform: none; transition: opacity 150ms ease; }
      .boton:active { transform: none; }
    }
    @keyframes aparecer-suave {
      from { opacity: 0; }
    }
  `,
  template: `
    <div class="max-w-xl mx-auto px-4 pt-6 pb-10">
      <header class="bloque mb-6" style="--i: 0">
        <h1 class="text-[1.75rem] leading-tight tracking-tight text-carbon dark:text-cream">Tutoriales</h1>
        <p class="mt-1.5 text-[15px] leading-relaxed text-stone-500 dark:text-stone-400 [text-wrap:pretty]">
          Guías cortas, paso a paso, para todo lo que podés hacer en la app.
        </p>
      </header>

      <!-- Punto de entrada para quien recién empieza -->
      <section
        class="bloque mb-8 rounded-2xl p-4 border bg-gradient-to-br from-primary-50 to-white border-primary-100 dark:from-primary-900/30 dark:to-stone-800 dark:border-primary-900/60"
        style="--i: 1"
      >
        <div class="flex items-start gap-3">
          <span class="w-10 h-10 rounded-xl bg-primary-600 text-white flex items-center justify-center shrink-0 shadow-[0_4px_12px_-4px_rgba(179,38,30,0.5)]">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" class="w-5 h-5" [innerHTML]="iconoDestacado"></svg>
          </span>
          <div class="min-w-0">
            <p class="text-[15px] font-semibold text-carbon dark:text-cream">Empezá por acá</p>
            <p class="mt-0.5 text-[13px] leading-snug text-stone-600 dark:text-stone-300 [text-wrap:pretty]">
              Cargar un stock es lo que más vas a usar. Te lo mostramos en {{ pasosDestacado() }} pasos.
            </p>
          </div>
        </div>
        <button
          type="button"
          (click)="empezar()"
          class="boton mt-4 w-full flex items-center justify-center gap-1.5 rounded-xl bg-primary-600 hover:bg-primary-700 text-white text-[15px] font-semibold py-3"
        >
          Ver cómo se carga un stock
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="w-4 h-4"><path d="M9 18l6-6-6-6" /></svg>
        </button>
      </section>

      <section *ngFor="let seccion of secciones(); let s = index" class="bloque mb-7" [style.--i]="s + 2">
        <h2 class="font-sans px-1 mb-2 text-[13px] font-semibold text-stone-500 dark:text-stone-400">{{ seccion.titulo }}</h2>

        <div
          class="rounded-2xl bg-white dark:bg-stone-800 overflow-hidden divide-y divide-stone-100 dark:divide-stone-700/70 shadow-[0_1px_2px_rgba(28,27,26,0.05),0_6px_20px_-12px_rgba(28,27,26,0.18)]"
        >
          <article *ngFor="let tutorial of seccion.tutoriales; trackBy: trackById" [id]="'tutorial-' + tutorial.id" class="scroll-mt-16 scroll-mb-28">
            <button
              type="button"
              (click)="alternar(tutorial.id)"
              class="fila w-full flex items-center gap-3 px-4 py-3.5 text-left"
              [attr.aria-expanded]="abierto() === tutorial.id"
              [attr.aria-controls]="'pasos-' + tutorial.id"
            >
              <span class="w-9 h-9 rounded-[10px] bg-primary-50 text-primary-600 dark:bg-primary-900/35 dark:text-primary-300 flex items-center justify-center shrink-0">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" class="w-5 h-5" [innerHTML]="tutorial.icono"></svg>
              </span>
              <span class="min-w-0 flex-1">
                <span class="block text-[15px] font-semibold leading-snug text-carbon dark:text-cream">{{ tutorial.titulo }}</span>
                <span class="block mt-0.5 text-[13px] leading-snug text-stone-500 dark:text-stone-400">{{ tutorial.resumen }}</span>
              </span>
              <span class="text-[12px] tabular-nums text-stone-400 dark:text-stone-500 shrink-0">{{ tutorial.pasos.length }} pasos</span>
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="2"
                stroke-linecap="round"
                stroke-linejoin="round"
                class="chevron w-4 h-4 text-stone-400 shrink-0"
                [class.girado]="abierto() === tutorial.id"
                aria-hidden="true"
              >
                <path d="M6 9l6 6 6-6" />
              </svg>
            </button>

            <div
              class="panel"
              [class.abierto]="abierto() === tutorial.id"
              [id]="'pasos-' + tutorial.id"
              [attr.inert]="abierto() === tutorial.id ? null : ''"
            >
              <div class="panel-contenido">
                <div class="panel-interior px-4 pt-1 pb-4">
                  <ol>
                    <li *ngFor="let paso of tutorial.pasos; let i = index; let ultimo = last" class="relative flex gap-3" [ngClass]="{ 'pb-3.5': !ultimo }">
                      <span *ngIf="!ultimo" class="absolute left-[11.5px] top-7 bottom-1 w-px bg-stone-200 dark:bg-stone-600" aria-hidden="true"></span>
                      <span class="relative w-6 h-6 rounded-full border border-stone-300 dark:border-stone-600 bg-white dark:bg-stone-800 text-[12px] font-semibold tabular-nums text-stone-500 dark:text-stone-300 flex items-center justify-center shrink-0">{{ i + 1 }}</span>
                      <p class="pt-0.5 text-[14px] leading-relaxed text-stone-700 dark:text-stone-200 [text-wrap:pretty]"><ng-container *ngFor="let fragmento of paso"><span *ngIf="fragmento.esEtiqueta; else textoComun" class="font-semibold text-carbon dark:text-cream bg-stone-100 dark:bg-stone-700/80 rounded-md px-1.5 py-px [box-decoration-break:clone] [-webkit-box-decoration-break:clone]">{{ fragmento.texto }}</span><ng-template #textoComun>{{ fragmento.texto }}</ng-template></ng-container></p>
                    </li>
                  </ol>

                  <a
                    *ngIf="tutorial.ruta"
                    [routerLink]="tutorial.ruta"
                    class="boton mt-4 flex items-center justify-center gap-1.5 w-full rounded-xl py-3 text-[14px] font-semibold bg-primary-50 text-primary-700 hover:bg-primary-100 dark:bg-primary-900/35 dark:text-primary-200 dark:hover:bg-primary-900/50"
                  >
                    {{ tutorial.textoAccion }}
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="w-4 h-4"><path d="M9 18l6-6-6-6" /></svg>
                  </a>
                </div>
              </div>
            </div>
          </article>
        </div>
      </section>
    </div>
  `,
})
export class TutorialesComponent {
  private localStock = inject(LocalStockService);
  private funciones = inject(FuncionesService);
  private sanitizer = inject(DomSanitizer);

  abierto = signal<string | null>(null);

  readonly iconoDestacado = this.sanitizer.bypassSecurityTrustHtml(ICONOS.cargar);

  private tutoriales = computed<Tutorial[]>(() => {
    const horas = this.localStock.horasLimiteEdicion;
    const lista: Tutorial[] = [
      {
        id: ID_DESTACADO,
        seccion: 'basico',
        icono: ICONOS.cargar,
        titulo: 'Cargar un stock nuevo',
        resumen: 'El conteo, de principio a fin',
        ruta: '/inicio',
        textoAccion: 'Ir a Inicio',
        pasos: [
          'En Inicio, la tarjeta oscura dice qué stock toca hoy (sale del calendario de Alertas). Tocá "Cargar stock" y arrancás directo con ese.',
          'Si hoy tenés que hacer otro, tocá "Elegir otro tipo de stock": General (todos los insumos), una categoría o un stock personalizado. Después confirmá la sucursal y el encargado, y tocá "Continuar".',
          'Tocá cada insumo para cargar lo cerrado (cajas, bolsas, packs) y lo suelto. Si tiene el ícono ⓘ, tocalo: explica cómo se cuenta ese insumo.',
          'Usá el buscador para encontrar un insumo rápido: no importa el orden de las palabras ni las mayúsculas.',
          'Si de un insumo no queda nada, tocá "No hay": así queda claro que se contó y no que faltó cargarlo.',
          'Tocá "Revisar stock": la app marca posibles errores de carga (por ejemplo, 50 donde iba 0,50) con un botón para corregirlos. Después tocá "Finalizar stock".',
        ],
      },
      {
        id: 'corregir-stock',
        seccion: 'basico',
        icono: ICONOS.corregir,
        titulo: 'Corregir un stock',
        resumen: `Hasta ${horas} horas después de finalizarlo`,
        ruta: '/escaner',
        textoAccion: 'Ir a Mis stocks',
        pasos: [
          'En Inicio, tocá "Corregir un stock" (aparece mientras haya alguno que todavía se pueda corregir) y bajá hasta "Mis stocks".',
          'Tocá "Editar" en el stock que querés corregir.',
          'Cambiá las cantidades que haga falta y tocá "Guardar cambios".',
          `Solo se puede corregir hasta ${horas} horas después de finalizarlo; pasado ese tiempo queda de solo lectura.`,
        ],
      },
      {
        id: 'historial',
        seccion: 'basico',
        icono: ICONOS.historial,
        titulo: 'Historial y Excel',
        resumen: 'Buscar, compartir y exportar',
        ruta: '/dashboard',
        textoAccion: 'Ir a Historial',
        pasos: [
          'Tocá "Historial" en la barra de abajo.',
          'Buscá por sucursal, encargado o tipo, o filtrá por fecha con "Desde" y "Hasta".',
          'Tocá un stock para ver el detalle de cada insumo.',
          'Para mandar varios juntos, marcá las casillas y tocá "Exportar seleccionados": se arma un solo Excel.',
          'Para compartir o eliminar uno solo, tocá los tres puntitos (⋮) o mantenelo apretado.',
          '"Importar Excel" sirve para sumar stocks que te mandaron desde otro teléfono.',
        ],
      },
      {
        id: 'catalogo',
        seccion: 'configurar',
        icono: ICONOS.catalogo,
        titulo: 'Cambiar el catálogo',
        resumen: 'Sumar, sacar o corregir insumos',
        ruta: '/configuracion/catalogo',
        textoAccion: 'Ir a Catálogo',
        pasos: [
          'Entrá a Ajustes → "Catálogo de insumos".',
          'Tocá "Descargar catálogo actual" para tener el Excel con la lista de hoy.',
          'Editalo en la compu o en el celular: sumá, borrá o corregí filas. No cambies los nombres de las columnas.',
          'Volvé a la app, tocá "Importar catálogo (Excel/CSV)" y elegí el archivo.',
          'Revisá la vista previa (nuevos, modificados y advertencias) y tocá "Aplicar".',
          'Si algo salió mal, "Restablecer al catálogo de fábrica" vuelve a la lista original.',
        ],
      },
      {
        id: 'personalizados',
        seccion: 'configurar',
        icono: ICONOS.personalizados,
        titulo: 'Stocks personalizados',
        resumen: 'Solo los insumos que elijas',
        ruta: '/configuracion/personalizados',
        textoAccion: 'Ir a Stocks personalizados',
        pasos: [
          'Entrá a Ajustes → "Stocks personalizados".',
          'Tocá "+ Nuevo stock personalizado".',
          'Ponele un nombre (ej. Stock LDT jueves) y marcá los insumos que querés incluir. Usá el buscador para encontrarlos rápido.',
          'Tocá "Guardar". Va a aparecer como opción al iniciar un stock.',
        ],
      },
      {
        id: 'alertas',
        seccion: 'configurar',
        icono: ICONOS.alertas,
        titulo: 'Recordatorios',
        resumen: 'Que la app te avise cuándo contar',
        ruta: '/configuracion/alertas',
        textoAccion: 'Ir a Alertas',
        pasos: [
          'Entrá a Ajustes → "Alertas y calendario".',
          'En "Calendario de stocks" elegí qué tipo de stock toca cada día: la app lo va a sugerir al iniciar.',
          'En "Alarmas" tocá "+ Nueva alarma", elegí la hora, los días y qué stocks recordar, y tocá "Guardar".',
          'A esa hora te llega una notificación. Destildá "Activa" para pausarla sin borrarla.',
        ],
      },
      {
        id: 'modo-oscuro',
        seccion: 'configurar',
        icono: ICONOS.oscuro,
        titulo: 'Modo oscuro',
        resumen: 'Cambiar el aspecto de la app',
        ruta: '/configuracion/aspecto',
        textoAccion: 'Ir a Aspecto',
        pasos: [
          'Entrá a Ajustes → "Aspecto".',
          'Tocá "Oscuro" (o "Claro" para volver).',
          'El cambio es inmediato y queda guardado en este teléfono.',
        ],
      },
      {
        id: 'perfil',
        seccion: 'configurar',
        icono: ICONOS.perfil,
        titulo: 'Tu nombre y sucursal',
        resumen: 'Con qué datos se registran los stocks',
        ruta: '/perfil',
        textoAccion: 'Ir a Perfil',
        pasos: [
          'Sin usuario: tocá el botón de abajo, editá "Tu nombre" o "Sucursal" y tocá "Guardar y comenzar".',
          'Con usuario, el nombre y la sucursal salen de tu cuenta: los ves en Ajustes, arriba de todo. Si sos administrador, desde ahí elegís en qué sucursal cargás.',
          'Los stocks nuevos se registran con esos datos; los que ya estaban no cambian.',
        ],
      },
      {
        id: 'backup',
        seccion: 'seguridad',
        icono: ICONOS.backup,
        titulo: 'Backup del teléfono',
        resumen: 'Para no perder nada',
        ruta: '/configuracion/backup',
        textoAccion: 'Ir a Backup',
        pasos: [
          'Entrá a Ajustes → "Backup completo".',
          'Tocá "Exportar backup" y guardá el archivo en un lugar seguro (Drive, WhatsApp, mail).',
          'El backup incluye perfil, stocks, catálogo, calendario, stocks personalizados y alarmas.',
          'Para recuperarlo (otro teléfono o después de reinstalar), tocá "Restaurar backup" y elegí ese archivo. Ojo: reemplaza lo que haya en el teléfono.',
        ],
      },
      {
        id: 'gestos',
        seccion: 'seguridad',
        icono: ICONOS.gestos,
        titulo: 'Atajos y gestos',
        resumen: 'Moverte más rápido',
        pasos: [
          'Deslizá el dedo hacia los costados para pasar entre Inicio, Historial y Ajustes.',
          'Mientras estás cargando un stock el deslizamiento se desactiva, y si querés salir la app te pregunta antes, para no perder lo cargado sin querer.',
          'La campanita de Inicio abre los avisos de pedidos; el número rojo indica cuántos hay sin ver.',
          'Mantené apretado un stock en "Historial" o en "Mis stocks" para compartirlo o eliminarlo.',
          'Usá la flecha de arriba a la izquierda para volver a la pantalla anterior.',
        ],
      },
    ];

    if (this.funciones.estaActiva('stock-en-vivo')) {
      lista.push({
        id: 'stock-en-vivo',
        seccion: 'adicionales',
        icono: ICONOS.enVivo,
        titulo: 'Stock en vivo',
        resumen: 'Entradas, consumos y desperdicios',
        ruta: '/stock-en-vivo',
        textoAccion: 'Ir a Stock en vivo',
        pasos: [
          'En Inicio, tocá la tarjeta "Stock en vivo".',
          'Elegí un stock del historial como punto de partida.',
          'Tocá un insumo y cargá una Entrada, un Consumo o un Desperdicio con su cantidad.',
          'El total se actualiza al instante y queda registrado en "Movimientos recientes".',
          'Al terminar, tocá "Finalizar stock", revisá el resumen y tocá "Guardar en historial": queda marcado como ⚡ En vivo.',
        ],
      });
    }

    return lista;
  });

  secciones = computed(() => {
    const orden: Seccion[] = ['basico', 'configurar', 'seguridad', 'adicionales'];
    return orden
      .map((seccion) => ({
        titulo: TITULOS_SECCION[seccion],
        tutoriales: this.tutoriales()
          .filter((t) => t.seccion === seccion)
          .map((t) => this.aVista(t)),
      }))
      .filter((s) => s.tutoriales.length);
  });

  pasosDestacado = computed(() => this.tutoriales().find((t) => t.id === ID_DESTACADO)?.pasos.length ?? 0);

  alternar(id: string): void {
    const abriendo = this.abierto() !== id;
    this.abierto.set(abriendo ? id : null);
    if (abriendo) this.mostrar(id, 'nearest');
  }

  empezar(): void {
    this.abierto.set(ID_DESTACADO);
    this.mostrar(ID_DESTACADO, 'start');
  }

  trackById(_: number, tutorial: TutorialVista): string {
    return tutorial.id;
  }

  /** Después del despliegue, si la guía quedó fuera de pantalla, la trae a la vista. */
  private mostrar(id: string, bloque: ScrollLogicalPosition): void {
    const reducir = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    setTimeout(() => {
      document.getElementById(`tutorial-${id}`)?.scrollIntoView({ block: bloque, behavior: reducir ? 'auto' : 'smooth' });
    }, reducir ? 0 : 280);
  }

  private aVista(tutorial: Tutorial): TutorialVista {
    return {
      ...tutorial,
      icono: this.sanitizer.bypassSecurityTrustHtml(tutorial.icono),
      // Lo que va entre comillas es el nombre de un botón o pantalla: se muestra como etiqueta.
      pasos: tutorial.pasos.map((paso) =>
        paso
          .split(/"([^"]+)"/)
          .map((texto, i) => ({ texto, esEtiqueta: i % 2 === 1 }))
          .filter((f) => f.texto),
      ),
    };
  }
}
