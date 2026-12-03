import { inject } from '@angular/core';
import { Router, Routes } from '@angular/router';
import { numericWordSetCanMatch } from './vocab-route.match';
import { SessionStudyStore } from './session/session-study.store';
import { studyLeaveGuard } from './session/study-leave.guard';
import { VocabNextShellComponent } from './components/vocab-next-shell/vocab-next-shell';

export const VOCAB_NEXT_ROUTES: Routes = [
  {
    path: '',
    component: VocabNextShellComponent,
    children: [
      {
        path: 'sessions/:sessionId',
        loadComponent: () => import('./pages/player-page').then((m) => m.PlayerPage),
        providers: [SessionStudyStore],
        canDeactivate: [studyLeaveGuard],
        data: { titleKey: 'vocabNext.routeTitles.session', pageMotion: false },
      },
      {
        path: 'learned',
        loadComponent: () => import('./pages/learned-page').then((m) => m.LearnedPage),
        data: { titleKey: 'vocabNext.routeTitles.learned' },
      },
      {
        path: 'review',
        pathMatch: 'full',
        redirectTo: ({ queryParams }) =>
          inject(Router).createUrlTree(['/vocab'], {
            queryParams: { ...queryParams, review: '1' },
          }),
      },
      {
        path: 'daily/setup',
        pathMatch: 'full',
        redirectTo: ({ queryParams }) =>
          inject(Router).createUrlTree(['/vocab'], {
            queryParams: { ...queryParams, review: '1' },
          }),
      },
      {
        path: ':slug/:wordSetId/setup',
        redirectTo: ({ params, queryParams }) =>
          inject(Router).createUrlTree(['/vocab', params['slug'], params['wordSetId']], {
            queryParams: { ...queryParams, study: '1' },
          }),
      },
      {
        path: ':slug/:wordSetId/games',
        canMatch: [numericWordSetCanMatch],
        loadComponent: () => import('./pages/games-page').then((m) => m.GamesPage),
        data: { titleKey: 'vocabNext.routeTitles.games', pageMotion: false },
      },
      {
        path: ':slug/:wordSetId/reading',
        canMatch: [numericWordSetCanMatch],
        loadComponent: () => import('./pages/reading-page').then((m) => m.ReadingPage),
        data: { titleKey: 'vocabNext.routeTitles.reading', pageMotion: false },
      },
      {
        path: ':slug/:wordSetId',
        canMatch: [numericWordSetCanMatch],
        loadComponent: () => import('./pages/wordset-page').then((m) => m.WordsetPage),
        data: { titleKey: 'vocabNext.routeTitles.wordset' },
      },
      {
        path: 'games',
        loadComponent: () => import('./pages/game-hub-page').then((m) => m.GameHubPage),
        data: { titleKey: 'vocabNext.routeTitles.gameHub' },
      },
      {
        path: ':slug/games',
        loadComponent: () => import('./pages/games-page').then((m) => m.GamesPage),
        data: { titleKey: 'vocabNext.routeTitles.games', pageMotion: false },
      },
      {
        path: ':slug',
        loadComponent: () => import('./pages/collection-page').then((m) => m.CollectionPage),
        data: { titleKey: 'vocabNext.routeTitles.collection' },
      },
      {
        path: '',
        loadComponent: () => import('./pages/hub-page').then((m) => m.HubPage),
        data: { titleKey: 'vocabNext.routeTitles.hub', preloadLibrary: true },
      },
    ],
  },
];
