// Abre el panel de administración en esta PC: sirve la app ya compilada
// (frontend/dist/...) en http://localhost:4300 y abre el navegador en /panel.
// Solo escucha en esta PC (127.0.0.1): nadie de la red lo puede abrir.
// Si la app no está compilada, la compila primero.
//
// Uso: doble clic en "Panel Control de Stock.bat" (en la carpeta del proyecto),
// o:   node scripts/panel-local.js
const http = require('http');
const fs = require('fs');
const path = require('path');
const { execSync, exec } = require('child_process');

const PUERTO = 4300;
const raiz = path.join(__dirname, '..');
const carpeta = path.join(raiz, 'frontend', 'dist', 'stock-restaurante-frontend', 'browser');

const TIPOS = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
};

if (!fs.existsSync(path.join(carpeta, 'index.html'))) {
  console.log('La app no está compilada todavía: compilando (tarda un minuto)...');
  execSync('npx ng build --configuration production', { cwd: path.join(raiz, 'frontend'), stdio: 'inherit' });
}

const servidor = http.createServer((req, res) => {
  const ruta = decodeURIComponent((req.url || '/').split('?')[0]);
  let archivo = path.normalize(path.join(carpeta, ruta));
  // Nada fuera de la carpeta de la app; las rutas de la app (/panel/...) devuelven index.html.
  if (!archivo.startsWith(carpeta) || !fs.existsSync(archivo) || fs.statSync(archivo).isDirectory()) {
    archivo = path.join(carpeta, 'index.html');
  }
  res.writeHead(200, {
    'Content-Type': TIPOS[path.extname(archivo)] || 'application/octet-stream',
    'Cache-Control': archivo.endsWith('index.html') ? 'no-cache' : 'max-age=31536000',
  });
  fs.createReadStream(archivo).pipe(res);
});

servidor.on('error', (e) => {
  if (e.code === 'EADDRINUSE') {
    // Ya estaba abierto (otra ventana): solo se abre el navegador.
    abrirNavegador();
    console.log('El panel ya estaba corriendo: se abrió en el navegador.');
    setTimeout(() => process.exit(0), 1500);
  } else {
    console.error('No se pudo abrir el panel:', e.message);
    process.exit(1);
  }
});

servidor.listen(PUERTO, '127.0.0.1', () => {
  console.log(`Panel de Control de Stock en http://localhost:${PUERTO}/panel`);
  console.log('Dejá esta ventana abierta mientras lo usás. Para cerrarlo, cerrá esta ventana.');
  abrirNavegador();
});

function abrirNavegador() {
  if (process.env.PANEL_SIN_NAVEGADOR) return;
  exec(`start "" "http://localhost:${PUERTO}/panel"`);
}
