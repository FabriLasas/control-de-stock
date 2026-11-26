/** Una alarma que recuerda cargar uno o más tipos de stock a una hora determinada. */
export interface AlarmaStock {
  id: string;
  nombre: string; // etiqueta opcional; si está vacía se arma una a partir de los tipos
  hora: string; // 'HH:mm'
  dias: number[]; // 0=Domingo ... 6=Sábado, igual que DIAS_SEMANA
  tipos: string[]; // tipos de stock a recordar (uno o más)
  activa: boolean;
}
