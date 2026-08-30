import { Routes } from '@angular/router';

export const PREMIUM_ROUTES: Routes = [
  {
    path: '',
    loadComponent: () =>
      import('./pages/premium-page/premium-page').then((m) => m.PremiumPageComponent),
    title: 'Premium — TN English',
  },
];
