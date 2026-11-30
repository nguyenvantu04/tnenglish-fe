import { Injectable, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, catchError, finalize, map, of, shareReplay, tap, throwError } from 'rxjs';

import { API_CONFIG } from '../config/api.config';
import { ApiResponse } from '../dto/api-response.dto';
import { LoginRequest, RegisterRequest, RegisterResponse, TokenResponse } from '../dto/auth.dto';
import { TokenStorageService } from './token-storage.service';
import { UserService } from '../../features/user/services/user-service';
import { NavigationResponseCache } from '../interceptors/navigation-cache.interceptor';

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly tokenStorage = inject(TokenStorageService);
  private readonly userService = inject(UserService);
  private readonly navigationCache = inject(NavigationResponseCache);
  private refreshRequest$: Observable<string | null> | null = null;

  readonly isAuthenticated = signal<boolean>(!!this.tokenStorage.getAccessToken());
  /** Tăng khi login, đổi tài khoản hoặc logout. Refresh token cùng phiên không tăng. */
  readonly authRevision = signal(0);

  register(payload: RegisterRequest): Observable<ApiResponse<RegisterResponse>> {
    return this.http.post<ApiResponse<RegisterResponse>>(
      `${API_CONFIG.baseUrl}/auth/register`,
      payload,
      { withCredentials: API_CONFIG.withCredentials },
    );
  }

  login(payload: LoginRequest): Observable<ApiResponse<TokenResponse>> {
    return this.http
      .post<ApiResponse<TokenResponse>>(`${API_CONFIG.baseUrl}/auth/login`, payload, {
        withCredentials: API_CONFIG.withCredentials,
      })
      .pipe(
        tap((response) => {
          this.tokenStorage.setExplicitlyLoggedOut(false);
          this.applyAccessToken(response.data?.accessToken ?? null);
        }),
      );
  }

  refreshAccessToken(): Observable<string | null> {
    if (this.refreshRequest$) {
      return this.refreshRequest$;
    }

    this.refreshRequest$ = this.http
      .post<ApiResponse<TokenResponse>>(`${API_CONFIG.baseUrl}/auth/refresh`, null, {
        withCredentials: API_CONFIG.withCredentials,
      })
      .pipe(
        map((response) => response.data?.accessToken ?? null),
        tap((accessToken) => this.applyAccessToken(accessToken, 'rotation')),
        catchError((error) => {
          this.applyAccessToken(null);
          return throwError(() => error);
        }),
        finalize(() => {
          this.refreshRequest$ = null;
        }),
        shareReplay(1),
      );

    return this.refreshRequest$;
  }

  applyAccessToken(accessToken: string | null, source: 'session' | 'rotation' = 'session'): void {
    this.navigationCache.invalidate();
    if (!accessToken) {
      this.tokenStorage.clear();
      this.userService.clearMeCache();
      this.isAuthenticated.set(false);
      this.authRevision.update((value) => value + 1);
      return;
    }

    const previousToken = this.tokenStorage.getAccessToken();
    const replaced = previousToken !== accessToken;
    if (replaced) {
      this.userService.clearMeCache();
    }

    this.tokenStorage.setAccessToken(accessToken);
    this.isAuthenticated.set(true);
    if (source !== 'rotation' || !previousToken) {
      this.authRevision.update((value) => value + 1);
    }
  }

  logout(): Observable<ApiResponse<void>> {
    this.navigationCache.invalidate();
    // Preserve the explicit logout state across page reloads.
    this.tokenStorage.setExplicitlyLoggedOut(true);
    this.tokenStorage.clear();
    this.userService.clearMeCache();
    this.isAuthenticated.set(false);
    this.authRevision.update((value) => value + 1);

    return this.http
      .post<ApiResponse<void>>(`${API_CONFIG.baseUrl}/auth/logout`, null, {
        withCredentials: API_CONFIG.withCredentials,
      })
      .pipe(catchError(() => of({} as ApiResponse<void>)));
  }
}
