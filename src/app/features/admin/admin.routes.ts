import { inject } from '@angular/core';
import { CanDeactivateFn, Routes } from '@angular/router';
import { AuthService } from '../../core/services/auth.service';

/** Dirty-state prompts protect an authenticated edit, not a revoked privileged view. */
const canLeaveAdmin: CanDeactivateFn<{ canLeave(): boolean | Promise<boolean> }> = (component) =>
  !inject(AuthService).isAuthenticated() || component.canLeave();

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
        path: 'ai-connections',
        loadComponent: () =>
          import('./pages/admin-ai-connections-page/admin-ai-connections-page').then(
            (m) => m.AdminAiConnectionsPage,
          ),
        canDeactivate: [canLeaveAdmin],
      },
      {
        path: 'users',
        loadComponent: () =>
          import('./pages/admin-users-page/admin-users-page').then(
            (m) => m.AdminUsersPageComponent,
          ),
        canDeactivate: [canLeaveAdmin],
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
        path: 'writing',
        children: [
          { path: '', redirectTo: 'lessons', pathMatch: 'full' },
          {
            path: 'lessons',
            loadComponent: () =>
              import('./pages/admin-writing-page/admin-writing-list').then(
                (m) => m.AdminWritingList,
              ),
            canDeactivate: [canLeaveAdmin],
          },
          {
            path: 'lessons/new',
            loadComponent: () =>
              import('./pages/admin-writing-page/admin-writing-editor').then(
                (m) => m.AdminWritingEditor,
              ),
            canDeactivate: [canLeaveAdmin],
          },
          {
            path: 'lessons/:lessonId/edit',
            loadComponent: () =>
              import('./pages/admin-writing-page/admin-writing-editor').then(
                (m) => m.AdminWritingEditor,
              ),
            canDeactivate: [canLeaveAdmin],
          },
          {
            path: 'categories',
            loadComponent: () =>
              import('./pages/admin-topics-page/admin-topics-page').then((m) => m.AdminTopicsPage),
            data: { module: 'writing' },
          },
        ],
      },
      {
        path: 'reading',
        children: [
          { path: '', redirectTo: 'lessons', pathMatch: 'full' },
          {
            path: 'lessons',
            loadComponent: () =>
              import('./pages/admin-reading-page/admin-reading-list').then(
                (m) => m.AdminReadingList,
              ),
          },
          {
            path: 'lessons/new',
            loadComponent: () =>
              import('./pages/admin-reading-page/admin-reading-editor').then(
                (m) => m.AdminReadingEditor,
              ),
            canDeactivate: [canLeaveAdmin],
          },
          {
            path: 'lessons/:lessonId/edit',
            loadComponent: () =>
              import('./pages/admin-reading-page/admin-reading-editor').then(
                (m) => m.AdminReadingEditor,
              ),
            canDeactivate: [canLeaveAdmin],
          },
          {
            path: 'categories',
            loadComponent: () =>
              import('./pages/admin-topics-page/admin-topics-page').then((m) => m.AdminTopicsPage),
            data: { module: 'reading' },
          },
        ],
      },
      {
        path: 'speaking',
        children: [
          { path: '', redirectTo: 'lessons', pathMatch: 'full' },
          {
            path: 'lessons',
            canDeactivate: [canLeaveAdmin],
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
            canDeactivate: [canLeaveAdmin],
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
            canDeactivate: [canLeaveAdmin],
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
            canDeactivate: [canLeaveAdmin],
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
            canDeactivate: [canLeaveAdmin],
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
            canDeactivate: [canLeaveAdmin],
          },
        ],
        title: 'Shadowing — TN English Admin',
      },
    ],
  },
];
