import { ItemCatalogo } from '../models/producto.model';

/**
 * Catálogo de fábrica ("Restablecer al catálogo de fábrica" en Ajustes, y el que
 * usa un teléfono sin sesión). Es una copia del catálogo central de la base,
 * exportado el 2026-11-26: NO se edita a mano, se regenera con
 * scripts/catalogo-desde-bd.js a partir de backend/db/catalogo-central.json.
 * `equivalencia` es la cantidad de unidades sueltas que contiene un paquete/caja
 * completo (ej. 1 CAJA de Medallón de carne = 60 unidades); ver `calcularTotalItem`.
 */
export const CATALOGO_INSUMOS: ItemCatalogo[] = [
  { id: 'medallon-carne', nombre: 'Medallón de carne 120 g', nombre_display: 'Medallón carne', unidad: 'CAJA', equivalencia: 60, codigo_barras: '7790000000017', categoria: 'Insumos', visible: true, info: 'Contar cajas cerradas y medallones sueltos' },
  { id: 'medallon-pollo', nombre: 'Medallón de pollo rebozado', nombre_display: 'Medallón pollo', unidad: 'BOLSA', equivalencia: 24, codigo_barras: '7790000000024', categoria: 'Insumos', visible: true, info: 'Contar bolsas cerradas y unidades sueltas' },
  { id: 'medallon-veggie', nombre: 'Medallón vegetal', nombre_display: 'Medallón veggie', unidad: 'CAJA', equivalencia: 40, codigo_barras: '', categoria: 'Insumos', visible: true, info: 'Contar cajas cerradas y unidades sueltas' },
  { id: 'pan-hamburguesa', nombre: 'Pan de hamburguesa', nombre_display: 'Pan', unidad: 'CAJA', equivalencia: 48, codigo_barras: '7790000000031', categoria: 'Insumos', visible: true, info: 'Contar cajas cerradas y panes sueltos' },
  { id: 'pan-sin-tacc', nombre: 'Pan sin TACC', nombre_display: 'Pan sin TACC', unidad: 'PAQUETE', equivalencia: 4, codigo_barras: '', categoria: 'Insumos', visible: true, info: 'Contar paquetes cerrados y unidades sueltas' },
  { id: 'queso-cheddar', nombre: 'Queso cheddar en fetas (barra)', nombre_display: 'Cheddar', unidad: 'BARRA', equivalencia: 1, codigo_barras: '', categoria: 'Insumos', visible: true, tipoSuelto: 'fraccion', info: 'Contar barras cerradas y sumar 0,25 por cada cuarto abierto' },
  { id: 'panceta', nombre: 'Panceta ahumada (pieza 1,5 kg)', nombre_display: 'Panceta', unidad: 'PIEZA', equivalencia: 1, codigo_barras: '', categoria: 'Insumos', visible: true, tipoSuelto: 'gramos', equivalenciaKg: 1.5, info: 'Piezas enteras en Cantidad y los gramos de la abierta en Sueltos (750 g = 750)' },
  { id: 'papas-congeladas', nombre: 'Papas congeladas (bolsa 2,5 kg)', nombre_display: 'Papas', unidad: 'BOLSA', equivalencia: 1, codigo_barras: '7790000000048', categoria: 'Insumos', visible: true, tipoSuelto: 'gramos', equivalenciaKg: 2.5, info: 'Bolsas cerradas y los gramos de la bolsa abierta' },
  { id: 'lomo', nombre: 'Lomo', nombre_display: 'Lomo', unidad: 'GRAMOS', equivalencia: 1, codigo_barras: '', categoria: 'Insumos', visible: true, info: 'Pesar todo y cargar el total en gramos' },
  { id: 'cebolla', nombre: 'Cebolla', nombre_display: 'Cebolla', unidad: 'KG', equivalencia: 1, codigo_barras: '', categoria: 'Insumos', visible: false, info: 'Cargar en kilos' },
  { id: 'harina', nombre: 'Harina 000 (bolsa 25 kg)', nombre_display: 'Harina', unidad: 'BOLSA', equivalencia: 1, codigo_barras: '', categoria: 'Almacen', visible: true, tipoSuelto: 'kg', equivalenciaKg: 25, info: 'Bolsas cerradas y los kilos de la abierta' },
  { id: 'aceite', nombre: 'Aceite de girasol 5 L', nombre_display: 'Aceite', unidad: 'CAJA', equivalencia: 4, codigo_barras: '7790000000055', categoria: 'Almacen', visible: true, info: 'Contar cajas cerradas y bidones sueltos' },
  { id: 'mayonesa', nombre: 'Mayonesa 3 kg', nombre_display: 'Mayonesa', unidad: 'CAJA', equivalencia: 4, codigo_barras: '', categoria: 'Almacen', visible: true, info: 'Contar cajas cerradas y frascos sueltos' },
  { id: 'ketchup-sobres', nombre: 'Ketchup en sobres', nombre_display: 'Ketchup sobres', unidad: 'CAJA', equivalencia: 200, codigo_barras: '', categoria: 'Almacen', visible: true, info: 'Contar cajas cerradas y sobres sueltos' },
  { id: 'sal-fina', nombre: 'Sal fina 1 kg', nombre_display: 'Sal', unidad: 'PACK', equivalencia: 10, codigo_barras: '', categoria: 'Almacen', visible: false, info: 'Contar packs cerrados y paquetes sueltos' },
  { id: 'gaseosa-cola-500', nombre: 'Gaseosa cola 500 ml', nombre_display: 'Cola 500', unidad: 'PACK', equivalencia: 12, codigo_barras: '7790000000062', categoria: 'Bebidas', visible: true, info: 'Contar packs cerrados y botellas sueltas' },
  { id: 'gaseosa-lima-500', nombre: 'Gaseosa lima limón 500 ml', nombre_display: 'Lima 500', unidad: 'PACK', equivalencia: 12, codigo_barras: '7790000000079', categoria: 'Bebidas', visible: true, info: 'Contar packs cerrados y botellas sueltas' },
  { id: 'agua-500', nombre: 'Agua sin gas 500 ml', nombre_display: 'Agua', unidad: 'PACK', equivalencia: 12, codigo_barras: '7790000000086', categoria: 'Bebidas', visible: true, info: 'Contar packs cerrados y botellas sueltas' },
  { id: 'cerveza-lata', nombre: 'Cerveza en lata 473 ml', nombre_display: 'Cerveza lata', unidad: 'PACK', equivalencia: 24, codigo_barras: '', categoria: 'Bebidas', visible: true, info: 'Contar packs cerrados y latas sueltas' },
  { id: 'barril-rubia', nombre: 'Barril cerveza rubia 30 L', nombre_display: 'Barril rubia', unidad: 'BARRIL', equivalencia: 1, codigo_barras: '', categoria: 'Barriles', visible: true, info: 'Barriles cerrados en Cantidad y pinchados en Sueltos' },
  { id: 'barril-ipa', nombre: 'Barril cerveza IPA 30 L', nombre_display: 'Barril IPA', unidad: 'BARRIL', equivalencia: 1, codigo_barras: '', categoria: 'Barriles', visible: true, info: 'Barriles cerrados en Cantidad y pinchados en Sueltos' },
  { id: 'caja-hamburguesa', nombre: 'Caja de cartón para hamburguesa', nombre_display: 'Caja burger', unidad: 'CAJA', equivalencia: 300, codigo_barras: '', categoria: 'Packaging', visible: true, info: 'Contar cajas cerradas y unidades sueltas' },
  { id: 'bolsa-delivery', nombre: 'Bolsa de papel para delivery', nombre_display: 'Bolsa delivery', unidad: 'PAQUETE', equivalencia: 100, codigo_barras: '', categoria: 'Packaging', visible: true, info: 'Contar paquetes cerrados y bolsas sueltas' },
  { id: 'servilletas', nombre: 'Servilletas de papel', nombre_display: 'Servilletas', unidad: 'CAJA', equivalencia: 20, codigo_barras: '', categoria: 'Packaging', visible: true, info: 'Contar cajas cerradas y paquetes sueltos' },
  { id: 'rollo-comandera', nombre: 'Rollo de papel térmico para comandera', nombre_display: 'Rollo comandera', unidad: 'ROLLO', equivalencia: 1, codigo_barras: '', categoria: 'Packaging', visible: true, info: 'Contar rollos' },
];
