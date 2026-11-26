import { ChangeDetectionStrategy, Component, computed, DestroyRef, effect, inject, OnDestroy, OnInit, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, ParamMap, RouterLink } from '@angular/router';
import { ZXingScannerModule } from '@zxing/ngx-scanner';
import { BarcodeFormat } from '@zxing/library';
import { LocalStockService } from '../../core/services/local-stock.service';
import { ExcelExportService } from '../../core/services/excel-export.service';
import { DialogoService } from '../../core/services/dialogo.service';
import { SincronizacionService } from '../../core/services/sincronizacion.service';
import { formatearFechaHora } from '../../shared/fechas';
import { TransicionService } from '../../core/services/transicion.service';
import { VistaCatalogoService } from '../../core/services/vista-catalogo.service';
import {
  AvisoIgnorado,
  calcularTotalItem,
  esSueltoEnFraccion,
  esSueltoEnGramos,
  esUnidadGramos,
  esSueltoEnKg,
  formatearCantidad,
  ItemStock,
  nombreVisible,
  Stock,
  TIPO_GENERAL,
} from '../../core/models/producto.model';
import { CantidadPipe } from '../../shared/pipes/cantidad.pipe';
import { FuncionesService } from '../../core/services/funciones.service';
import { AvisoChequeo, chequearItem, chequearStock, claveAviso, describirCarga, leerGramos, SugerenciaChequeo } from '../../core/chequeo/chequeo-stock';
import { coincideBusqueda } from '../../shared/busqueda';
import { LongPressDirective } from '../../shared/directives/long-press.directive';
import { MenuAccionesStockComponent } from '../../shared/components/menu-acciones-stock/menu-acciones-stock.component';

type Paso = 'inicio' | 'tipo' | 'sucursal' | 'insumos' | 'revision';

