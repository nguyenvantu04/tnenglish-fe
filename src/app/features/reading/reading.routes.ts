import { Routes } from '@angular/router';
import type { ReadingPracticePage } from './pages/reading-practice-page';

export const READING_ROUTES: Routes = [
  {
    path: '',
    data: { preloadLibrary: true },
    loadComponent: () => import('./reading-layout').then((m) => m.ReadingLayout),
    children: [
      {
        path: '',
        loadComponent: () =>
          import('./pages/reading-library-page').then((m) => m.ReadingLibraryPage),
        data: { titleKey: 'reading.title', preloadLibrary: true },
      },
      {
        path: 'history',
        loadComponent: () =>
          import('./pages/reading-history-page').then((m) => m.ReadingHistoryPage),
        data: { titleKey: 'reading.history' },
      },
      {
        path: 'lessons/:lessonId',
        loadComponent: () => import('./pages/reading-detail-page').then((m) => m.ReadingDetailPage),
        data: { titleKey: 'reading.detail' },
      },
      {
        path: 'attempts/:attemptId/result',
        loadComponent: () => import('./pages/reading-result-page').then((m) => m.ReadingResultPage),
        data: { titleKey: 'reading.resultTitle', readingWorkspace: true, pageMotion: false },
      },
      {
        path: 'attempts/:attemptId',
        loadComponent: () =>
          import('./pages/reading-practice-page').then((m) => m.ReadingPracticePage),
        canDeactivate: [(component: ReadingPracticePage) => component.canLeave()],
        data: { titleKey: 'reading.title', readingWorkspace: true, pageMotion: false },
      },
    ],
  },
];
