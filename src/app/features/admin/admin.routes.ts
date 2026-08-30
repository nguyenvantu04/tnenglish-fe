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
        path: 'categories',
        loadComponent: () =>
          import('./pages/admin-categories-page/admin-categories-page').then(
            (m) => m.AdminCategoriesPageComponent,
          ),
        title: 'Categories — TN English Admin',
      },
      {
        path: 'vocabulary-sets',
        loadComponent: () =>
          import('./pages/admin-vocabulary-sets-page/admin-vocabulary-sets-page').then(
            (m) => m.AdminVocabularySetsPageComponent,
          ),
        title: 'Vocabulary Sets — TN English Admin',
      },
      {
        path: 'word-sets',
        loadComponent: () =>
          import('./pages/admin-word-sets-page/admin-word-sets-page').then(
            (m) => m.AdminWordSetsPageComponent,
          ),
        title: 'Word Sets — TN English Admin',
      },
      {
        path: 'vocabularies',
        loadComponent: () =>
          import('./pages/admin-vocabularies-page/admin-vocabularies-page').then(
            (m) => m.AdminVocabulariesPageComponent,
          ),
        title: 'Vocabularies — TN English Admin',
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