@Component({
  selector: 'app-scanner',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CommonModule, FormsModule, RouterLink, ZXingScannerModule, LongPressDirective, MenuAccionesStockComponent, CantidadPipe],
  styles: `
    .boton-aviso {
      font-size: 12px;
      font-weight: 600;
      padding: 0.3rem 0.65rem;
      border-radius: 0.5rem;
      border: 1px solid #ddd7cb;
      color: #1c1b1a;
      background: #fff;
      -webkit-tap-highlight-color: transparent;
      transition: transform 140ms ease-out;
    }
    .boton-aviso:active { transform: scale(0.97); }
    :host-context(.dark) .boton-aviso {
      border-color: #57534e;
      color: #faf7f2;
      background: #292524;
    }
    @media (prefers-reduced-motion: reduce) {
      .boton-aviso:active { transform: none; }
    }
  `,
  template: `
    <!-- Notificación al finalizar/guardar un stock -->
    <div
      *ngIf="toastMensaje()"
      class="fixed left-1/2 -translate-x-1/2 z-40 bg-sage-600 text-white text-sm font-semibold px-4 py-2.5 rounded-full shadow-lg flex items-center gap-2"
      style="top: max(0.75rem, env(safe-area-inset-top));"
    >
      <span>✓</span>
      <span>{{ toastMensaje() }}</span>
    </div>

    <div class="max-w-md mx-auto px-4 py-4 pb-28">
      <!-- Paso 0: pantalla de inicio -->
      <div *ngIf="paso() === 'inicio'" class="bg-white dark:bg-stone-800 rounded-2xl shadow p-6 mb-6 text-center">
        <h1 class="text-xl font-bold text-carbon dark:text-cream mb-1">Nuevo stock</h1>
        <ng-container *ngIf="hayCatalogo; else sinCatalogo">
          <p class="text-sm text-stone-500 dark:text-stone-400 mb-5">Contamos el stock paso a paso: tipo, sucursal e insumos.</p>
          <button
            type="button"
            (click)="iniciarStock()"
            class="w-full bg-primary-600 hover:bg-primary-700 text-white font-semibold py-3.5 rounded-lg transition-colors"
          >
            Iniciar stock
          </button>
        </ng-container>
        <ng-template #sinCatalogo>
          <p class="text-sm text-stone-500 dark:text-stone-400 mb-5">
            Todavía no hay insumos para contar. Primero cargá el catálogo desde Ajustes.
          </p>
          <a
            routerLink="/configuracion/catalogo"
            class="block w-full bg-primary-600 hover:bg-primary-700 text-white font-semibold py-3.5 rounded-lg transition-colors"
          >
            Ir a Catálogo
          </a>
        </ng-template>
      </div>

      <!-- Paso 1: elegir tipo de stock -->
      <div *ngIf="paso() === 'tipo'" class="bg-white dark:bg-stone-800 rounded-2xl shadow p-5 mb-6">
        <p class="text-xs text-stone-500 dark:text-stone-400 font-semibold mb-1">Paso 1 de 3</p>
        <h1 class="text-xl font-bold text-carbon dark:text-cream mb-1">¿Qué stock vas a hacer?</h1>
        <p class="text-sm text-stone-500 dark:text-stone-400 mb-4" *ngIf="tipoSugerido !== TIPO_GENERAL">
          Según el calendario, hoy corresponde <strong>{{ tipoSugerido }}</strong>.
        </p>

        <div class="grid grid-cols-1 gap-2">
          <button
            *ngFor="let tipo of tiposDisponibles()"
            type="button"
            (click)="elegirTipo(tipo)"
            class="w-full text-left px-4 py-3 rounded-lg border flex items-center justify-between transition-colors"
            [class.border-primary-500]="tipo === tipoSugerido"
            [class.bg-primary-50]="tipo === tipoSugerido"
            [class.dark:bg-primary-900]="tipo === tipoSugerido"
            [class.border-stone-300]="tipo !== tipoSugerido"
            [class.dark:border-stone-600]="tipo !== tipoSugerido"
            [class.hover:bg-stone-100]="tipo !== tipoSugerido"
            [class.dark:hover:bg-stone-700]="tipo !== tipoSugerido"
          >
            <span class="font-medium text-carbon dark:text-cream">{{ tipo }}</span>
            <span *ngIf="tipo === tipoSugerido" class="text-xs text-primary-600 dark:text-primary-400 font-semibold">Sugerido hoy</span>
          </button>
        </div>
      </div>

      <!-- Paso 2: confirmar sucursal -->
      <div *ngIf="paso() === 'sucursal'" class="bg-white dark:bg-stone-800 rounded-2xl shadow p-5 mb-6">
        <p class="text-xs text-stone-500 dark:text-stone-400 font-semibold mb-1">Paso 2 de 3</p>
        <h1 class="text-xl font-bold text-carbon dark:text-cream mb-4">Confirmá la sucursal</h1>

        <div class="bg-stone-100 dark:bg-stone-700 rounded-lg p-4 mb-2">
          <p class="text-xs text-stone-500 dark:text-stone-400 uppercase tracking-wide">Sucursal</p>
          <p class="font-display font-extrabold text-carbon dark:text-cream text-lg">{{ localStock.obtenerPerfil()?.sucursal }}</p>
          <p class="text-xs text-stone-500 dark:text-stone-400 uppercase tracking-wide mt-3">Encargado</p>
          <p class="font-medium text-carbon dark:text-cream">{{ localStock.obtenerPerfil()?.nombre }}</p>
        </div>
        <a routerLink="/perfil" class="text-xs text-primary-600 dark:text-primary-400 underline">Cambiar datos</a>

        <button
          type="button"
          (click)="confirmarSucursal()"
          class="w-full bg-primary-600 hover:bg-primary-700 text-white font-semibold py-3 rounded-lg transition-colors mt-4"
        >
          Continuar
        </button>
      </div>

      <div *ngIf="paso() === 'insumos' || edicionStockId()">
        <p class="text-xs text-stone-500 dark:text-stone-400 font-semibold mb-1" *ngIf="!edicionStockId()">Paso 3 de 3</p>
        <div class="flex items-center justify-between mb-1">
          <h1 class="text-xl font-bold text-carbon dark:text-cream">{{ edicionStockId() ? 'Editar stock' : 'Nuevo stock' }}</h1>
          <span
            *ngIf="vista.activa() && !edicionStockId()"
            class="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-primary-50 text-primary-700 dark:bg-primary-900/40 dark:text-primary-300"
            title="Estás contando con tu vista de prueba (Ajustes → Catálogo)"
          >Vista de prueba</span>
        </div>

        <p class="text-sm text-stone-500 dark:text-stone-400 mb-3" *ngIf="!edicionStockId()">
          {{ tipoSeleccionado() }}
          <button type="button" (click)="cambiarTipo()" class="text-primary-600 dark:text-primary-400 underline text-xs ml-1">cambiar</button>
        </p>

        <!-- Lector de camara -->
        <div *ngIf="scannerActivo()" class="rounded-2xl overflow-hidden shadow-lg bg-black relative mb-3">
          <zxing-scanner
            [formats]="formatosSoportados"
            [device]="camaraTrasera()"
            (camerasFound)="onCamarasEncontradas($event)"
            (scanSuccess)="onCodigoEscaneado($event)"
            class="block w-full aspect-square"
          ></zxing-scanner>
          <div class="absolute inset-0 pointer-events-none border-[3px] border-primary-500/70 m-8 rounded-xl"></div>
        </div>

        <p *ngIf="mensajeEscaneo()" class="text-sm mb-3" [class.text-amber-600]="!ultimoEscaneoOk()" [class.text-sage-600]="ultimoEscaneoOk()">
          {{ mensajeEscaneo() }}
        </p>

        <!-- Progreso del conteo, siempre visible arriba de la lista -->
        <div class="sticky top-0 z-10 bg-cream/95 dark:bg-stone-900/95 backdrop-blur -mx-4 px-4 py-2 mb-1">
          <div class="bg-carbon rounded-2xl px-4 py-3">
            <div class="flex items-baseline justify-between mb-2">
              <span class="font-display font-extrabold text-2xl text-cream">
                {{ cantidadCargados() }}<span class="text-base font-sans font-normal text-stone-400">/{{ items().length }}</span>
              </span>
              <span class="text-[11px] text-stone-400">insumos cargados</span>
            </div>
            <div class="h-2.5 bg-white/10 rounded-full overflow-hidden">
              <div class="h-full bg-primary-600 rounded-full transition-all" [style.width.%]="porcentajeCargado()"></div>
            </div>
          </div>
        </div>

        <!-- Buscador manual, util mientras no todos los insumos tienen codigo de barras cargado -->
        <input
          type="text"
          [ngModel]="busqueda()"
          (ngModelChange)="busqueda.set($event)"
          placeholder="Buscar insumo por nombre..."
          class="w-full rounded-lg border border-stone-400 dark:border-stone-600 dark:bg-stone-800 dark:text-cream px-3 py-2 mb-3 mt-2 focus:outline-none focus:ring-2 focus:ring-primary-500"
        />

        <!-- Checklist con todos los insumos del tipo elegido: cada fila abre un panel de carga -->
        <div class="space-y-2 mb-6">
          <button
            *ngFor="let item of itemsFiltrados(); trackBy: trackByProductoId"
            type="button"
            [id]="'item-' + item.producto_id"
            (click)="abrirEditor(item)"
            class="w-full bg-white dark:bg-stone-800 rounded-xl shadow-sm p-3 flex items-center justify-between gap-3 transition-shadow text-left"
            [class.ring-2]="item.producto_id === resaltadoId()"
            [class.ring-primary-500]="item.producto_id === resaltadoId()"
          >
            <div class="min-w-0 flex items-center gap-2">
              <span
                class="w-5 h-5 rounded-full shrink-0 flex items-center justify-center text-[10px]"
                [class.bg-sage-600]="tieneCarga(item)"
                [class.text-cream]="tieneCarga(item)"
                [class.bg-stone-300]="!tieneCarga(item)"
                [class.dark:bg-stone-600]="!tieneCarga(item)"
                [class.text-stone-500]="!tieneCarga(item)"
              >
                {{ tieneCarga(item) ? '✓' : '' }}
              </span>
              <div class="min-w-0">
                <div class="flex items-center gap-1.5 min-w-0">
                  <p class="font-medium text-carbon dark:text-cream truncate">{{ nombreVisible(item) }}</p>
                  <!-- Aclaración cargada en el catálogo (columna Informacion). Es un span y no un
                       button porque esta fila ya es un button y no se pueden anidar. -->
                  <span
                    *ngIf="infoDe(item)"
                    role="button"
                    aria-label="Ver información del insumo"
                    (click)="$event.stopPropagation(); itemInfo.set(item)"
                    class="shrink-0 w-4 h-4 rounded-full border border-primary-600 dark:border-primary-400 text-primary-600 dark:text-primary-400 text-[10px] leading-none font-bold flex items-center justify-center cursor-pointer"
                  >
                    i
                  </span>
                </div>
                <p class="text-xs text-stone-500 dark:text-stone-400" *ngIf="item.unidad">{{ item.unidad }}</p>
              </div>
            </div>
            <span class="text-sm font-display font-extrabold shrink-0" [class.text-carbon]="tieneCarga(item)" [class.dark:text-cream]="tieneCarga(item)" [class.text-stone-400]="!tieneCarga(item)">
              {{ resumenItem(item) }}
            </span>
          </button>

          <p *ngIf="itemsFiltrados().length === 0" class="text-sm text-stone-500 dark:text-stone-400 text-center py-4">
            {{ items().length ? 'Ningún insumo coincide con la búsqueda.' : 'Este stock no tiene insumos visibles en el catálogo.' }}
          </p>
        </div>

        <p *ngIf="mensajeError()" class="text-sm text-red-600 dark:text-red-400 mb-4 text-center">{{ mensajeError() }}</p>
      </div>

      <!-- Revisión final antes de guardar (solo para stocks nuevos, no ediciones) -->
      <div *ngIf="paso() === 'revision'" class="bg-white dark:bg-stone-800 rounded-2xl shadow p-5 mb-6">
        <h1 class="text-xl font-bold text-carbon dark:text-cream mb-1">Revisá antes de finalizar</h1>
        <p class="text-sm text-stone-500 dark:text-stone-400 mb-4">{{ tipoSeleccionado() }} · {{ localStock.obtenerPerfil()?.sucursal }}</p>

        <div class="bg-carbon rounded-2xl px-4 py-3 mb-4">
          <div class="flex items-baseline justify-between mb-2">
            <span class="font-display font-extrabold text-2xl text-cream">
              {{ cantidadCargados() }}<span class="text-base font-sans font-normal text-stone-400">/{{ items().length }}</span>
            </span>
            <span class="text-[11px] text-stone-400">insumos cargados</span>
          </div>
          <div class="h-2.5 bg-white/10 rounded-full overflow-hidden">
            <div class="h-full bg-primary-600 rounded-full transition-all" [style.width.%]="porcentajeCargado()"></div>
          </div>
        </div>

        <!-- Chequeo: errores de carga probables y cosas fuera de lo normal. Nunca bloquea finalizar. -->
        <section class="rounded-xl border border-stone-200 dark:border-stone-700 overflow-hidden">
          <div class="flex items-center gap-2 px-3.5 py-3 border-b border-stone-200 dark:border-stone-700">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="w-[18px] h-[18px] text-stone-500 dark:text-stone-400" aria-hidden="true">
              <path d="M12 3l8 4v5c0 5-3.5 8.5-8 9-4.5-.5-8-4-8-9V7l8-4z" /><path d="M9 12l2 2 4-4" />
            </svg>
            <h2 class="font-sans text-sm font-semibold text-carbon dark:text-cream">Chequeo del stock</h2>
            <span
              class="ml-auto text-xs font-medium"
              [ngClass]="cantidadAvisos() ? 'text-stone-500 dark:text-stone-400' : 'text-sage-600 dark:text-sage-500'"
            >
              {{ cantidadAvisos() ? cantidadAvisos() + (cantidadAvisos() === 1 ? ' aviso' : ' avisos') : 'Todo en orden' }}
            </span>
          </div>

          <p *ngIf="!cantidadAvisos()" class="px-3.5 py-3 text-sm text-stone-500 dark:text-stone-400">
            No encontramos errores de carga{{ chequeo().avisos.length ? ' pendientes' : '' }}.
          </p>

          <ng-container *ngIf="erroresPendientes().length">
            <p class="px-3.5 pt-3 pb-1 text-xs font-semibold text-red-600 dark:text-red-400">Probable error de carga</p>
            <div *ngFor="let aviso of erroresPendientes(); let primero = first" class="flex gap-2.5 px-3.5 py-2.5 border-stone-100 dark:border-stone-700/70" [class.border-t]="!primero">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="w-[18px] h-[18px] mt-0.5 shrink-0 text-red-600 dark:text-red-400" aria-hidden="true">
                <circle cx="12" cy="12" r="9" /><path d="M12 8v4M12 16h.01" />
              </svg>
              <ng-container *ngTemplateOutlet="cuerpoAviso; context: { $implicit: aviso }"></ng-container>
            </div>
          </ng-container>

          <ng-container *ngIf="atipicosPendientes().length || chequeo().sinCargar.length">
            <p class="px-3.5 pt-3 pb-1 text-xs font-semibold text-amber-600 dark:text-amber-400">Fuera de lo normal</p>
            <div *ngFor="let aviso of atipicosPendientes(); let primero = first" class="flex gap-2.5 px-3.5 py-2.5 border-stone-100 dark:border-stone-700/70" [class.border-t]="!primero">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="w-[18px] h-[18px] mt-0.5 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true">
                <path d="M3 17l6-6 4 4 8-8" /><path d="M14 7h7v7" />
              </svg>
              <ng-container *ngTemplateOutlet="cuerpoAviso; context: { $implicit: aviso }"></ng-container>
            </div>

            <div *ngIf="chequeo().sinCargar.length" class="flex gap-2.5 px-3.5 py-2.5 border-stone-100 dark:border-stone-700/70" [class.border-t]="atipicosPendientes().length">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-dasharray="3 3" class="w-[18px] h-[18px] mt-0.5 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true">
                <circle cx="12" cy="12" r="9" />
              </svg>
              <div class="min-w-0 flex-1">
                <p class="text-sm font-semibold text-carbon dark:text-cream">
                  {{ chequeo().sinCargar.length }} {{ chequeo().sinCargar.length === 1 ? 'insumo sin cargar' : 'insumos sin cargar' }}
                </p>
                <p class="text-[13px] text-stone-500 dark:text-stone-400 mt-0.5">{{ nombresSinCargar() }}. ¿No hay, o faltó cargarlos?</p>
                <div class="flex flex-wrap gap-2 mt-2">
                  <button type="button" (click)="cargarPrimeroSinCargar()" class="boton-aviso">Cargar ahora</button>
                  <button type="button" (click)="marcarSinCargarComoNoHay()" class="boton-aviso">Marcar "No hay"</button>
                </div>
              </div>
            </div>
          </ng-container>
        </section>

        <ng-template #cuerpoAviso let-aviso>
          <div class="min-w-0 flex-1">
            <p class="text-sm font-semibold text-carbon dark:text-cream">{{ describirCarga(itemDe(aviso)!) }}</p>
            <p class="text-[13px] text-stone-500 dark:text-stone-400 mt-0.5">{{ aviso.mensaje }}</p>
            <div class="flex flex-wrap gap-2 mt-2">
              <button *ngIf="aviso.sugerencia; else botonCorregir" type="button" (click)="aplicarSugerencia(aviso)" class="boton-aviso">
                {{ aviso.sugerencia.texto }}
              </button>
              <ng-template #botonCorregir>
                <button type="button" (click)="corregir(aviso)" class="boton-aviso">Corregir</button>
              </ng-template>
              <button type="button" (click)="ignorar(aviso)" class="boton-aviso">Está bien así</button>
            </div>
          </div>
        </ng-template>
      </div>

      <!-- Mis stocks: cada uno editable solo dentro de la ventana de edición (ver HORAS_LIMITE_EDICION) -->
      <section>
        <h2 class="text-lg font-bold text-carbon dark:text-cream mb-2">Mis stocks</h2>
        <p class="text-xs text-stone-500 dark:text-stone-400 mb-3">
          Podés corregir un stock hasta {{ localStock.horasLimiteEdicion }} horas después de finalizarlo. Mantenelo apretado para
          compartirlo o eliminarlo.
        </p>

        <div
          *ngFor="let stock of misStocks(); trackBy: trackByStockId"
          (appLongPress)="menuAbiertoId.set(stock.id)"
          class="relative bg-white dark:bg-stone-800 rounded-xl shadow-sm p-4 mb-2"
        >
          <div class="flex items-center justify-between gap-2">
            <div class="min-w-0">
              <p class="font-medium text-carbon dark:text-cream">{{ stock.fecha_hora | date: 'dd/MM/yy HH:mm' }} · {{ stock.tipo || tipoGeneralTexto }}</p>
              <p class="text-xs text-stone-500 dark:text-stone-400">{{ contarCargados(stock) }} de {{ stock.items.length }} insumos cargados</p>
            </div>

            <div class="flex items-center gap-3 shrink-0">
              <button (click)="exportarStock(stock)" [disabled]="exportando() === stock.id" class="text-sage-600 dark:text-sage-500 text-sm underline disabled:opacity-50">
                {{ exportando() === stock.id ? 'Exportando...' : 'Excel' }}
              </button>
              <button *ngIf="localStock.puedeEditar(stock)" (click)="editarStockExistente(stock)" class="text-primary-600 dark:text-primary-400 text-sm underline">
                Editar
              </button>
              <span *ngIf="!localStock.puedeEditar(stock)" class="text-xs text-stone-400">Bloqueado</span>
            </div>
          </div>

          <app-menu-acciones-stock
            *ngIf="menuAbiertoId() === stock.id"
            (compartir)="exportarStock(stock); menuAbiertoId.set(null)"
            (eliminar)="eliminarStockConDobleConfirmacion(stock)"
          ></app-menu-acciones-stock>
        </div>

        <p *ngIf="misStocks().length === 0" class="text-sm text-stone-500 dark:text-stone-400">Todavía no finalizaste ningún stock.</p>
      </section>
    </div>

    <!-- Fondo invisible para cerrar el menú de compartir/eliminar al tocar afuera -->
    <div *ngIf="menuAbiertoId()" class="fixed inset-0 z-[5]" (click)="menuAbiertoId.set(null)"></div>

    <!-- Barra fija de acciones: siempre accesible sin scrollear los 35 insumos.
         z-30 (por encima de la navbar, z-20): al estar las dos "fixed bottom-0"
         se solapan en el mismo lugar de la pantalla, y sin esto la navbar (opaca)
         terminaba tapando por completo estos botones — incluido "Finalizar stock". -->
    <div
      *ngIf="edicionStockId() || paso() === 'insumos' || paso() === 'revision'"
      class="fixed bottom-0 inset-x-0 bg-white dark:bg-stone-800 border-t border-stone-300 dark:border-stone-700 px-4 py-3 flex gap-2 z-30"
      style="padding-bottom: max(0.75rem, env(safe-area-inset-bottom));"
    >
      <div class="max-w-md mx-auto flex gap-2 w-full">
        <ng-container *ngIf="edicionStockId()">
          <button (click)="cancelarEdicion()" class="flex-1 py-3 rounded-lg bg-stone-200 dark:bg-stone-700 text-carbon dark:text-cream font-medium">Cancelar</button>
          <button (click)="finalizarStock()" [disabled]="guardandoStock()" class="flex-1 py-3 rounded-lg bg-primary-600 text-white font-semibold disabled:opacity-60">
            Guardar cambios
          </button>
        </ng-container>

        <ng-container *ngIf="!edicionStockId() && paso() === 'insumos'">
          <button (click)="cancelarStockNuevo()" class="flex-1 py-3 rounded-lg bg-stone-200 dark:bg-stone-700 text-carbon dark:text-cream font-medium">Cancelar</button>
          <button (click)="irARevision()" class="flex-1 py-3 rounded-lg bg-primary-600 text-white font-semibold">Revisar stock</button>
        </ng-container>

        <ng-container *ngIf="!edicionStockId() && paso() === 'revision'">
          <button (click)="volverAInsumos()" class="flex-1 py-3 rounded-lg bg-stone-200 dark:bg-stone-700 text-carbon dark:text-cream font-medium">Volver</button>
          <button (click)="finalizarStock()" [disabled]="guardandoStock()" class="flex-[1.4] py-3 rounded-lg bg-primary-600 text-white font-semibold disabled:opacity-60">
            {{ cantidadAvisos() ? 'Finalizar igual (' + cantidadAvisos() + ')' : 'Finalizar stock' }}
          </button>
        </ng-container>
      </div>
    </div>

    <!-- Panel interactivo de carga por insumo: z-30 (por encima de la navbar, z-20) para que la tape -->
    <div *ngIf="itemEditando() as item" class="fixed inset-0 bg-black/40 flex items-end sm:items-center justify-center z-30" (click)="cerrarEditor()">
      <div
        class="bg-white dark:bg-stone-800 rounded-t-2xl sm:rounded-2xl shadow-lg w-full sm:max-w-sm p-5"
        style="padding-bottom: max(1.25rem, env(safe-area-inset-bottom));"
        (click)="$event.stopPropagation()"
      >
        <p class="text-xs uppercase text-stone-500 dark:text-stone-400 font-medium" *ngIf="item.unidad">{{ item.unidad }}</p>
        <div class="flex items-center gap-2 mb-4">
          <h3 class="text-lg font-bold text-carbon dark:text-cream">{{ nombreVisible(item) }}</h3>
          <button
            *ngIf="infoDe(item)"
            type="button"
            aria-label="Ver información del insumo"
            (click)="itemInfo.set(item)"
            class="shrink-0 w-5 h-5 rounded-full border border-primary-600 dark:border-primary-400 text-primary-600 dark:text-primary-400 text-xs leading-none font-bold flex items-center justify-center"
          >
            i
          </button>
        </div>

        <div class="mb-4">
          <label class="block text-sm font-medium text-carbon dark:text-cream mb-1">
            <ng-container *ngIf="item.categoria === 'Barriles'; else labelCantidad">Barriles cerrados</ng-container>
            <ng-template #labelCantidad>Cantidad {{ item.unidad ? 'en ' + item.unidad : 'completa' }}</ng-template>
          </label>
          <input
            #primerInput
            type="number"
            inputmode="decimal"
            min="0"
            step="1"
            autofocus
            [(ngModel)]="cantidadTemp"
            class="w-full rounded-lg border border-stone-400 dark:border-stone-600 dark:bg-stone-700 dark:text-cream px-3 py-3 text-lg text-center focus:outline-none focus:ring-2 focus:ring-primary-500"
            placeholder="0"
          />
        </div>

        <div class="mb-4">
          <label class="block text-sm font-medium text-carbon dark:text-cream mb-1">
            <ng-container *ngIf="item.categoria === 'Barriles'; else labelSuelto">Barriles pinchados</ng-container>
            <ng-template #labelSuelto>Sueltos {{ esGramos(item) || esUnidadGramos(item) ? '(gramos)' : esKg(item) || item.unidad === 'KG' ? '(kg)' : esFraccion(item) ? '(fracción, ej. 0.5)' : '(unidades)' }}</ng-template>
          </label>
          <input
            *ngIf="!esGramos(item); else inputGramos"
            type="number"
            inputmode="decimal"
            min="0"
            step="0.01"
            [(ngModel)]="sueltoTemp"
            class="w-full rounded-lg border border-stone-400 dark:border-stone-600 dark:bg-stone-700 dark:text-cream px-3 py-3 text-lg text-center focus:outline-none focus:ring-2 focus:ring-primary-500"
            placeholder="0"
          />
          <!-- Gramos: texto (no number) para ver el punto/coma tal cual se tipeó; teclado solo de números. -->
          <ng-template #inputGramos>
            <input
              type="text"
              inputmode="numeric"
              pattern="[0-9]*"
              autocomplete="off"
              [ngModel]="gramosTexto()"
              (ngModelChange)="cambiarGramos($event)"
              [attr.aria-invalid]="!!lecturaGramos().problema"
              [ngClass]="lecturaGramos().problema ? 'border-primary-500 ring-2 ring-primary-500/40' : 'border-stone-400 dark:border-stone-600'"
              class="w-full rounded-lg border dark:bg-stone-700 dark:text-cream px-3 py-3 text-lg text-center focus:outline-none focus:ring-2 focus:ring-primary-500"
              placeholder="0"
            />
            <div
              *ngIf="lecturaGramos().problema as problema"
              class="mt-1.5 rounded-lg px-3 py-2.5 bg-primary-50 dark:bg-primary-900/30 border border-primary-200 dark:border-primary-800"
              role="alert"
            >
              <p class="text-xs font-semibold text-primary-700 dark:text-primary-300">{{ problema }}</p>
              <button
                *ngIf="lecturaGramos().sugerido as gramos"
                type="button"
                (click)="usarGramos(gramos)"
                class="mt-1.5 text-xs font-semibold px-2.5 py-1 rounded-md bg-white dark:bg-stone-800 text-primary-700 dark:text-primary-300 border border-primary-300 dark:border-primary-700 active:scale-[0.97] transition-transform"
              >
                Usar {{ gramos }} g
              </button>
            </div>
          </ng-template>
          <p class="text-xs text-stone-500 dark:text-stone-400 mt-1" *ngIf="!esGramos(item) && !esKg(item) && !esFraccion(item) && !esUnidadGramos(item)">Ej: 2 bolsas cerradas + lo que sobra suelto de una abierta.</p>
          <p class="text-xs text-stone-500 dark:text-stone-400 mt-1" *ngIf="esUnidadGramos(item)">
            Pesá todo y cargalo en Cantidad, en gramos y <strong>sin punto ni coma</strong>: 1 kilo y 296 g = 1296.
          </p>
          <p class="text-xs text-stone-500 dark:text-stone-400 mt-1" *ngIf="esGramos(item)">
            Pesá lo que quedó de la bolsa abierta y cargalo en gramos, <strong>sin punto ni coma</strong>: kilo y medio = 1500.
          </p>
          <p class="text-xs text-stone-500 dark:text-stone-400 mt-1" *ngIf="esKg(item)">Ej: si te sobran kilos sueltos sin embolsar, cargalos acá directo en kg.</p>
          <p class="text-xs text-stone-500 dark:text-stone-400 mt-1" *ngIf="esFraccion(item)">Lo abierto, como parte de 1: la mitad = 0.5, un cuarto = 0.25.</p>
        </div>

        <!-- Avisos en el momento: se corrigen antes de guardar -->
        <div
          *ngFor="let aviso of avisosEditor(item)"
          class="mb-3 rounded-lg px-3 py-2.5 flex gap-2.5 items-start bg-amber-50 dark:bg-amber-900/25 border border-amber-200 dark:border-amber-800/60"
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="w-4 h-4 mt-0.5 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true">
            <path d="M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z" /><path d="M12 9v4M12 17h.01" />
          </svg>
          <div class="min-w-0 flex-1">
            <p class="text-xs text-amber-800 dark:text-amber-200">{{ aviso.mensaje }}</p>
            <button
              *ngIf="aviso.sugerencia as sugerencia"
              type="button"
              (click)="aplicarSugerenciaEditor(sugerencia)"
              class="mt-1.5 text-xs font-semibold px-2.5 py-1 rounded-md bg-white dark:bg-stone-800 text-amber-800 dark:text-amber-200 border border-amber-300 dark:border-amber-700 active:scale-[0.97] transition-transform"
            >
              {{ sugerencia.texto }}
            </button>
          </div>
        </div>

        <p *ngIf="totalTemp(item) !== null" class="text-sm text-stone-500 dark:text-stone-400 mb-6 text-center">
          Total: <span class="font-semibold text-carbon dark:text-cream">{{ totalTemp(item) | cantidad }} {{ esGramos(item) || esKg(item) || esFraccion(item) ? item.unidad : '' }}</span>
        </p>

        <div class="flex gap-2">
          <button (click)="cerrarEditor()" class="flex-1 py-3 rounded-lg bg-stone-200 dark:bg-stone-700 text-carbon dark:text-cream font-medium">Cancelar</button>
          <button (click)="noHay()" class="flex-1 py-3 rounded-lg border border-stone-300 dark:border-stone-600 text-carbon dark:text-cream font-medium">No hay</button>
          <button
            (click)="guardarEditor()"
            [disabled]="esGramos(item) && !!lecturaGramos().problema"
            class="flex-1 py-3 rounded-lg bg-primary-600 text-white font-semibold disabled:opacity-50"
          >
            Guardar
          </button>
        </div>
      </div>
    </div>

    <!-- Información del insumo (columna "Informacion" del catálogo). z-40 para que
         quede por encima del panel de carga (z-30) cuando se abre desde ahí. -->
    <div
      *ngIf="itemInfo() as item"
      class="fixed inset-0 bg-black/40 flex items-center justify-center z-40 px-4"
      (click)="itemInfo.set(null)"
    >
      <div class="bg-white dark:bg-stone-800 rounded-2xl shadow-lg w-full max-w-sm p-5" (click)="$event.stopPropagation()">
        <div class="flex items-center gap-2 mb-2">
          <span class="shrink-0 w-5 h-5 rounded-full bg-primary-600 text-white text-xs leading-none font-bold flex items-center justify-center">i</span>
          <h3 class="text-base font-bold text-carbon dark:text-cream">{{ nombreVisible(item) }}</h3>
        </div>
        <p class="text-sm text-carbon dark:text-cream whitespace-pre-line mb-5">{{ infoDe(item) }}</p>
        <button type="button" (click)="itemInfo.set(null)" class="w-full py-2.5 rounded-lg bg-primary-600 text-white font-semibold">Entendido</button>
      </div>
    </div>
  `,
})
export class ScannerComponent implements OnInit, OnDestroy {
  protected localStock = inject(LocalStockService);
  private excelExportService = inject(ExcelExportService);
  private dialogo = inject(DialogoService);
  private sincronizacion = inject(SincronizacionService);
  private route = inject(ActivatedRoute);
  private destroyRef = inject(DestroyRef);
  vista = inject(VistaCatalogoService);
  private transicion = inject(TransicionService);
  private funciones = inject(FuncionesService);

