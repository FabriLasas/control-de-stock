// El catálogo que trae la app de fábrica (y el Excel que acompaña cada APK) sale
// SIEMPRE del catálogo central de la base: backend/db/catalogo-central.json, que
// se exporta de la tabla `insumos` (sin los dados de baja, en el orden del panel)
// justo antes de armar cada versión.
// Uso: node scripts/catalogo-desde-bd.js
//   → reescribe frontend/src/app/core/data/catalogo-insumos.ts
//   → deja catalogo_insumos.xlsx junto al APK (vía exportar-catalogo.js)
const fs = require('fs');
const path = require('path');

const raiz = path.join(__dirname, '..');
const origen = path.join(raiz, 'backend', 'db', 'catalogo-central.json');
const { exportado, catalogo } = JSON.parse(fs.readFileSync(origen, 'utf8'));

if (!Array.isArray(catalogo) || !catalogo.length) throw new Error(`${origen} no tiene insumos.`);
const ids = new Set();
for (const item of catalogo) {
  if (!item.id || !item.nombre) throw new Error(`Insumo sin id o nombre: ${JSON.stringify(item)}`);
  if (ids.has(item.id)) throw new Error(`IdInsumo repetido: ${item.id}`);
  ids.add(item.id);
  if (!(Number(item.equivalencia) > 0)) throw new Error(`Equivalencia inválida en ${item.nombre}`);
}

const texto = (s) => `'${String(s).replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;
const linea = (i) => {
  const campos = [
    `id: ${texto(i.id)}`,
    `nombre: ${texto(i.nombre)}`,
    `nombre_display: ${texto(i.nombre_display ?? '')}`,
    `unidad: ${texto(i.unidad ?? '')}`,
    `equivalencia: ${Number(i.equivalencia)}`,
    `codigo_barras: ${texto(i.codigo_barras ?? '')}`,
    `categoria: ${texto(i.categoria ?? '')}`,
    `visible: ${i.visible !== false}`,
  ];
  if (i.tipoSuelto) campos.push(`tipoSuelto: ${texto(i.tipoSuelto)}`);
  if (i.equivalenciaKg) campos.push(`equivalenciaKg: ${Number(i.equivalenciaKg)}`);
  if (i.info) campos.push(`info: ${texto(i.info)}`);
  return `  { ${campos.join(', ')} },`;
};

const ts = `import { ItemCatalogo } from '../models/producto.model';

/**
 * Catálogo de fábrica ("Restablecer al catálogo de fábrica" en Ajustes, y el que
 * usa un teléfono sin sesión). Es una copia del catálogo central de la base,
 * exportado el ${exportado}: NO se edita a mano, se regenera con
 * scripts/catalogo-desde-bd.js a partir de backend/db/catalogo-central.json.
 * \`equivalencia\` es la cantidad de unidades sueltas que contiene un paquete/caja
 * completo (ej. 1 CAJA de Medallón de carne = 60 unidades); ver \`calcularTotalItem\`.
 */
export const CATALOGO_INSUMOS: ItemCatalogo[] = [
${catalogo.map(linea).join('\n')}
];
`;

const destino = path.join(raiz, 'frontend', 'src', 'app', 'core', 'data', 'catalogo-insumos.ts');
fs.writeFileSync(destino, ts, 'utf8');
console.log(`Listo: ${destino} (${catalogo.length} insumos, ${catalogo.filter((i) => i.visible !== false).length} visibles, exportado ${exportado})`);

require('./exportar-catalogo.js');
