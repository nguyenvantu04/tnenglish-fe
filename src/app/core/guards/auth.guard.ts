import { inject, PLATFORM_ID } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { CanActivateFn } from '@angular/router';
import { catchError, map, of } from 'rxjs';

import { AuthNavigationService } from '../services/auth-navigation.service';
import { AuthService } from '../services/auth.service';
import { TokenStorageService } from '../services/token-storage.service';

export const authGuard: CanActivateFn = (_route, state) => {
  const platformId = inject(PLATFORM_ID);

  if (!isPlatformBrowser(platformId)) {
    return true;
  }

  const tokenStorage = inject(TokenStorageService);
  const authService = inject(AuthService);
  const authNavigation = inject(AuthNavigationService);
  const loginRedirect = authNavigation.buildLoginUrlTree(state.url, '/home');

  const accessToken = tokenStorage.getAccessToken();
  if (accessToken && !tokenStorage.isAccessTokenExpired(accessToken)) {
    return true;
  }

  return authService.refreshAccessToken().pipe(
    map((accessToken) => accessToken ? true : loginRedirect),
    catchError(() => of(loginRedirect)),
  );
};
