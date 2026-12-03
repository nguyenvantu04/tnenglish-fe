import { Routes } from '@angular/router';

export const SPEAKING_ROUTES: Routes = [
  {
    path: '',
    loadComponent: () => import('./pages/speaking-library-page').then((m) => m.SpeakingLibraryPage),
    title: 'Luyện nói — TN English',
    data: { preloadLibrary: true },
  },
  {
    path: 'history',
    loadComponent: () => import('./pages/speaking-history-page').then((m) => m.SpeakingHistoryPage),
    title: 'Lịch sử luyện nói — TN English',
  },
  {
    path: 'scenarios/:id',
    loadComponent: () => import('./pages/speaking-detail-page').then((m) => m.SpeakingDetailPage),
    title: 'Tình huống luyện nói — TN English',
  },
  {
    path: 'sessions/:id',
    data: { learnerShell: false },
    loadComponent: () => import('./pages/speaking-room-page').then((m) => m.SpeakingRoomPage),
    title: 'Phòng luyện nói — TN English',
  },
  {
    path: 'sessions/:id/report',
    loadComponent: () => import('./pages/speaking-report-page').then((m) => m.SpeakingReportPage),
    title: 'Báo cáo luyện nói — TN English',
  },
];
