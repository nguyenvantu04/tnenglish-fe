import { Injectable, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, catchError, finalize, map, of, shareReplay, tap, throwError } from 'rxjs';

import { API_CONFIG } from '../config/api.config';
import { ApiResponse } from '../dto/api-response.dto';
import {
  LoginRequest,
  RegisterRequest,
  RegisterResponse,
  TokenResponse,
} from '../dto/auth.dto';
import { TokenStorageService } from './token-storage.service';
import { UserService } from '../../features/user/services/user-service';

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly tokenStorage = inject(TokenStorageService);
  private readonly userService = inject(UserService);
  private refreshRequest$: Observable<string | null> | null = null;

  readonly isAuthenticated = signal<boolean>(!!this.tokenStorage.getAccessToken());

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
      .pipe(tap((response) => this.applyAccessToken(response.data?.accessToken ?? null)));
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
        tap((accessToken) => this.applyAccessToken(accessToken)),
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

  applyAccessToken(accessToken: string | null): void {
    if (!accessToken) {
      this.tokenStorage.clear();
      this.userService.clearMeCache();
      this.isAuthenticated.set(false);
      return;
    }

    const previousToken = this.tokenStorage.getAccessToken();
    if (previousToken !== accessToken) {
      this.userService.clearMeCache();
    }

    this.tokenStorage.setAccessToken(accessToken);
    this.isAuthenticated.set(true);
  }

  logout(): Observable<ApiResponse<void>> {
    // Clear client state immediately so guards see us as logged out
    // even before the HTTP response or if the call fails.
    this.tokenStorage.clear();
    this.userService.clearMeCache();
    this.isAuthenticated.set(false);

    // Best-effort call to backend to invalidate the refresh cookie (httpOnly).
    // We don't block on it.
    return this.http
      .post<ApiResponse<void>>(`${API_CONFIG.baseUrl}/auth/logout`, null, {
        withCredentials: API_CONFIG.withCredentials,
      })
      .pipe(
        catchError(() => of({} as ApiResponse<void>)), // swallow errors; client is already logged out
      );
  }

}
