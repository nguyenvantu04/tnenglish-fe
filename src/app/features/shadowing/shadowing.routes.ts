import { Routes } from '@angular/router';

export const SHADOWING_ROUTES: Routes = [
  {
    path: '',
    loadComponent: () =>
      import('./pages/shadowing-list-page/shadowing-list-page').then(
        (m) => m.ShadowingListPageComponent,
      ),
    title: 'Shadowing — TN English',
  },
  {
    path: ':id',
    canDeactivate: [(component: { canLeave(): boolean }) => component.canLeave()],
    loadComponent: () =>
      import('./pages/shadowing-practice-page/shadowing-practice-page').then(
        (m) => m.ShadowingPracticePageComponent,
      ),
    title: 'Luyện shadowing — TN English',
  },
];
