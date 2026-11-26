# Control de Stock

App para Android con la que cada sucursal de una empresa carga el conteo de stock desde el celular. La hice para la empresa donde trabajo, que tiene 4 sucursales: antes el conteo se hacía a mano en planillas y después había que juntarlas y revisarlas. Hoy cada encargado carga el stock en la app y la administración lo ve en un solo lugar.

Este repositorio es una copia del proyecto con datos de ejemplo: la empresa, las sucursales y el catálogo de insumos son inventados.

<p>
  <img src="capturas/01-configuracion.jpg" width="200" alt="Configuración inicial">
  <img src="capturas/02-inicio.jpg" width="200" alt="Inicio">
  <img src="capturas/03-conteo.jpg" width="200" alt="Conteo de stock">
</p>
<p>
  <img src="capturas/04-cargar-insumo.jpg" width="200" alt="Carga de un insumo">
  <img src="capturas/05-revision.jpg" width="200" alt="Revisión antes de finalizar">
  <img src="capturas/06-finalizado.jpg" width="200" alt="Stock finalizado">
</p>

## Qué hace

- **Conteo guiado:** el encargado elige el tipo de stock y recorre la lista de insumos. Cada uno se carga en paquetes cerrados más unidades sueltas, en gramos o en kilos, según cómo se cuente ese insumo.
- **Código de barras:** con la cámara se escanea un producto y la app salta directo a ese insumo.
- **Chequeo antes de finalizar:** avisa si faltan insumos, si una cantidad parece cargada en otra unidad (por ejemplo kilos en vez de gramos) o si es muy distinta a la del último stock.
- **Funciona sin internet:** los stocks se guardan en el teléfono y se suben solos a la base cuando vuelve la conexión.
- **Usuarios y roles:** el administrador ve todas las sucursales y cada encargado solo la suya. Los permisos los controla la propia base de datos con reglas RLS.
- **Catálogo central:** el administrador edita los insumos y los cambios llegan a todos los teléfonos.
- **Avisos de pedidos:** la administración avisa que mandó mercadería a una sucursal y el encargado confirma si llegó bien o reporta un problema, en tiempo real.
- **Panel de administración:** alta y bloqueo de usuarios, versiones nuevas de la app y un modo de emergencia que desconecta todos los teléfonos de la nube.
- **Exportación a Excel** de cada stock.

## Tecnologías

- **App:** Angular 18 y TypeScript, con Tailwind CSS
- **Android:** Capacitor
- **Base de datos y login:** Supabase (PostgreSQL, Auth, Realtime, Storage y una Edge Function)
- **Escaneo:** ZXing
- **Excel:** SheetJS
- **Pruebas de la base:** PGlite (PostgreSQL en memoria)

## Estructura

```
frontend/                 App Angular + proyecto Android (Capacitor)
  src/app/core/           Modelos, servicios, chequeo del stock y conexión con Supabase
  src/app/features/       Pantallas (inicio, escáner, historial, catálogo, panel, etc.)
backend/
  db/schema.sql           Esquema de la base con las reglas de acceso (RLS)
  db/generar_supabase.js  Arma supabase.sql a partir del esquema
  db/migraciones/         Cambios aplicados sobre una base ya creada
  db/probar_*.js          Pruebas de permisos y del esquema
  supabase/functions/     Edge Function para administrar usuarios
scripts/                  Catálogo de fábrica, íconos y pruebas de la lógica de la app
build-apk.ps1             Compila el APK en un paso
```

## Cómo correrlo

1. Crear un proyecto en Supabase y ejecutar `backend/db/supabase.sql` en el SQL Editor.
2. Copiar `frontend/src/app/core/nube/supabase.config.example.ts` como `supabase.config.ts` y completar la URL y la publishable key del proyecto.
3. Instalar y levantar la app:

```bash
cd frontend
npm install
npm start
```

La app también funciona sin cuenta: sin iniciar sesión, los stocks quedan guardados solo en el teléfono.

Para generar el APK hacen falta Android Studio y su SDK:

```powershell
.\build-apk.ps1
```

## Pruebas

```bash
# Esquema y permisos de la base (corren sobre PostgreSQL en memoria)
cd backend
npm install
npm run test:db
npm run test:supabase

# Lógica de la app (chequeo del stock, errores, sincronización)
cd ../frontend
npm run test:chequeo
npm run test:errores
npm run test:stocks
```

## Autor

Fabrizio Lasas, estudiante de la Tecnicatura en Programación de Sistemas (UCES). [LinkedIn](https://www.linkedin.com/in/fabriziolasas)
