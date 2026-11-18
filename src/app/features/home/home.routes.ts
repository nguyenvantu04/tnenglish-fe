import { Routes } from '@angular/router';

const PLACEHOLDER_HOME_FEATURES = [
    { path: 'speaking', labelKey: 'sidebar.speakingPractice' },
    { path: 'videos', labelKey: 'sidebar.myVideos' },
    { path: 'dictionary', labelKey: 'sidebar.aiDictionary' },
    { path: 'leaderboard', labelKey: 'sidebar.leaderboard' },
    { path: 'stats', labelKey: 'sidebar.stats' },
] as const;

export const HOME_ROUTES: Routes = [
    {
        path: '',
        pathMatch: 'full',
        loadComponent: () =>
            import('./pages/home-page/home-page').then((m) => m.HomePageComponent),
        title: 'Trang chủ — TN English',
    },
    {
        path: 'profile',
        loadComponent: () =>
            import('../user/pages/profile-page/profile-page').then((m) => m.ProfilePageComponent),
        title: 'Hồ sơ — TN English',
    },
    {
        path: 'dictation',
        loadChildren: () =>
            import('../dictation/dictation.routes').then((m) => m.DICTATION_ROUTES),
    },
    {
        path: 'shadowing',
        loadChildren: () =>
            import('../shadowing/shadowing.routes').then((m) => m.SHADOWING_ROUTES),
    },
    {
        path: 'wordlist',
        loadComponent: () =>
            import('../wordlist/pages/wordlist-page').then((m) => m.WordlistPage),
        title: 'Sổ từ của tôi — TN English',
    },
    {
        path: 'premium',
        loadChildren: () =>
            import('../premium/premium.routes').then((m) => m.PREMIUM_ROUTES),
    },
    ...PLACEHOLDER_HOME_FEATURES.map(({ path, labelKey }) => ({
        path,
        loadComponent: () =>
            import('./pages/home-feature-placeholder-page/home-feature-placeholder-page').then(
                (m) => m.HomeFeaturePlaceholderPageComponent,
            ),
        title: 'Tính năng đang phát triển — TN English',
        data: {
            featureLabelKey: labelKey,
        },
    })),
];
