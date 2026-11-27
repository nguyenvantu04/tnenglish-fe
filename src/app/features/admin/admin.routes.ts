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
        path: 'categories',
        loadComponent: () =>
          import('./pages/admin-categories-page/admin-categories-page').then(
            (m) => m.AdminCategoriesPageComponent,
          ),
        title: 'Categories — TN English Admin',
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
            path: 'statistics',
            loadComponent: () =>
              import('./pages/admin-speaking-page/admin-speaking-operations-page').then(
                (m) => m.AdminSpeakingOperationsPage,
              ),
            data: { view: 'statistics' },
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
        ],
        title: 'Shadowing — TN English Admin',
      },
    ],
  },
];
