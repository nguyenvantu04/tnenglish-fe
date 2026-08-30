import { Routes } from '@angular/router';

export const VOCAB_ROUTES: Routes = [
    {
        path: '',
        loadComponent: () =>
            import('./pages/vocab-practice-page/vocab-practice-page').then((m) => m.VocabPracticePageComponent),
        title: 'Luyện từ vựng — TN English',
    },
    {
        path: ':slug/:wordSetId',
        loadComponent: () =>
            import('./pages/word-set-detail-page/word-set-detail-page').then((m) => m.WordSetDetailPageComponent),
        title: 'Chi tiết nhóm từ — TN English',
    },
    {
        path: ':slug',
        loadComponent: () =>
            import('./pages/vocab-set-detail-page/vocab-set-detail-page').then((m) => m.VocabSetDetailPageComponent),
        title: 'Chi tiết bộ từ — TN English',
    },
];
