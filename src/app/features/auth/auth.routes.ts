import { Routes } from '@angular/router';
import { guestGuard } from '../../core/guards/guest.guard';

export const AUTH_ROUTES: Routes = [
  {
    path: '',
    pathMatch: 'full',
    canActivate: [guestGuard],
    loadComponent: () =>
      import('../home/pages/landing-page/landing-page').then((m) => m.LandingPageComponent),
    data: { authMode: 'login', titleKey: 'landing.pageTitle' },
  },
  {
    path: 'callback',

    loadComponent: () =>
      import('./pages/auth-callback-page/auth-callback-page').then(
        (m) => m.AuthCallbackPageComponent,
      ),
    title: 'Đăng nhập Google — TN English',
  },
  {
    path: 'login',
    canActivate: [guestGuard],
    loadComponent: () =>
      import('../home/pages/landing-page/landing-page').then((m) => m.LandingPageComponent),
    data: { authMode: 'login', titleKey: 'landing.pageTitle' },
  },
  {
    path: 'register',
    canActivate: [guestGuard],
    loadComponent: () =>
      import('../home/pages/landing-page/landing-page').then((m) => m.LandingPageComponent),
    data: { authMode: 'register', titleKey: 'landing.pageTitle' },
  },
];
