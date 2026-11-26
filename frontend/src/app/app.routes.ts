import { Routes } from '@angular/router';
import { perfilGuard } from './core/guards/perfil.guard';
import { stockEnVivoGuard } from './core/guards/stock-en-vivo.guard';
import { cargaEnCursoGuard } from './core/guards/carga-en-curso.guard';

export const routes: Routes = [
  { path: '', redirectTo: 'inicio', pathMatch: 'full' },
  {
    // Pantalla principal: qué stock toca hoy, Stock en vivo, avisos y sincronización.
    path: 'inicio',
    canActivate: [perfilGuard],
    loadComponent: () => import('./features/inicio/inicio.component').then((m) => m.InicioComponent),
  },
  {
    path: 'perfil',
    loadComponent: () => import('./features/perfil/perfil.component').then((m) => m.PerfilComponent),
  },
  {
    path: 'escaner',
    canActivate: [perfilGuard],
    // Un stock a medio cargar vive en memoria: pregunta antes de salir.
    canDeactivate: [cargaEnCursoGuard],
    loadComponent: () =>
      import('./features/scanner/scanner.component').then((m) => m.ScannerComponent),
  },
  {
    path: 'dashboard',
    canActivate: [perfilGuard],
    loadComponent: () =>
      import('./features/dashboard/dashboard.component').then((m) => m.DashboardComponent),
  },
  {
    path: 'configuracion',
    canActivate: [perfilGuard],
    loadComponent: () =>
      import('./features/configuracion/configuracion.component').then((m) => m.ConfiguracionComponent),
  },
  {
    // Sin perfilGuard: se puede iniciar sesión desde la pantalla de bienvenida.
    path: 'configuracion/cuenta',
    loadComponent: () => import('./features/cuenta/cuenta.component').then((m) => m.CuentaComponent),
  },
  {
    // Sin perfilGuard: en una emergencia tiene que poder abrirse siempre.
    path: 'configuracion/emergencia',
    loadComponent: () => import('./features/emergencia/emergencia.component').then((m) => m.EmergenciaComponent),
  },
  {
    path: 'configuracion/alertas',
    canActivate: [perfilGuard],
    loadComponent: () => import('./features/alertas/alertas.component').then((m) => m.AlertasComponent),
  },
  {
    path: 'configuracion/backup',
    canActivate: [perfilGuard],
    loadComponent: () => import('./features/backup/backup.component').then((m) => m.BackupComponent),
  },
  {
    path: 'configuracion/catalogo',
    canActivate: [perfilGuard],
    loadComponent: () => import('./features/catalogo/catalogo.component').then((m) => m.CatalogoComponent),
  },
  {
    path: 'configuracion/aspecto',
    canActivate: [perfilGuard],
    loadComponent: () => import('./features/temas/temas.component').then((m) => m.TemasComponent),
  },
  {
    path: 'configuracion/personalizados',
    canActivate: [perfilGuard],
    loadComponent: () => import('./features/personalizados/personalizados.component').then((m) => m.PersonalizadosComponent),
  },
  {
    path: 'configuracion/tutoriales',
    canActivate: [perfilGuard],
    loadComponent: () => import('./features/tutoriales/tutoriales.component').then((m) => m.TutorialesComponent),
  },
  {
    path: 'configuracion/funciones-adicionales',
    canActivate: [perfilGuard],
    loadComponent: () =>
      import('./features/funciones-adicionales/funciones-adicionales.component').then(
        (m) => m.FuncionesAdicionalesComponent
      ),
  },
  {
    // Sin perfilGuard: sin sesión la pantalla misma invita a iniciarla.
    path: 'avisos',
    loadComponent: () => import('./features/avisos/avisos.component').then((m) => m.AvisosComponent),
  },
  {
    path: 'stock-en-vivo',
    canActivate: [perfilGuard, stockEnVivoGuard],
    loadComponent: () =>
      import('./features/stock-en-vivo/stock-en-vivo.component').then((m) => m.StockEnVivoComponent),
  },
  {
    // Panel de administración para la PC (usuarios y catálogo). Tiene su propio login y es solo para admins.
    path: 'panel',
    loadComponent: () => import('./features/panel/panel.component').then((m) => m.PanelComponent),
    children: [
      { path: '', redirectTo: 'stocks', pathMatch: 'full' },
      {
        path: 'usuarios',
        loadComponent: () => import('./features/panel/panel-usuarios.component').then((m) => m.PanelUsuariosComponent),
      },
      {
        path: 'stocks',
        loadComponent: () => import('./features/panel/panel-stocks.component').then((m) => m.PanelStocksComponent),
      },
      {
        path: 'avisos',
        loadComponent: () => import('./features/panel/panel-avisos.component').then((m) => m.PanelAvisosComponent),
      },
      {
        path: 'catalogo',
        loadComponent: () => import('./features/panel/panel-catalogo.component').then((m) => m.PanelCatalogoComponent),
      },
    ],
  },
  { path: '**', redirectTo: 'inicio' },
];
