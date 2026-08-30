import { PLATFORM_ID } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { GuardResult, Router, UrlTree } from '@angular/router';
import { firstValueFrom, isObservable, of, throwError } from 'rxjs';
import { describe, expect, it } from 'vitest';

import { AuthService } from '../services/auth.service';
import { TokenStorageService } from '../services/token-storage.service';
import { UserService } from '../../features/user/services/user-service';
import { adminGuard } from './admin.guard';

describe('adminGuard', () => {
  async function runGuard(): Promise<GuardResult> {
    return TestBed.runInInjectionContext(async () => {
      const result = adminGuard({} as never, {} as never);
      if (isObservable(result)) {
        return firstValueFrom(result);
      }
      return result;
    });
  }

  function setup(options: {
    token?: string | null;
    tokenExpired?: boolean;
    refreshToken?: string | null;
    refreshError?: boolean;
    role?: 'ADMIN' | 'USER';
    meError?: boolean;
  }): void {
    TestBed.configureTestingModule({
      providers: [
        { provide: PLATFORM_ID, useValue: 'browser' },
        {
          provide: TokenStorageService,
          useValue: {
            getAccessToken: () => options.token ?? null,
            isAccessTokenExpired: () => options.tokenExpired ?? !options.token,
          },
        },
        {
          provide: AuthService,
          useValue: {
            refreshAccessToken: () =>
              options.refreshError
                ? throwError(() => new Error('refresh failed'))
                : of(options.refreshToken ?? null),
          },
        },
        {
          provide: UserService,
          useValue: {
            getMe: () =>
              options.meError
                ? throwError(() => new Error('me failed'))
                : of({ data: { role: options.role ?? 'USER' } }),
          },
        },
      ],
    });
  }

  it('allows admin users with a valid access token', async () => {
    setup({ token: 'valid-token', tokenExpired: false, role: 'ADMIN' });

    await expect(runGuard()).resolves.toBe(true);
  });

  it('redirects non-admin users to forbidden', async () => {
    setup({ token: 'valid-token', tokenExpired: false, role: 'USER' });
    const router = TestBed.inject(Router);

    const result = await runGuard();

    expect(result).toBeInstanceOf(UrlTree);
    expect(router.serializeUrl(result as UrlTree)).toBe('/admin/forbidden');
  });

  it('redirects to auth when getMe fails', async () => {
    setup({ token: 'valid-token', tokenExpired: false, meError: true });
    const router = TestBed.inject(Router);

    const result = await runGuard();

    expect(result).toBeInstanceOf(UrlTree);
    expect(router.serializeUrl(result as UrlTree)).toBe('/auth');
  });

  it('refreshes token and allows admin when access token is missing', async () => {
    setup({ token: null, refreshToken: 'refreshed-token', role: 'ADMIN' });

    await expect(runGuard()).resolves.toBe(true);
  });

  it('redirects to auth when refresh returns no token', async () => {
    setup({ token: null, refreshToken: null });
    const router = TestBed.inject(Router);

    const result = await runGuard();

    expect(result).toBeInstanceOf(UrlTree);
    expect(router.serializeUrl(result as UrlTree)).toBe('/auth');
  });

  it('redirects to auth when refresh fails', async () => {
    setup({ token: null, refreshError: true });
    const router = TestBed.inject(Router);

    const result = await runGuard();

    expect(result).toBeInstanceOf(UrlTree);
    expect(router.serializeUrl(result as UrlTree)).toBe('/auth');
  });

  it('allows access during server rendering', async () => {
    TestBed.configureTestingModule({
      providers: [{ provide: PLATFORM_ID, useValue: 'server' }],
    });

    const result = TestBed.runInInjectionContext(() => adminGuard({} as never, {} as never));

    expect(result).toBe(true);
  });
});