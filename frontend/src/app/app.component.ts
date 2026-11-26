import { AfterViewInit, Component, ElementRef, OnInit, inject, signal, viewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import { NavigationEnd, NavigationStart, Router, RouterOutlet } from '@angular/router';
import { filter } from 'rxjs/operators';
import { Haptics, ImpactStyle } from '@capacitor/haptics';
import { NavbarComponent } from './shared/components/navbar/navbar.component';
import { TopbarComponent } from './shared/components/topbar/topbar.component';
import { AvisoSincronizacionComponent } from './shared/components/aviso-sincronizacion/aviso-sincronizacion.component';
import { AvisoVersionComponent } from './shared/components/aviso-version/aviso-version.component';
import { AvisoEmergenciaComponent } from './shared/components/aviso-emergencia/aviso-emergencia.component';
import { CatalogoNubeService } from './core/services/catalogo-nube.service';
import { AvisosService } from './core/services/avisos.service';
import { AlertasService } from './core/services/alertas.service';
import { ThemeService } from './core/services/theme.service';
import { TransicionService } from './core/services/transicion.service';
import { DialogoService } from './core/services/dialogo.service';
import { FuncionesService } from './core/services/funciones.service';
import { SincronizacionService } from './core/services/sincronizacion.service';
import { NAV_ITEMS } from './shared/nav-items';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [CommonModule, RouterOutlet, NavbarComponent, TopbarComponent, AvisoSincronizacionComponent, AvisoVersionComponent, AvisoEmergenciaComponent],
  template: `
    <!-- El panel de administración (PC) tiene su propio diseño: sin las barras ni los avisos del teléfono. -->
    <app-topbar *ngIf="!enPanel()"></app-topbar>
    <main
      #main
      class="min-h-screen bg-gray-100 dark:bg-stone-900"
      [style.padding-top]="enPanel() ? '0' : 'max(1rem, env(safe-area-inset-top))'"
      [style.padding-bottom]="enPanel() ? '0' : 'calc(4.5rem + env(safe-area-inset-bottom))'"
    >
      <ng-container *ngIf="!enPanel()">
        <app-aviso-emergencia></app-aviso-emergencia>
        <app-aviso-version></app-aviso-version>
        <app-aviso-sincronizacion></app-aviso-sincronizacion>
      </ng-container>
      <div #contenedorPantallas class="pantallas-anim">
        <router-outlet></router-outlet>
      </div>
    </main>
    <app-navbar *ngIf="!enPanel()"></app-navbar>

    <!-- Reemplazo propio de confirm()/alert(): mismo estilo que el resto de la app. -->
    <div *ngIf="dialogo.dialogoActual() as d" class="fixed inset-0 bg-black/40 flex items-center justify-center z-50 px-4">
      <div class="bg-white dark:bg-stone-800 rounded-2xl shadow-lg w-full max-w-sm p-5">
        <p class="text-sm text-carbon dark:text-cream mb-5 whitespace-pre-line">{{ d.mensaje }}</p>
        <div class="flex gap-2">
          <button
            *ngIf="d.tipo === 'confirmar'"
            type="button"
            (click)="dialogo.responder(false)"
            class="flex-1 py-2.5 rounded-lg bg-stone-200 dark:bg-stone-700 text-carbon dark:text-cream font-medium"
          >
            Cancelar
          </button>
          <button
            type="button"
            (click)="dialogo.responder(true)"
            class="flex-1 py-2.5 rounded-lg bg-primary-600 text-white font-semibold"
          >
            {{ d.textoConfirmar }}
          </button>
        </div>
      </div>
    </div>
  `,
})
export class AppComponent implements OnInit, AfterViewInit {
  private alertas = inject(AlertasService);
  private router = inject(Router);
  private theme = inject(ThemeService); // se inyecta acá para aplicar la clase "dark" lo antes posible
  private transicion = inject(TransicionService);
  private funciones = inject(FuncionesService);
  private sincronizacion = inject(SincronizacionService); // arranca la subida de stocks pendientes a la base central
  private catalogoNube = inject(CatalogoNubeService); // arranca la descarga del catálogo central
  private avisos = inject(AvisosService); // arranca los avisos de pedido y sus notificaciones
  dialogo = inject(DialogoService);
  private contenedorPantallas = viewChild.required<ElementRef<HTMLDivElement>>('contenedorPantallas');
  private main = viewChild.required<ElementRef<HTMLDivElement>>('main');

  /** true en las pantallas del panel de administración (/panel/...). */
  readonly enPanel = signal(location.pathname.startsWith('/panel'));

  private ultimoDisparador: 'imperative' | 'popstate' | 'hashchange' | undefined = undefined;

  constructor() {
    this.router.events.pipe(filter((evento) => evento instanceof NavigationEnd)).subscribe((evento) => {
      this.enPanel.set((evento as NavigationEnd).urlAfterRedirects.startsWith('/panel'));
    });
    this.router.events.pipe(filter((evento) => evento instanceof NavigationStart)).subscribe((evento) => {
      this.ultimoDisparador = (evento as NavigationStart).navigationTrigger;
    });
  }

