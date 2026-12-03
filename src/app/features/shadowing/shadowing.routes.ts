import { Routes } from '@angular/router';

export const SHADOWING_ROUTES: Routes = [
  {
    path: '',
    loadComponent: () =>
      import('./pages/shadowing-list-page/shadowing-list-page').then(
        (m) => m.ShadowingListPageComponent,
      ),
    data: { preloadLibrary: true },
    title: 'Shadowing — TN English',
  },
  {
    path: 'personal/:id',
    data: { personalMode: 'SHADOWING', learnerShell: false },
    canDeactivate: [
      (component: { canLeave(): boolean | Promise<boolean> }) => component.canLeave(),
    ],
    loadComponent: () =>
      import('./pages/shadowing-practice-page/shadowing-practice-page').then(
        (m) => m.ShadowingPracticePageComponent,
      ),
    title: 'Shadowing — TN English',
  },
  {
    path: ':id',
    data: { learnerShell: false },
    canDeactivate: [
      (component: { canLeave(): boolean | Promise<boolean> }) => component.canLeave(),
    ],
    loadComponent: () =>
      import('./pages/shadowing-practice-page/shadowing-practice-page').then(
        (m) => m.ShadowingPracticePageComponent,
      ),
    title: 'Luyện shadowing — TN English',
  },
];
