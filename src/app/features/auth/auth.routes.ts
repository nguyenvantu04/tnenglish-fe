import { Routes } from '@angular/router';
import { guestGuard } from '../../core/guards/guest.guard';

export const AUTH_ROUTES: Routes = [
  {
    path: '',
    canActivate: [guestGuard],
    loadComponent: () =>
      import('./pages/auth-page/auth-page').then((m) => m.AuthPageComponent),
    title: 'Đăng nhập / Đăng ký — TN English',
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
    redirectTo: '',
    pathMatch: 'full',
  },
  {
    path: 'register',
    redirectTo: '',
    pathMatch: 'full',
  },
];