  ngAfterViewInit(): void {
    // Cada pantalla nueva entra deslizando desde el costado que corresponda:
    // desde la derecha al ir "hacia adelante" (ej. tocar la navbar), desde la
    // izquierda al volver atrás (flecha de la topbar o gesto del sistema, que
    // disparan una navegación "popstate"). Se anima con la Web Animations API
    // (element.animate) en vez de una clase CSS: así controlamos directo el
    // elemento que entra, sin depender de que un selector CSS lo "encuentre" a
    // tiempo, que fue lo que fallaba antes.
    this.router.events.pipe(filter((evento) => evento instanceof NavigationEnd)).subscribe(() => {
      // El swipe entre pestañas de la navbar fuerza su propia dirección (según
      // hacia qué lado deslizó el dedo), por eso se chequea antes que la
      // lógica habitual de popstate/imperative.
      const forzada = this.transicion.direccionForzada();
      this.transicion.direccionForzada.set(null);
      const direccion = forzada ?? (this.ultimoDisparador === 'popstate' ? 'atras' : 'adelante');

      // El router recién avisa "terminé de navegar": Angular todavía tiene que
      // armar todo el DOM de la pantalla nueva (en Stock, por ej., decenas de
      // filas de insumos). Si la animación arranca ahora, ese trabajo bloquea
      // el hilo principal y para cuando el navegador puede pintar, el reloj de
      // la animación ya pasó de largo, se ve como un salto en vez de un
      // deslizamiento. Con un doble rAF esperamos a que ese armado ya haya
      // pintado, así la animación corre sobre un hilo libre.
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          const wrap = this.contenedorPantallas().nativeElement;
          const entrante = wrap.querySelector<HTMLElement>(':scope > router-outlet + *');
          if (!entrante) return;

          const desde = direccion === 'atras' ? '-100%' : '100%';
          const animacion = entrante.animate(
            [{ transform: `translateX(${desde})` }, { transform: 'translateX(0)' }],
            { duration: 320, easing: 'cubic-bezier(0.2, 0, 0.2, 1)', fill: 'both' }
          );
          // "fill: both" deja el transform final (translateX(0)) pegado en el
          // elemento para siempre después de terminar. Un transform, aunque sea
          // "sin efecto" como este, convierte a este div en el contenedor de
          // referencia de sus hijos "position: fixed" (la barra de Finalizar
          // stock, el modal de cargar cantidad), dejan de fijarse a la pantalla
          // y se fijan a este div en su lugar, corriéndose de lugar. cancel()
          // saca ese transform apenas termina la animación y lo soluciona.
          animacion.finished.then(() => animacion.cancel()).catch(() => {});
        });
      });
    });

    this.configurarSwipeEntrePestanas();
  }

  /**
   * Swipe horizontal para cambiar de pestaña (Stock/Historial/Perfil/Config),
   * igual que en Instagram: deslizar a la izquierda avanza a la siguiente,
   * a la derecha vuelve a la anterior. Se ignoran los gestos que arrancan
   * arriba de un modal/menú (fixed inset-0) para no cerrarlos por accidente,
   * o de un <input>/<textarea>, y los que son más verticales que horizontales
   * (para no pisar el scroll normal de la pantalla).
   */
  private configurarSwipeEntrePestanas(): void {
    const el = this.main().nativeElement;
    const UMBRAL_PX = 60;

    let inicioX = 0;
    let inicioY = 0;
    let gestoValido = false;

    el.addEventListener(
      'touchstart',
      (evento: TouchEvent) => {
        const objetivo = evento.target as HTMLElement;
        gestoValido =
          evento.touches.length === 1 &&
          !objetivo.closest('input, textarea, select, .fixed');
        inicioX = evento.touches[0].clientX;
        inicioY = evento.touches[0].clientY;
      },
      { passive: true }
    );

    el.addEventListener(
      'touchend',
      (evento: TouchEvent) => {
        if (!gestoValido) return;
        // Hay trabajo sin guardar en pantalla (ej. un conteo a medio cargar):
        // cambiar de pestaña lo perdería, así que el gesto se ignora.
        if (this.transicion.bloquearSwipe()) return;
        const toque = evento.changedTouches[0];
        const deltaX = toque.clientX - inicioX;
        const deltaY = toque.clientY - inicioY;

        if (Math.abs(deltaX) < UMBRAL_PX || Math.abs(deltaX) < Math.abs(deltaY)) return;

        const items = NAV_ITEMS;
        const indiceActual = items.findIndex(
          (item) => this.router.url === item.path || this.router.url.startsWith(item.path + '/')
        );
        if (indiceActual === -1) return;

        const indiceDestino = deltaX < 0 ? indiceActual + 1 : indiceActual - 1;
        const destino = items[indiceDestino];
        if (!destino) return;

        this.transicion.direccionForzada.set(deltaX < 0 ? 'adelante' : 'atras');
        this.router.navigate([destino.path]);
      },
      { passive: true }
    );
  }

  ngOnInit(): void {
    // Vuelve a programar las alarmas guardadas: el sistema las borra al reinstalar
    // la app o, en algunos fabricantes, al reiniciar el teléfono.
    void this.alertas.reprogramarTodas();

    // Vibración cortita al tocar cualquier botón o etiqueta clickeable (ej. el
    // selector de archivo del catálogo), en vez de agregarla botón por botón.
    // Un solo listener delegado en el documento cubre toda la app, incluidas
    // las pantallas que se cargan después (lazy).
    document.addEventListener(
      'click',
      (evento) => {
        const objetivo = evento.target as HTMLElement;
        if (objetivo.closest('button, a, label.cursor-pointer')) {
          Haptics.impact({ style: ImpactStyle.Light }).catch(() => {});
        }
      },
      { capture: true }
    );
  }
}
