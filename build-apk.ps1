# Arma el APK de "Control de Stock":
# 0) catalogo de fabrica, 1) build de produccion de Angular, 2) sync de Capacitor, 3) Gradle.
# El .apk final queda en la raiz del proyecto como ControlDeStock.apk.
#
# Necesita JAVA_HOME y ANDROID_HOME. Si no estan definidos, usa las rutas que deja
# Android Studio por defecto en Windows.

$ErrorActionPreference = "Stop"

if (-not $env:JAVA_HOME) { $env:JAVA_HOME = "$env:LOCALAPPDATA\Programs\Android Studio\jbr" }
if (-not $env:ANDROID_HOME) { $env:ANDROID_HOME = "$env:LOCALAPPDATA\Android\Sdk" }
$env:ANDROID_SDK_ROOT = $env:ANDROID_HOME

$root = $PSScriptRoot

# Los comandos externos (npx, gradlew) no cortan el script solos si fallan:
# sin esto, un build roto igual copiaria el APK viejo como si fuera el nuevo.
function Exigir([string]$paso) {
  if ($LASTEXITCODE -ne 0) { throw "Fallo: $paso (codigo $LASTEXITCODE). No se genero el APK." }
}

# El catalogo de fabrica y el Excel del catalogo salen del catalogo central de la base
# (backend\db\catalogo-central.json, exportado de Supabase antes de cada version).
Write-Host "== 0/3 Catalogo desde la base ==" -ForegroundColor Cyan
node "$root\scripts\catalogo-desde-bd.js"
Exigir "catalogo desde la base"

Set-Location "$root\frontend"

Write-Host "== 1/3 Build Angular (produccion) ==" -ForegroundColor Cyan
npx ng build --configuration production
Exigir "build de Angular"

Write-Host "== 2/3 Sync Capacitor -> Android ==" -ForegroundColor Cyan
npx cap sync android
Exigir "sync de Capacitor"

Write-Host "== 3/3 Compilar APK con Gradle ==" -ForegroundColor Cyan
Set-Location "$root\frontend\android"
& ".\gradlew.bat" assembleDebug
Exigir "compilacion con Gradle"

$apk = "$root\frontend\android\app\build\outputs\apk\debug\app-debug.apk"
Copy-Item $apk "$root\ControlDeStock.apk" -Force

Write-Host "`nListo: $root\ControlDeStock.apk" -ForegroundColor Green
