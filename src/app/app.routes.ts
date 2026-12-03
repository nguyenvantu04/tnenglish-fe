import { Routes } from '@angular/router';
import { authGuard } from './core/guards/auth.guard';
import { adminGuard } from './core/guards/admin.guard';

export const routes: Routes = [
  {
    path: 'shared/word-sets/:token',
    loadComponent: () =>
      import('./features/wordlist/pages/shared-word-set-page').then((m) => m.SharedWordSetPage),
    data: { titleKey: 'wordlist.shared.title' },
  },
  {
    path: 'preview/dictation',
    loadComponent: () =>
      import('./features/dictation/preview/dictation-preview').then(
        (m) => m.DictationPreviewComponent,
      ),
    title: 'Dictation Preview — TN English',
  },
  {
    path: 'preview/speaking',
    loadComponent: () =>
      import('./features/speaking/preview/speaking-preview').then(
        (m) => m.SpeakingPreviewComponent,
      ),
    title: 'Speaking Preview — TN English',
  },
  {
    path: 'preview/shadowing-feedback',
    loadComponent: () =>
      import('./features/shadowing/feedback-preview/shadowing-feedback-preview').then(
        (m) => m.ShadowingFeedbackPreviewComponent,
      ),
    title: 'Shadowing Feedback Preview — TN English',
  },
  {
    path: 'preview/shadowing',
    loadComponent: () =>
      import('./features/shadowing/preview/shadowing-preview').then(
        (m) => m.ShadowingPreviewComponent,
      ),
    title: 'Shadowing Preview — TN English',
  },
  {
    path: 'premium/return',
    loadComponent: () =>
      import('./features/premium/pages/payment-return-page/payment-return-page').then(
        (m) => m.PaymentReturnPageComponent,
      ),
  },
  {
    path: 'premium/cancel',
    loadComponent: () =>
      import('./features/premium/pages/payment-return-page/payment-return-page').then(
        (m) => m.PaymentReturnPageComponent,
      ),
  },
  {
    path: 'admin/forbidden',
    loadComponent: () =>
      import('./features/admin/pages/admin-forbidden/admin-forbidden-page.component').then(
        (m) => m.AdminForbiddenPageComponent,
      ),
  },
  {
    path: 'admin',
    loadChildren: () => import('./features/admin/admin.routes').then((m) => m.ADMIN_ROUTES),
    canActivate: [adminGuard],
  },
  {
    path: 'home',
    data: { preloadLibrary: true, learnerShell: true },
    loadChildren: () => import('./features/home/home.routes').then((m) => m.HOME_ROUTES),
    canActivate: [authGuard],
  },
  {
    path: 'vocab',
    data: { preloadLibrary: true, learnerShell: true },
    loadChildren: () =>
      import('./features/vocab-next/vocab-next.routes').then((m) => m.VOCAB_NEXT_ROUTES),
  },
  {
    path: 'auth',
    loadChildren: () => import('./features/auth/auth.routes').then((m) => m.AUTH_ROUTES),
  },
  {
    path: '',
    pathMatch: 'full',
    loadComponent: () =>
      import('./features/home/pages/landing-page/landing-page').then((m) => m.LandingPageComponent),
    data: { titleKey: 'landing.pageTitle' },
  },
  {
    path: '**',
    redirectTo: '/home',
  },
];