  readonly formatosSoportados = [
    BarcodeFormat.EAN_13,
    BarcodeFormat.EAN_8,
    BarcodeFormat.CODE_128,
    BarcodeFormat.UPC_A,
    BarcodeFormat.UPC_E,
  ];

  scannerActivo = signal(false);
  camaras = signal<MediaDeviceInfo[]>([]);
  camaraTrasera = computed(() => this.elegirCamaraTrasera(this.camaras()));

  mensajeEscaneo = signal('');
  ultimoEscaneoOk = signal(false);
  resaltadoId = signal<string | null>(null);
  mensajeError = signal('');
  guardandoStock = signal(false);
  toastMensaje = signal('');
  private toastTimeoutId?: ReturnType<typeof setTimeout>;
  exportando = signal<string | null>(null);

  readonly TIPO_GENERAL = TIPO_GENERAL;
  readonly tipoGeneralTexto = TIPO_GENERAL;
  readonly nombreVisible = nombreVisible;
  readonly tipoSugerido = this.localStock.tipoSugeridoHoy();
  /** Si se llegó desde una alarma con más de un tipo, acota la elección a esos. */
  tiposFiltro = signal<string[] | null>(null);
  tiposDisponibles = computed(() => {
    const todos = this.localStock.obtenerTiposDeStock();
    const filtro = this.tiposFiltro();
    return filtro ? todos.filter((tipo) => filtro.includes(tipo)) : todos;
  });
  tipoSeleccionado = signal<string | null>(null);

