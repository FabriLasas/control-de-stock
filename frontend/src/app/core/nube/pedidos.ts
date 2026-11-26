/**
 * Avisos de pedido: el admin le avisa a una sucursal qué le va a llegar y el
 * encargado confirma que llegó bien o reporta qué salió mal. Acá están los
 * tipos, los textos y las reglas, sin dependencias de Angular, para poder
 * probarlos solos (scripts/probar-errores.ts).
 */

export type EstadoPedido = 'pendiente' | 'recibido' | 'con_problemas' | 'cancelado';
export type ProblemaPedido = 'no_llego' | 'incompleto' | 'de_mas' | 'otro_insumo' | 'danado' | 'otro';

export interface PedidoItem {
  insumo_id: string;
  nombre: string;
  unidad: string;
  cantidad: number;
  orden: number;
}

/** Lo que llegó de cada insumo, según el encargado. */
export interface ItemRecibido {
  insumo_id: string;
  nombre: string;
  unidad: string;
  esperado: number;
  recibido: number | null; // null = no lo contó
}

export interface ReportePedido {
  id: string;
  problemas: ProblemaPedido[];
  items: ItemRecibido[];
  comentario: string;
  creado_en: string;
  revisado_en: string | null;
  autor: string; // nombre de quien reportó
}

export interface Pedido {
  id: string;
  sucursal_id: string;
  sucursal: string;
  titulo: string;
  mensaje: string;
  llega_aprox: string | null; // 'YYYY-MM-DD'
  estado: EstadoPedido;
  editado_en: string | null; // última edición del admin
  cambios: string; // qué cambió en esa edición
  creado_en: string;
  items: PedidoItem[];
  reportes: ReportePedido[]; // el más reciente primero
}

export const OPCIONES_PROBLEMA: { valor: ProblemaPedido; etiqueta: string; ayuda: string }[] = [
  { valor: 'no_llego', etiqueta: 'No llegó', ayuda: 'No llegó nada de este pedido.' },
  { valor: 'incompleto', etiqueta: 'Llegó incompleto', ayuda: 'Faltó algún insumo o llegó menos cantidad.' },
  { valor: 'de_mas', etiqueta: 'Llegó de más', ayuda: 'Llegó más cantidad de la avisada.' },
  { valor: 'otro_insumo', etiqueta: 'Llegó otra cosa', ayuda: 'Llegó un insumo distinto: contá cuál.' },
  { valor: 'danado', etiqueta: 'Llegó dañado o vencido', ayuda: 'Algo llegó roto, abierto o vencido.' },
  { valor: 'otro', etiqueta: 'Otro problema', ayuda: 'Contalo en el comentario.' },
];

export const ETIQUETA_ESTADO: Record<EstadoPedido, string> = {
  pendiente: 'Por llegar',
  recibido: 'Llegó bien',
  con_problemas: 'Con problemas',
  cancelado: 'Cancelado',
};

export function etiquetaProblema(p: ProblemaPedido): string {
  return OPCIONES_PROBLEMA.find((o) => o.valor === p)?.etiqueta ?? p;
}

/** Cantidades del reporte arrancando por lo avisado (lo más común es que coincida). */
export function itemsParaReporte(items: PedidoItem[]): ItemRecibido[] {
  return items.map((i) => ({ insumo_id: i.insumo_id, nombre: i.nombre, unidad: i.unidad, esperado: i.cantidad, recibido: i.cantidad }));
}

/** Insumos donde lo recibido no coincide con lo avisado, en texto ("Panceta: llegaron 3 de 4 PIEZA"). */
export function diferencias(items: ItemRecibido[]): string[] {
  return items
    .filter((i) => i.recibido !== null && i.recibido !== i.esperado)
    .map((i) => `${i.nombre}: llegaron ${num(i.recibido!)} de ${num(i.esperado)}${i.unidad ? ' ' + i.unidad : ''}`);
}

/**
 * Revisa un reporte antes de mandarlo. Devuelve los errores (bloquean el
 * envío) y las advertencias (cosas raras, pero se puede mandar igual).
 */
