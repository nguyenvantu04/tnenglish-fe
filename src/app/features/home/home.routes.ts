import { Routes } from '@angular/router';

const PLACEHOLDER_HOME_FEATURES = [
  { path: 'dictionary', labelKey: 'sidebar.aiDictionary' },
  { path: 'leaderboard', labelKey: 'sidebar.leaderboard' },
  { path: 'stats', labelKey: 'sidebar.progress' },
] as const;

export const HOME_ROUTES: Routes = [
  {
    path: '',
    pathMatch: 'full',
    loadComponent: () => import('./pages/home-page/home-page').then((m) => m.HomePageComponent),
    title: 'Trang chủ — TN English',
    data: { preloadLibrary: true },
  },
  {
    path: 'profile',
    loadComponent: () =>
      import('../user/pages/profile-page/profile-page').then((m) => m.ProfilePageComponent),
    title: 'Hồ sơ — TN English',
  },
  {
    path: 'dictation',
    data: { preloadLibrary: true },
    loadChildren: () => import('../dictation/dictation.routes').then((m) => m.DICTATION_ROUTES),
  },
  {
    path: 'shadowing',
    data: { preloadLibrary: true },
    loadChildren: () => import('../shadowing/shadowing.routes').then((m) => m.SHADOWING_ROUTES),
  },
  {
    path: 'reading',
    data: { preloadLibrary: true },
    loadChildren: () => import('../reading/reading.routes').then((m) => m.READING_ROUTES),
  },
  {
    path: 'writing',
    data: { preloadLibrary: true },
    loadChildren: () => import('../writing/writing.routes').then((m) => m.WRITING_ROUTES),
  },
  {
    path: 'speaking',
    data: { preloadLibrary: true },
    loadChildren: () => import('../speaking/speaking.routes').then((m) => m.SPEAKING_ROUTES),
  },
  {
    path: 'wordlist',
    data: { preloadLibrary: true },
    loadComponent: () => import('../wordlist/pages/wordlist-page').then((m) => m.WordlistPage),
    title: 'Sổ từ của tôi — TN English',
  },
  {
    path: 'videos',
    loadChildren: () =>
      import('../personal-media/personal-media.routes').then((m) => m.PERSONAL_MEDIA_ROUTES),
    title: 'Nội dung của tôi — TN English',
  },
  {
    path: 'plan-usage',
    loadComponent: () => import('../premium/pages/plan-usage-page/plan-usage-page').then((m) => m.PlanUsagePage),
    title: 'Gói và mức sử dụng — TN English',
  },
  {
    path: 'premium',
    loadChildren: () => import('../premium/premium.routes').then((m) => m.PREMIUM_ROUTES),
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