  /** Paso del flujo guiado para un stock nuevo. Al editar, se ignora (edicionStockId manda). */
  paso = signal<Paso>('inicio');

  busqueda = signal('');
  items = signal<ItemStock[]>([]);
  itemsFiltrados = computed(() => {
    const texto = this.busqueda();
    if (!texto.trim()) return this.items();
    return this.items().filter((item) => coincideBusqueda(texto, item.nombre, item.nombre_display, item.unidad));
  });
  cantidadCargados = computed(() => this.items().filter((item) => this.tieneCarga(item)).length);
  porcentajeCargado = computed(() => {
    const total = this.items().length;
    return total === 0 ? 0 : Math.round((this.cantidadCargados() / total) * 100);
  });

  // ---- Chequeo de la revisión ----
  /** Stock con el que se compara; solo se busca si la función "Comparar con el stock anterior" está prendida. */
  stockAnterior = signal<Stock | null>(null);
  /** Avisos marcados como "Está bien así" (por claveAviso). */
  ignorados = signal<ReadonlySet<string>>(new Set());
  chequeo = computed(() => chequearStock(this.items(), { stockAnterior: this.stockAnterior() }));
  private avisosPendientes = computed(() => this.chequeo().avisos.filter((a) => !this.ignorados().has(claveAviso(a))));
  erroresPendientes = computed(() => this.avisosPendientes().filter((a) => a.nivel === 'error'));
  atipicosPendientes = computed(() => this.avisosPendientes().filter((a) => a.nivel === 'atipico'));
  /** Lo que falta revisar: cada aviso cuenta uno, y todos los insumos sin cargar cuentan como uno solo. */
  cantidadAvisos = computed(() => this.avisosPendientes().length + (this.chequeo().sinCargar.length ? 1 : 0));
  readonly describirCarga = describirCarga;

