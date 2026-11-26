import { Pipe, PipeTransform } from '@angular/core';
import { formatearCantidad } from '../../core/models/producto.model';

@Pipe({ name: 'cantidad', standalone: true })
export class CantidadPipe implements PipeTransform {
  transform(valor: number | null | undefined): string {
    return formatearCantidad(valor);
  }
}
