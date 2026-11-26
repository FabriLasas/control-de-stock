import { inject, Injectable } from '@angular/core';
import { Router } from '@angular/router';
import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import { AlarmaStock } from '../models/alerta.model';

const CLAVE_ALARMAS = 'stock_app_alarmas';

/** Convierte 0=Domingo..6=Sábado (igual que Date.getDay()) al weekday 1=Domingo..7=Sábado que espera el plugin nativo. */
function aWeekdayNativo(dia: number): number {
  return dia + 1;
}

/** Id numérico determinístico (requerido por el plugin) para la notificación de una alarma en un día puntual. */
function idNotificacion(alarmaId: string, dia: number): number {
  let hash = 0;
  for (let i = 0; i < alarmaId.length; i++) {
    hash = (hash * 31 + alarmaId.charCodeAt(i)) >>> 0;
  }
  return (hash % 0xffffff) * 10 + dia;
}

/**
 * Alarmas locales que recuerdan cargar uno o más tipos de stock a una hora y
 * días elegidos por el usuario. Usa @capacitor/local-notifications, que solo
 * funciona corriendo como app nativa (Android): en el navegador (npm start)
 * las alarmas se guardan igual pero no se programa ninguna notificación real.
 */
@Injectable({ providedIn: 'root' })
export class AlertasService {
  private router = inject(Router);

  constructor() {
    if (Capacitor.isNativePlatform()) {
      // Al tocar el aviso, lleva directo a hacer el/los stock(s) de esa alarma
      // en vez de abrir la app en la pantalla que haya quedado abierta.
      LocalNotifications.addListener('localNotificationActionPerformed', (accion) => {
        const tipos = accion.notification.extra?.tipos as string[] | undefined;
        if (tipos?.length) {
          this.router.navigate(['/escaner'], { queryParams: { tipos: tipos.join(',') } });
        }
      });
    }
  }

  obtenerAlarmas(): AlarmaStock[] {
    const raw = localStorage.getItem(CLAVE_ALARMAS);
    if (!raw) return [];
    try {
      const alarmas = JSON.parse(raw);
      return Array.isArray(alarmas) ? alarmas : [];
    } catch {
      return [];
    }
  }

  private guardarLista(alarmas: AlarmaStock[]): void {
    localStorage.setItem(CLAVE_ALARMAS, JSON.stringify(alarmas));
  }

  /** true si el usuario ya dio permiso de notificaciones (o no hace falta, ej. navegador). */
  async tienePermiso(): Promise<boolean> {
    if (!Capacitor.isNativePlatform()) return true;
    const estado = await LocalNotifications.checkPermissions();
    return estado.display === 'granted';
  }

  /** Pide el permiso de notificaciones al sistema; devuelve si quedó concedido. */
  async solicitarPermiso(): Promise<boolean> {
    if (!Capacitor.isNativePlatform()) return true;
    const estado = await LocalNotifications.requestPermissions();
    return estado.display === 'granted';
  }

  /** Crea o actualiza (por id) una alarma y reprograma sus notificaciones nativas. */
  async guardarAlarma(alarma: AlarmaStock): Promise<void> {
    const alarmas = this.obtenerAlarmas();
    const indice = alarmas.findIndex((a) => a.id === alarma.id);
    if (indice >= 0) {
      alarmas[indice] = alarma;
    } else {
      alarmas.push(alarma);
    }
    this.guardarLista(alarmas);
    await this.reprogramar(alarma);
  }

  async eliminarAlarma(id: string): Promise<void> {
    const alarmas = this.obtenerAlarmas().filter((a) => a.id !== id);
    this.guardarLista(alarmas);
    await this.cancelarTodos(id);
  }

  /** Reemplaza todas las alarmas (ej. al restaurar un backup) y reprograma las notificaciones. */
  async restaurarAlarmas(alarmas: AlarmaStock[]): Promise<void> {
    this.guardarLista(alarmas);
    await this.reprogramarTodas();
  }

  /** Vuelve a programar todas las alarmas activas guardadas (ej. al arrancar la app). */
  async reprogramarTodas(): Promise<void> {
    if (!Capacitor.isNativePlatform()) return;
    for (const alarma of this.obtenerAlarmas()) {
      await this.reprogramar(alarma);
    }
  }

  private async reprogramar(alarma: AlarmaStock): Promise<void> {
    if (!Capacitor.isNativePlatform()) return;

    await this.cancelarTodos(alarma.id);
    if (!alarma.activa || alarma.dias.length === 0) return;

    const permiso = await this.tienePermiso();
    if (!permiso) return;

    const [horaStr, minutoStr] = alarma.hora.split(':');
    const hour = Number(horaStr);
    const minute = Number(minutoStr);
    const titulo = alarma.nombre.trim() || `Recordatorio de stock: ${alarma.tipos.join(', ')}`;

    await LocalNotifications.schedule({
      notifications: alarma.dias.map((dia) => ({
        id: idNotificacion(alarma.id, dia),
        title: titulo,
        body: `Es hora de cargar: ${alarma.tipos.join(', ')}`,
        extra: { tipos: alarma.tipos },
        schedule: {
          on: { weekday: aWeekdayNativo(dia), hour, minute },
          allowWhileIdle: true,
        },
      })),
    });
  }

  /** Cancela las 7 notificaciones posibles (una por día) de una alarma, exista o no cada una. */
  private async cancelarTodos(alarmaId: string): Promise<void> {
    if (!Capacitor.isNativePlatform()) return;
    await LocalNotifications.cancel({
      notifications: [0, 1, 2, 3, 4, 5, 6].map((dia) => ({ id: idNotificacion(alarmaId, dia) })),
    });
  }
}
