import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, switchMap, throwError } from 'rxjs';
import { AuthService } from '../services/auth.service';
import { TokenStorageService } from '../services/token-storage.service';

const isOauthRequest = (url: string): boolean =>
  url.includes('/oauth2/authorization') ||
  url.includes('/login/oauth2/code') ||
  url.includes('accounts.google.com');

const isAuthHeaderExcludedRequest = (url: string): boolean =>
  isOauthRequest(url) ||
  url.includes('/auth/login') ||
  url.includes('/auth/register') ||
  url.includes('/auth/refresh');

const isRefreshExcludedRequest = (url: string): boolean =>
  isAuthHeaderExcludedRequest(url) ||
  url.includes('/auth/logout');

export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const authService = inject(AuthService);
  const tokenStorage = inject(TokenStorageService);
  const shouldSkipAuthHeader = isAuthHeaderExcludedRequest(req.url);
  const token = tokenStorage.getAccessToken();

  let authReq = req;
  if (token && !shouldSkipAuthHeader) {
    authReq = req.clone({
      setHeaders: { Authorization: `Bearer ${token}` },
    });
  }

  return next(authReq).pipe(
    catchError((error: HttpErrorResponse) => {
      if (error.status !== 401 || isRefreshExcludedRequest(authReq.url)) {
        return throwError(() => error);
      }

      return authService.refreshAccessToken().pipe(
        switchMap((accessToken) => {
          if (!accessToken) {
            authService.applyAccessToken(null);
            return throwError(() => error);
          }

          const retryReq = authReq.clone({
            setHeaders: { Authorization: `Bearer ${accessToken}` },
          });
          return next(retryReq);
        }),
        catchError(() => {
          authService.applyAccessToken(null);
          return throwError(() => error);
        }),
      );
    }),
  );
};
