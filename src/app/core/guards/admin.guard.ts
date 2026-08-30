import { inject, PLATFORM_ID } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { CanActivateFn, Router } from '@angular/router';
import { catchError, map, of, switchMap } from 'rxjs';
import { AuthService } from '../services/auth.service';
import { TokenStorageService } from '../services/token-storage.service';
import { UserService } from '../../features/user/services/user-service';

export const adminGuard: CanActivateFn = () => {
  const platformId = inject(PLATFORM_ID);
  if (!isPlatformBrowser(platformId)) return true;

  const tokenStorage = inject(TokenStorageService);
  const authService = inject(AuthService);
  const router = inject(Router);
  const userService = inject(UserService);

  const resolveAdminAccess = () =>
    userService.getMe().pipe(
      map((res) =>
        res.data?.role === 'ADMIN' ? true : router.createUrlTree(['/admin/forbidden']),
      ),
      catchError(() => of(router.createUrlTree(['/auth']))),
    );

  const accessToken = tokenStorage.getAccessToken();
  if (accessToken && !tokenStorage.isAccessTokenExpired(accessToken)) {
    return resolveAdminAccess();
  }

  return authService.refreshAccessToken().pipe(
    switchMap((accessToken) =>
      accessToken ? resolveAdminAccess() : of(router.createUrlTree(['/auth'])),
    ),
    catchError(() => of(router.createUrlTree(['/auth']))),
  );
};
