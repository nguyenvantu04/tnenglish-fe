import { Routes } from '@angular/router';
import type { AdminSpeakingPage } from './pages/admin-speaking-page/admin-speaking-page';

export const ADMIN_ROUTES: Routes = [
  {
    path: '',
    loadComponent: () =>
      import('./components/admin-layout/admin-layout').then((m) => m.AdminLayoutComponent),
    children: [
      { path: '', redirectTo: 'dashboard', pathMatch: 'full' },
      {
        path: 'dashboard',
        loadComponent: () =>
          import('./pages/admin-dashboard-page/admin-dashboard-page').then(
            (m) => m.AdminDashboardPageComponent,
          ),
        title: 'Dashboard — TN English Admin',
      },
      {
        path: 'users',
        loadComponent: () =>
          import('./pages/admin-users-page/admin-users-page').then(
            (m) => m.AdminUsersPageComponent,
          ),
        title: 'Users — TN English Admin',
      },
      {
        path: 'topics',
        redirectTo: 'vocabulary/categories',
        pathMatch: 'full',
      },
      {
        // Retired shared-category editor: keep old bookmarks usable without loading its CRUD.
        path: 'categories',
        redirectTo: 'dashboard',
        pathMatch: 'full',
      },
      {
        path: 'vocabulary',
        children: [
          { path: '', redirectTo: 'lessons', pathMatch: 'full' },
          {
            path: 'lessons',
            loadComponent: () =>
              import('./pages/admin-vocabulary-page/admin-vocabulary-page').then(
                (m) => m.AdminVocabularyPage,
              ),
          },
          {
            path: 'categories',
            loadComponent: () =>
              import('./pages/admin-topics-page/admin-topics-page').then((m) => m.AdminTopicsPage),
            data: { module: 'vocabulary' },
          },
        ],
        title: 'Vocabulary — TN English Admin',
      },
      {
        path: 'speaking',
        children: [
          { path: '', redirectTo: 'lessons', pathMatch: 'full' },
          {
            path: 'lessons',
            canDeactivate: [(component: AdminSpeakingPage) => component.canLeave()],
            loadComponent: () =>
              import('./pages/admin-speaking-page/admin-speaking-page').then(
                (m) => m.AdminSpeakingPage,
              ),
          },
          {
            path: 'categories',
            loadComponent: () =>
              import('./pages/admin-topics-page/admin-topics-page').then((m) => m.AdminTopicsPage),
            data: { module: 'speaking' },
          },
          {
            path: 'statistics-preview',
            loadComponent: () =>
              import('./preview/speaking-statistics-preview').then(
                (m) => m.SpeakingStatisticsPreviewComponent,
              ),
          },
          {
            path: 'statistics',
            loadComponent: () =>
              import('./pages/admin-speaking-page/admin-speaking-statistics-page').then(
                (m) => m.AdminSpeakingStatisticsPage,
              ),
          },
          {
            path: 'settings',
            loadComponent: () =>
              import('./pages/admin-speaking-page/admin-speaking-operations-page').then(
                (m) => m.AdminSpeakingOperationsPage,
              ),
            data: { view: 'settings' },
          },
        ],
        title: 'Speaking — TN English Admin',
      },
      {
        path: 'dictation',
        children: [
          { path: '', redirectTo: 'lessons', pathMatch: 'full' },
          {
            path: 'lessons',
            loadComponent: () =>
              import('./pages/admin-dictation-page/admin-dictation-page').then(
                (m) => m.AdminDictationPageComponent,
              ),
          },
          {
            path: 'categories',
            loadComponent: () =>
              import('./pages/admin-topics-page/admin-topics-page').then((m) => m.AdminTopicsPage),
            data: { module: 'dictation' },
          },
          {
            path: 'settings',
            loadComponent: () =>
              import('./pages/admin-dictation-page/admin-dictation-settings-page').then(
                (m) => m.AdminDictationSettingsPage,
              ),
          },
        ],
        title: 'Dictation — TN English Admin',
      },
      {
        path: 'shadowing',
        children: [
          { path: '', redirectTo: 'lessons', pathMatch: 'full' },
          {
            path: 'lessons',
            canDeactivate: [(component: { canLeave(): boolean }) => component.canLeave()],
            loadComponent: () =>
              import('./pages/admin-shadowing-page/admin-shadowing-page').then(
                (m) => m.AdminShadowingPage,
              ),
          },
          {
            path: 'categories',
            loadComponent: () =>
              import('./pages/admin-topics-page/admin-topics-page').then((m) => m.AdminTopicsPage),
            data: { module: 'shadowing' },
          },
          {
            path: 'settings',
            loadComponent: () =>
              import('./pages/admin-shadowing-page/admin-shadowing-settings-page').then(
                (m) => m.AdminShadowingSettingsPage,
              ),
          },
        ],
        title: 'Shadowing — TN English Admin',
      },
    ],
  },
];
