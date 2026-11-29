import { inject } from '@angular/core';
import { Router, Routes } from '@angular/router';
export const PERSONAL_MEDIA_ROUTES: Routes = [
  {
    path: '',
    loadComponent: () => import('./personal-media-layout').then((m) => m.PersonalMediaLayout),
    children: [
      {
        path: '',
        loadComponent: () =>
          import('./personal-media-library').then((m) => m.PersonalMediaLibraryPage),
        canDeactivate: [
          (component, _route, _state, nextState) =>
            (component as { canLeave: (destination?: string) => boolean }).canLeave(nextState?.url),
        ],
      },
      {
        path: ':id',
        redirectTo: ({ params, queryParams }) => {
          const router = inject(Router);
          return queryParams['mode'] === 'edit'
            ? router.createUrlTree(['/home/videos'], { queryParams: { edit: params['id'] } })
            : router.createUrlTree(['/home', queryParams['mode'] === 'DICTATION' ? 'dictation' : 'shadowing', 'personal', params['id']]);
        },
      },
    ],
  },
];
