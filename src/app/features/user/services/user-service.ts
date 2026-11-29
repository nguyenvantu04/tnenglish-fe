import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { finalize, Observable, of, shareReplay, Subject, tap } from 'rxjs';

import { ApiResponse } from '../../../core/dto/api-response.dto';
import { ChangePasswordRequest, UserResponse, UserUpdateRequest } from '../dto/user.dto';
import { API_CONFIG } from '../../../core/config/api.config';

@Injectable({
  providedIn: 'root',
})
export class UserService {
  private readonly http = inject(HttpClient);
  private cachedMe: ApiResponse<UserResponse> | null = null;
  private meRequest$: Observable<ApiResponse<UserResponse>> | null = null;
  private epoch = 0;
  private readonly profileUpdates = new Subject<UserResponse>();
  readonly profileUpdates$ = this.profileUpdates.asObservable();

  getMe(forceRefresh = false): Observable<ApiResponse<UserResponse>> {
    if (forceRefresh) {
      this.clearMeCache();
    }

    if (this.cachedMe) {
      return of(this.cachedMe);
    }

    if (this.meRequest$) {
      return this.meRequest$;
    }

    const epoch = this.epoch;
    this.meRequest$ = this.http
      .get<
        ApiResponse<UserResponse>
      >(`${API_CONFIG.baseUrl}/users/me`, { withCredentials: API_CONFIG.withCredentials })
      .pipe(
        tap((response) => {
          if (this.epoch === epoch) {
            this.cachedMe = response;
          }
        }),
        finalize(() => {
          if (this.epoch === epoch && this.meRequest$) {
            this.meRequest$ = null;
          }
        }),
        shareReplay({ bufferSize: 1, refCount: true }),
      );

    return this.meRequest$;
  }

  UpdateMe(payload: UserUpdateRequest): Observable<ApiResponse<UserResponse>> {
    const epoch = this.epoch;
    return this.http
      .put<
        ApiResponse<UserResponse>
      >(`${API_CONFIG.baseUrl}/users/me`, payload, { withCredentials: API_CONFIG.withCredentials })
      .pipe(
        tap((response) => {
          if (this.epoch === epoch && response.data) {
            this.epoch += 1;
            this.meRequest$ = null;
            this.cachedMe = response;
            this.profileUpdates.next(response.data);
          }
        }),
      );
  }

  completeWelcome(payload: {
    displayName?: string;
    skip: boolean;
  }): Observable<ApiResponse<UserResponse>> {
    const epoch = this.epoch;
    return this.http
      .put<
        ApiResponse<UserResponse>
      >(`${API_CONFIG.baseUrl}/users/me/welcome`, payload, { withCredentials: API_CONFIG.withCredentials })
      .pipe(
        tap((response) => {
          if (this.epoch === epoch && response.data) {
            this.epoch += 1;
            this.meRequest$ = null;
            this.cachedMe = response;
            this.profileUpdates.next(response.data);
          }
        }),
      );
  }

  changePassword(payload: ChangePasswordRequest): Observable<ApiResponse<void>> {
    return this.http.put<ApiResponse<void>>(`${API_CONFIG.baseUrl}/users/me/password`, payload, {
      withCredentials: API_CONFIG.withCredentials,
    });
  }

  getCachedMe(): UserResponse | null {
    return this.cachedMe?.data ?? null;
  }

  clearMeCache(): void {
    this.epoch += 1;
    this.cachedMe = null;
    this.meRequest$ = null;
  }
}