export function revisarReporte(problemas: ProblemaPedido[], items: ItemRecibido[], comentario: string): { errores: string[]; advertencias: string[] } {
  const errores: string[] = [];
  const advertencias: string[] = [];
  if (!problemas.length) errores.push('Elegí qué salió mal.');
  if (problemas.includes('otro') && !comentario.trim()) errores.push('Contá en el comentario cuál fue el problema.');
  // Sin decir qué llegó, el admin no puede hacer nada con el reporte.
  if (problemas.includes('otro_insumo') && !problemas.includes('otro') && !comentario.trim()) {
    errores.push('Contá en el comentario qué llegó en lugar de lo avisado.');
  }
  for (const i of items) {
    if (i.recibido !== null && (!isFinite(i.recibido) || i.recibido < 0)) errores.push(`${i.nombre}: la cantidad recibida no es válida.`);
  }
  const menos = items.some((i) => i.recibido !== null && i.recibido < i.esperado);
  const mas = items.some((i) => i.recibido !== null && i.recibido > i.esperado);
  if (problemas.includes('incompleto') && items.length && !menos) {
    advertencias.push('Marcaste "Llegó incompleto", pero las cantidades coinciden con lo avisado: corregí lo que llegó de cada insumo.');
  }
  if (problemas.includes('de_mas') && items.length && !mas) {
    advertencias.push('Marcaste "Llegó de más", pero ninguna cantidad es mayor a la avisada.');
  }
  if (problemas.includes('no_llego') && items.some((i) => (i.recibido ?? 0) > 0)) {
    advertencias.push('Marcaste "No llegó", pero hay insumos con cantidad recibida.');
  }
  return { errores, advertencias };
}

/** Texto corto para la notificación al admin. */
export function resumirReporte(pedido: Pick<Pedido, 'sucursal' | 'titulo'>, reporte: Pick<ReportePedido, 'problemas' | 'items' | 'comentario'>): { titulo: string; cuerpo: string } {
  if (!reporte.problemas.length) return { titulo: `${pedido.sucursal}: llegó bien`, cuerpo: pedido.titulo };
  const partes = [reporte.problemas.map(etiquetaProblema).join(', '), ...diferencias(reporte.items)];
  if (reporte.comentario.trim()) partes.push(`"${reporte.comentario.trim()}"`);
  return { titulo: `${pedido.sucursal}: problema con "${pedido.titulo}"`, cuerpo: partes.join(' · ') };
}

/** Revisa un aviso nuevo antes de mandarlo. */
export function revisarPedido(titulo: string, sucursales: string[], items: { nombre: string; cantidad: number | null }[]): string[] {
  const errores: string[] = [];
  if (!titulo.trim()) errores.push('Poné un título.');
  if (!sucursales.length) errores.push('Elegí al menos una sucursal.');
  for (const i of items) {
    if (i.cantidad === null || !isFinite(i.cantidad) || i.cantidad <= 0) errores.push(`${i.nombre}: poné una cantidad mayor a 0.`);
  }
  return errores;
}

/** Lo editable de un aviso (para comparar el antes y el después). */
export interface DatosAviso {
  titulo: string;
  mensaje: string;
  llega_aprox: string | null;
  items: { insumo_id: string; nombre: string; unidad: string; cantidad: number }[];
}

/**
 * Qué cambió entre dos versiones de un aviso, en frases cortas para el
 * encargado: ["Fecha: 20/10 → 22/10", "PorcionPapas: 15 → 12 BOLSA", "+ Pan: 4 CAJA"].
 */
export function describirCambios(antes: DatosAviso, despues: DatosAviso): string[] {
  const cambios: string[] = [];
  if (antes.titulo.trim() !== despues.titulo.trim()) cambios.push(`Título: "${despues.titulo.trim()}"`);
  if ((antes.llega_aprox || null) !== (despues.llega_aprox || null)) {
    cambios.push(`Fecha: ${fechaCorta(antes.llega_aprox)} → ${fechaCorta(despues.llega_aprox)}`);
  }
  if (antes.mensaje.trim() !== despues.mensaje.trim()) cambios.push(despues.mensaje.trim() ? 'Mensaje nuevo' : 'Se quitó el mensaje');

  const previos = new Map(antes.items.map((i) => [i.insumo_id, i]));
  const nuevos = new Map(despues.items.map((i) => [i.insumo_id, i]));
  for (const i of despues.items) {
    const a = previos.get(i.insumo_id);
    if (!a) cambios.push(`+ ${i.nombre}: ${num(i.cantidad)}${i.unidad ? ' ' + i.unidad : ''}`);
    else if (a.cantidad !== i.cantidad) cambios.push(`${i.nombre}: ${num(a.cantidad)} → ${num(i.cantidad)}${i.unidad ? ' ' + i.unidad : ''}`);
  }
  for (const a of antes.items) if (!nuevos.has(a.insumo_id)) cambios.push(`Se quitó ${a.nombre}`);
  return cambios;
}

function fechaCorta(fecha: string | null): string {
  if (!fecha) return 'sin fecha';
  const [, m, d] = fecha.split('-').map(Number);
  return `${d}/${m}`;
}

function num(n: number): string {
  return String(Math.round(n * 100) / 100);
}