  edicionStockId = signal<string | null>(null);
  misStocks = signal<Stock[]>([]);
  menuAbiertoId = signal<string | null>(null);

  // ---- Panel interactivo de carga ----
  itemEditando = signal<ItemStock | null>(null);
  cantidadTemp: number | null = null;
  sueltoTemp: number | null = null;

  /** Insumo cuyo cartel de información está abierto. */
  itemInfo = signal<ItemStock | null>(null);

  /**
   * Info del catálogo activo por insumo. Los stocks guardan una copia de los
   * datos del insumo, así que un stock viejo (de antes de que existiera la
   * columna) no la trae: en ese caso se busca en el catálogo actual.
   */
  private readonly infoPorInsumo = new Map(this.localStock.catalogo.map((p) => [p.id, (p.info ?? '').trim()]));

  /** Texto de ayuda del insumo, o '' si el catálogo no tiene nada cargado para él. */
  infoDe(item: ItemStock): string {
    return (item.info ?? this.infoPorInsumo.get(item.producto_id) ?? '').trim();
  }

  constructor() {
    // Mientras se está cargando (o corrigiendo) un stock, el conteo vive solo
    // en memoria: si un swipe cambia de pestaña, el componente se destruye y
    // se pierde todo. Por eso se desactiva el gesto en esos pasos (y
    // cargaEnCursoGuard pregunta antes de salir), si ya hay algo cargado.
    // allowSignalWrites: el efecto justamente escribe un signal de otro
    // servicio (Angular lo prohíbe por defecto para evitar bucles).
    effect(
      () => {
        const contando =
          ((this.paso() === 'insumos' || this.paso() === 'revision') && this.cantidadCargados() > 0) || !!this.edicionStockId();
        this.transicion.bloquearSwipe.set(contando);
      },
      { allowSignalWrites: true }
    );
  }

