import { Routes } from '@angular/router';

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
        loadComponent: () => import('./pages/admin-topics-page/admin-topics-page').then(m => m.AdminTopicsPage),
        title: 'Topics — TN English Admin',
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
        loadComponent: () => import('./pages/admin-vocabulary-page/admin-vocabulary-page').then((m) => m.AdminVocabularyPage),
        title: 'Vocabulary — TN English Admin',
      },
      {
        path: 'speaking',
        loadComponent: () => import('./pages/admin-speaking-page').then((m) => m.AdminSpeakingPage),
        title: 'Speaking — TN English Admin',
      },
      {
        path: 'dictation',
        loadComponent: () =>
          import('./pages/admin-dictation-page/admin-dictation-page').then(
            (m) => m.AdminDictationPageComponent,
          ),
        title: 'Dictation — TN English Admin',
      },
    ],
  },
];
