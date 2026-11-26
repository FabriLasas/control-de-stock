import { Directive, EventEmitter, HostListener, Output } from '@angular/core';

const DURACION_MS = 500;
const TOLERANCIA_PX = 10;

/**
 * Emite (appLongPress) cuando el usuario mantiene apretado el elemento host
 * sin moverse más de TOLERANCIA_PX. También traga el "click" que el
 * navegador dispara al soltar, para que no se ejecute a la vez alguna otra
 * acción de click del propio elemento (ej. expandir una fila).
 */
@Directive({
  selector: '[appLongPress]',
  standalone: true,
})
export class LongPressDirective {
  @Output() appLongPress = new EventEmitter<void>();

  private temporizador: ReturnType<typeof setTimeout> | null = null;
  private inicio: { x: number; y: number } | null = null;
  private disparado = false;

  @HostListener('touchstart', ['$event'])
  @HostListener('mousedown', ['$event'])
  onPressStart(evento: TouchEvent | MouseEvent): void {
    const punto = 'touches' in evento ? evento.touches[0] : evento;
    this.inicio = { x: punto.clientX, y: punto.clientY };
    this.temporizador = setTimeout(() => {
      this.disparado = true;
      this.appLongPress.emit();
    }, DURACION_MS);
  }

  @HostListener('touchmove', ['$event'])
  @HostListener('mousemove', ['$event'])
  onPressMove(evento: TouchEvent | MouseEvent): void {
    if (!this.inicio || !this.temporizador) return;
    const punto = 'touches' in evento ? evento.touches[0] : evento;
    const dx = Math.abs(punto.clientX - this.inicio.x);
    const dy = Math.abs(punto.clientY - this.inicio.y);
    if (dx > TOLERANCIA_PX || dy > TOLERANCIA_PX) this.cancelarTemporizador();
  }

  @HostListener('touchend')
  @HostListener('touchcancel')
  @HostListener('mouseup')
  @HostListener('mouseleave')
  onPressEnd(): void {
    this.cancelarTemporizador();
  }

  @HostListener('contextmenu', ['$event'])
  onContextMenu(evento: Event): void {
    evento.preventDefault();
  }

  @HostListener('click', ['$event'])
  onClick(evento: Event): void {
    if (this.disparado) {
      evento.stopPropagation();
      evento.preventDefault();
      this.disparado = false;
    }
  }

  private cancelarTemporizador(): void {
    if (this.temporizador) {
      clearTimeout(this.temporizador);
      this.temporizador = null;
    }
  }
}