  ngOnInit(): void {
    this.cargarStocks();
    // Con suscripción y no con snapshot: si ya se está en esta pantalla y llega
    // otro atajo (ej. una notificación de Alertas), Angular reusa el componente.
    this.route.queryParamMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((parametros) => this.aplicarTiposDesdeAlerta(parametros));
    this.transicion.volverDentro = () => this.pasoAnterior();
  }

  ngOnDestroy(): void {
    this.transicion.bloquearSwipe.set(false);
    this.transicion.volverDentro = null;
  }

  /** Paso en el que se entró a la pantalla: si se llegó con un atajo, volver desde ahí sale (a Inicio). */
  private pasoDeEntrada: Paso = 'inicio';

  /** La flecha de la topbar: retrocede un paso del asistente. false = no hay paso anterior, sale de la pantalla. */
  private pasoAnterior(): boolean {
    const paso = this.paso();
    if (this.edicionStockId() || paso === this.pasoDeEntrada) return false;
    if (paso === 'sucursal' && this.cantidadCargados() > 0) {
      // Volver a elegir el tipo descarta el conteo: cambiarTipo() pregunta antes.
      this.cambiarTipo();
      return true;
    }
    const anterior: Partial<Record<Paso, Paso>> = { revision: 'insumos', insumos: 'sucursal', sucursal: 'tipo', tipo: 'inicio' };
    const destino = anterior[paso];
    if (!destino) return false;
    this.paso.set(destino);
    return true;
  }

  /**
   * Atajos al entrar: ?tipos=a,b (desde Inicio o una notificación de Alertas)
   * va directo al stock correspondiente; ?nuevo=1 abre la elección de tipo.
   */
  private aplicarTiposDesdeAlerta(parametros: ParamMap): void {
    // Con un conteo empezado no se toca nada: un atajo no puede borrar lo cargado.
    if (this.paso() !== 'inicio' || this.edicionStockId()) return;
    if (parametros.get('nuevo')) this.iniciarStock();
    this.pasoDeEntrada = this.paso();
    const parametro = parametros.get('tipos');
    if (!parametro || !this.hayCatalogo) return;

    const disponibles = this.localStock.obtenerTiposDeStock();
    const tipos = parametro.split(',').filter((tipo) => disponibles.includes(tipo));
    if (tipos.length === 0) return;

    if (tipos.length === 1) {
      this.elegirTipo(tipos[0]);
      this.confirmarSucursal();
    } else {
      this.tiposFiltro.set(tipos);
      this.paso.set('tipo');
    }
    this.pasoDeEntrada = this.paso();
  }

