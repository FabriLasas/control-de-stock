// Genera el Excel del catálogo de fábrica (el mismo formato que "Descargar
// catálogo actual" en la app) a partir de frontend/src/app/core/data/catalogo-insumos.ts.
// Uso: node scripts/exportar-catalogo.js   → deja catalogo_insumos.xlsx junto al APK.
// Normalmente no se corre solo: lo llama scripts/catalogo-desde-bd.js (y este, build-apk.ps1).
const fs = require('fs');
const path = require('path');

const raiz = path.join(__dirname, '..');
const XLSX = require(path.join(raiz, 'frontend', 'node_modules', 'xlsx'));

const src = fs.readFileSync(path.join(raiz, 'frontend', 'src', 'app', 'core', 'data', 'catalogo-insumos.ts'), 'utf8');
const literal = src.slice(src.indexOf('= [') + 2, src.lastIndexOf('];') + 1);
const catalogo = new Function(`return ${literal}`)();

const TIPO_SUELTO = { gramos: 'Gramos', kg: 'Kilos', fraccion: 'Fracción' };

const filas = catalogo.map((item) => ({
  Insumo: item.nombre,
  NombreMostrado: item.nombre_display,
  Unidad: item.unidad,
  Equivalencia: item.equivalencia,
  CodigoBarras: item.codigo_barras,
  Categoria: item.categoria,
  Visible: item.visible ? 'Si' : 'No',
  TipoSuelto: TIPO_SUELTO[item.tipoSuelto] ?? (item.sueltoEnGramos ? 'Gramos' : 'Unidades'),
  EquivalenciaKg: item.equivalenciaKg ?? '',
  Informacion: item.info ?? '',
}));

const hoja = XLSX.utils.json_to_sheet(filas);
hoja['!cols'] = [{ wch: 42 }, { wch: 24 }, { wch: 12 }, { wch: 12 }, { wch: 16 }, { wch: 16 }, { wch: 10 }, { wch: 14 }, { wch: 14 }, { wch: 60 }];

const libro = XLSX.utils.book_new();
XLSX.utils.book_append_sheet(libro, hoja, 'Catalogo');

const salida = path.join(raiz, 'catalogo_insumos.xlsx');
XLSX.writeFile(libro, salida);
console.log(`Listo: ${salida} (${catalogo.length} insumos)`);
