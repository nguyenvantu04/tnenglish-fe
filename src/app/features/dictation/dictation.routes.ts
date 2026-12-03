import { Routes } from '@angular/router';

export const DICTATION_ROUTES: Routes = [
  {
    path: '',
    loadComponent: () =>
      import('./pages/dictation-list-page/dictation-list-page').then(
        (m) => m.DictationListPageComponent,
      ),
    title: 'Nghe chép chính tả — TN English',
    data: { preloadLibrary: true },
  },
  {
    path: 'personal/:id',
    data: { personalMode: 'DICTATION', learnerShell: false },
    loadComponent: () =>
      import('./pages/dictation-practice-page/dictation-practice-page').then(
        (m) => m.DictationPracticePageComponent,
      ),
    canDeactivate: [
      (component: { canLeave(): boolean | Promise<boolean> }) => component.canLeave(),
    ],
    title: 'Dictation — TN English',
  },
  {
    path: ':id',
    data: { learnerShell: false },
    loadComponent: () =>
      import('./pages/dictation-practice-page/dictation-practice-page').then(
        (m) => m.DictationPracticePageComponent,
      ),
    title: 'Luyện nghe — TN English',
  },
];