  trackByProductoId(_indice: number, item: ItemStock): string {
    return item.producto_id;
  }

  trackByStockId(_indice: number, stock: Stock): string {
    return stock.id;
  }

  onCamarasEncontradas(camaras: MediaDeviceInfo[]): void {
    this.camaras.set(camaras);
  }

  /** Sin insumos visibles en el catálogo no hay nada que contar: se manda a cargar el catálogo. */
  readonly hayCatalogo = this.localStock.catalogo.some((p) => p.visible);

  iniciarStock(): void {
    if (!this.hayCatalogo) return;
    this.paso.set('tipo');
  }

  elegirTipo(tipo: string): void {
    this.tipoSeleccionado.set(tipo);
    this.items.set(this.localStock.crearItemsVacios(tipo));
    this.reiniciarChequeo();
    this.paso.set('sucursal');
  }

  confirmarSucursal(): void {
    this.paso.set('insumos');
  }

  irARevision(): void {
    const sucursal = this.localStock.obtenerPerfil()?.sucursal ?? '';
    this.stockAnterior.set(
      this.funciones.estaActiva('comparar-stock-anterior')
        ? this.localStock.ultimoStock(this.tipoSeleccionado() ?? TIPO_GENERAL, sucursal)
        : null
    );
    this.paso.set('revision');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  // ---- Chequeo de la revisión ----

  private reiniciarChequeo(): void {
    this.ignorados.set(new Set());
    this.stockAnterior.set(null);
  }

  itemDe(aviso: AvisoChequeo): ItemStock | undefined {
    return this.items().find((i) => i.producto_id === aviso.producto_id);
  }

  aplicarSugerencia(aviso: AvisoChequeo): void {
    const sugerencia = aviso.sugerencia;
    if (!sugerencia) return;
    this.items.update((actuales) =>
      actuales.map((i) => (i.producto_id === aviso.producto_id ? { ...i, cantidad: sugerencia.cantidad, suelto: sugerencia.suelto } : i))
    );
  }

  corregir(aviso: AvisoChequeo): void {
    const item = this.itemDe(aviso);
    if (item) this.abrirEditor(item);
  }

  ignorar(aviso: AvisoChequeo): void {
    this.ignorados.update((actuales) => new Set(actuales).add(claveAviso(aviso)));
  }

  nombresSinCargar(): string {
    const nombres = this.chequeo().sinCargar.map((i) => nombreVisible(i));
    return nombres.length <= 4 ? nombres.join(', ') : `${nombres.slice(0, 4).join(', ')} y ${nombres.length - 4} más`;
  }

  cargarPrimeroSinCargar(): void {
    const item = this.chequeo().sinCargar[0];
    if (item) this.abrirEditor(item);
  }

  async marcarSinCargarComoNoHay(): Promise<void> {
    const pendientes = this.chequeo().sinCargar;
    const confirmar = await this.dialogo.confirmar(
      `Se van a cargar en 0 los ${pendientes.length} insumos sin cargar: ${this.nombresSinCargar()}. ¿Continuar?`,
      'Marcar "No hay"'
    );
    if (!confirmar) return;
    const ids = new Set(pendientes.map((i) => i.producto_id));
    this.items.update((actuales) => actuales.map((i) => (ids.has(i.producto_id) ? { ...i, cantidad: 0, suelto: null } : i)));
  }

  private avisosIgnoradosParaGuardar(): AvisoIgnorado[] {
    return this.chequeo()
      .avisos.filter((a) => this.ignorados().has(claveAviso(a)))
      .map(({ producto_id, codigo, mensaje }) => ({ producto_id, codigo, mensaje }));
  }

  volverAInsumos(): void {
    this.paso.set('insumos');
  }

  async cambiarTipo(): Promise<void> {
    if (this.cantidadCargados() > 0) {
      const continuar = await this.dialogo.confirmar('Vas a perder lo que cargaste en este stock sin guardar. ¿Continuar?');
      if (!continuar) return;
    }
    this.tiposFiltro.set(null);
    this.tipoSeleccionado.set(null);
    this.items.set([]);
    this.busqueda.set('');
    this.paso.set('tipo');
  }

  async cancelarStockNuevo(): Promise<void> {
    if (this.cantidadCargados() > 0) {
      const continuar = await this.dialogo.confirmar('Vas a perder lo que cargaste en este stock sin guardar. ¿Continuar?');
      if (!continuar) return;
    }
    this.paso.set('inicio');
    this.tiposFiltro.set(null);
    this.tipoSeleccionado.set(null);
    this.items.set([]);
    this.busqueda.set('');
  }

  /** Elige la camara trasera ("environment") por defecto para celulares. */
  private elegirCamaraTrasera(camaras: MediaDeviceInfo[]): MediaDeviceInfo | undefined {
    return (
      camaras.find((c) => /back|trasera|rear|environment/i.test(c.label)) ?? camaras[camaras.length - 1]
    );
  }

  alternarScanner(): void {
    this.scannerActivo.set(!this.scannerActivo());
    if (!this.scannerActivo()) this.mensajeEscaneo.set('');
  }

  onCodigoEscaneado(codigo: string): void {
    const insumo = this.localStock.buscarPorCodigoBarras(codigo);

    if (!insumo) {
      this.ultimoEscaneoOk.set(false);
      this.mensajeEscaneo.set(`Código "${codigo}" no está asociado a ningún insumo. Buscalo manualmente en la lista.`);
      return;
    }

    const item = this.items().find((i) => i.producto_id === insumo.id);
    if (!item) {
      this.ultimoEscaneoOk.set(false);
      this.mensajeEscaneo.set(`"${nombreVisible(insumo)}" no pertenece al stock de ${this.tipoSeleccionado()}.`);
      return;
    }

    this.busqueda.set('');
    this.resaltadoId.set(insumo.id);
    this.ultimoEscaneoOk.set(true);
    this.mensajeEscaneo.set(`Encontrado: ${nombreVisible(insumo)}`);
    this.scannerActivo.set(false);
    this.vibrar();
    this.abrirEditor(item);
  }

  /** Vibración corta como confirmación táctil de que el escaneo encontró el insumo. */
  private vibrar(): void {
    navigator.vibrate?.(50);
  }

  // ---- Panel interactivo de carga ----

  abrirEditor(item: ItemStock): void {
    this.itemEditando.set(item);
    this.cantidadTemp = item.cantidad;
    this.sueltoTemp = item.suelto;
    // Un valor guardado con decimales (ej. de un Excel) se muestra tal cual, así aparece el aviso.
    this.gramosTexto.set(item.suelto === null ? '' : String(item.suelto));
  }

  /** Texto del campo de gramos (ver leerGramos: sin punto ni coma). */
  gramosTexto = signal('');
  lecturaGramos = computed(() => leerGramos(this.gramosTexto()));

  cambiarGramos(texto: string): void {
    this.gramosTexto.set(texto);
    this.sueltoTemp = leerGramos(texto).valor;
  }

  usarGramos(gramos: number): void {
    this.cambiarGramos(String(gramos));
  }

  cerrarEditor(): void {
    this.itemEditando.set(null);
  }

  /** Total en vivo mientras se edita el panel, usando los valores temporales de los inputs. */
  totalTemp(item: ItemStock): number | null {
    return calcularTotalItem({ ...item, cantidad: this.cantidadTemp, suelto: this.sueltoTemp });
  }

  /** Avisos de forma sobre lo que se está tipeando, para corregir antes de guardar. */
  avisosEditor(item: ItemStock): AvisoChequeo[] {
    return chequearItem({ ...item, cantidad: this.cantidadTemp, suelto: this.sueltoTemp });
  }

  aplicarSugerenciaEditor(sugerencia: SugerenciaChequeo): void {
    this.cantidadTemp = sugerencia.cantidad;
    this.sueltoTemp = sugerencia.suelto;
    this.gramosTexto.set(sugerencia.suelto === null ? '' : String(sugerencia.suelto));
  }

  /** "No hay": deja constancia de que se contó y dio 0 (distinto de "sin cargar"). */
  noHay(): void {
    this.cantidadTemp = 0;
    this.sueltoTemp = null;
    this.gramosTexto.set('');
    this.guardarEditor();
  }

  guardarEditor(): void {
    const item = this.itemEditando();
    if (!item) return;
    // Gramos con punto o coma: no se guarda hasta que se corrija (el botón ya está deshabilitado).
    if (esSueltoEnGramos(item) && this.lecturaGramos().problema) return;

    this.items.update((actuales) =>
      actuales.map((i) => (i.producto_id === item.producto_id ? { ...i, cantidad: this.cantidadTemp, suelto: this.sueltoTemp } : i))
    );
    this.itemEditando.set(null);
  }

  tieneCarga(item: ItemStock): boolean {
    return item.cantidad !== null || item.suelto !== null;
  }

  esGramos = esSueltoEnGramos;
  esUnidadGramos = esUnidadGramos;
  esKg = esSueltoEnKg;
  esFraccion = esSueltoEnFraccion;

  resumenItem(item: ItemStock): string {
    const partes: string[] = [];
    if (item.cantidad !== null && item.cantidad !== undefined) {
      partes.push(`${item.cantidad} ${item.unidad}`.trim());
    }
    if (item.suelto !== null && item.suelto !== undefined) {
      partes.push(
        this.esGramos(item) ? `${item.suelto}g` : this.esKg(item) ? `${item.suelto}kg` : this.esFraccion(item) ? `${item.suelto} ${item.unidad}`.trim() : `${item.suelto} sueltos`
      );
    }
    if (!partes.length) return 'Sin cargar';

    // Si hay equivalencia (mas de 1 unidad por paquete) o sueltos, el total no es obvio: se muestra aparte.
    const total = calcularTotalItem(item);
    const esSueltoEspecial = this.esGramos(item) || this.esKg(item) || this.esFraccion(item);
    if (total !== null && (item.equivalencia !== 1 || item.suelto || esSueltoEspecial)) {
      const totalTexto = formatearCantidad(total);
      partes.push(esSueltoEspecial ? `= ${totalTexto} ${item.unidad}`.trim() : `= ${totalTexto}`);
    }
    return partes.join(' + ').replace('+ =', '=');
  }

  finalizarStock(): void {
    this.mensajeError.set('');
    this.guardandoStock.set(true);
    try {
      const editando = !!this.edicionStockId();
      if (editando) {
        this.localStock.editarStock(this.edicionStockId()!, this.items());
      } else {
        this.localStock.finalizarStock(this.items(), this.tipoSeleccionado() ?? TIPO_GENERAL, {
          avisosIgnorados: this.avisosIgnoradosParaGuardar(),
        });
      }
      this.reiniciarChequeo();
      this.edicionStockId.set(null);
      this.tipoSeleccionado.set(null);
      this.items.set([]);
      this.busqueda.set('');
      this.paso.set('inicio');
      this.cargarStocks();
      this.mostrarToast(editando ? 'Stock actualizado' : 'Stock finalizado correctamente');
    } catch (error) {
      this.mensajeError.set((error as Error).message);
    } finally {
      this.guardandoStock.set(false);
    }
  }

  private mostrarToast(mensaje: string): void {
    clearTimeout(this.toastTimeoutId);
    this.toastMensaje.set(mensaje);
    this.toastTimeoutId = setTimeout(() => this.toastMensaje.set(''), 3000);
  }

  cancelarEdicion(): void {
    this.edicionStockId.set(null);
    this.tipoSeleccionado.set(null);
    this.items.set([]);
    this.busqueda.set('');
    this.paso.set('inicio');
  }

  editarStockExistente(stock: Stock): void {
    this.edicionStockId.set(stock.id);
    this.tipoSeleccionado.set(stock.tipo || TIPO_GENERAL);
    this.items.set(stock.items.map((item) => ({ ...item })));
    this.busqueda.set('');
    this.paso.set('insumos');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  private cargarStocks(): void {
    this.misStocks.set(this.localStock.listarStocks());
  }

  /** Pide confirmar dos veces antes de borrar: es una acción irreversible. */
  async eliminarStockConDobleConfirmacion(stock: Stock): Promise<void> {
    this.menuAbiertoId.set(null);
    const descripcion = `${stock.tipo || TIPO_GENERAL} del ${formatearFechaHora(stock.fecha_hora)}`;

    const primera = await this.dialogo.confirmar(`¿Eliminar el stock "${descripcion}"? Esta acción no se puede deshacer.`, 'Eliminar');
    if (!primera) return;

    const enLaBase = this.sincronizacion.estaSubido(stock.id) || this.sincronizacion.estaPendiente(stock.id);
    const segunda = await this.dialogo.confirmar(
      `Confirmá de nuevo: se va a borrar definitivamente de este teléfono${enLaBase ? ' y de la base central' : ''}.`,
      'Eliminar'
    );
    if (!segunda) return;

    this.localStock.eliminarStock(stock.id);
    this.cargarStocks();
  }

  contarCargados(stock: Stock): number {
    return stock.items.filter((item) => this.tieneCarga(item)).length;
  }

  async exportarStock(stock: Stock): Promise<void> {
    if (this.exportando()) return; // evita doble tap mientras ya se esta exportando
    this.exportando.set(stock.id);
    try {
      await this.excelExportService.exportarStock(stock);
    } catch (error) {
      this.mensajeError.set('No se pudo exportar el Excel. Intentá nuevamente.');
    } finally {
      this.exportando.set(null);
    }
  }
}
