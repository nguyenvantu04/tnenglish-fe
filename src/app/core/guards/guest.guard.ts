import { inject, PLATFORM_ID } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { CanActivateFn, Router } from '@angular/router';
import { catchError, map, of } from 'rxjs';

import { AuthNavigationService } from '../services/auth-navigation.service';
import { AuthService } from '../services/auth.service';
import { TokenStorageService } from '../services/token-storage.service';

export const guestGuard: CanActivateFn = (route) => {
  const platformId = inject(PLATFORM_ID);
  if (!isPlatformBrowser(platformId)) return true;

  const tokenStorage = inject(TokenStorageService);

  // If we just explicitly logged out, always show the login page (don't auto-refresh via cookie).
  if (route.queryParamMap.get('logout') === 'true' || tokenStorage.isExplicitlyLoggedOut()) {
    return true;
  }
  const authService = inject(AuthService);
  const router = inject(Router);
  const authNavigation = inject(AuthNavigationService);
  const returnUrl = authNavigation.resolveReturnUrl(route.queryParamMap.get('returnUrl'), '/home');
  const redirectUrl = router.parseUrl(returnUrl);

  const accessToken = tokenStorage.getAccessToken();
  if (accessToken && !tokenStorage.isAccessTokenExpired(accessToken)) {
    return redirectUrl;
  }

  return authService.refreshAccessToken().pipe(
    map((accessToken) => accessToken ? redirectUrl : true),
    catchError(() => of(true)),
  );
};
