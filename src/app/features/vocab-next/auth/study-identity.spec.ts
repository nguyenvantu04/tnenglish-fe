import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { API_CONFIG } from '../../../core/config/api.config';
import { AuthService } from '../../../core/services/auth.service';
import { TokenStorageService } from '../../../core/services/token-storage.service';
import { UserService } from '../../user/services/user-service';
import { StudyIdentity } from './study-identity';

describe('StudyIdentity', () => {
  it('replaces user A when credentials change without flipping authenticated false', () => {
    const { auth, identity, http, users } = setup();
    auth.applyAccessToken('token-a');
    TestBed.flushEffects();
    const first = http.expectOne(`${API_CONFIG.baseUrl}/users/me`);
    auth.applyAccessToken('token-b');
    TestBed.flushEffects();
    expect(identity.userId()).toBeNull();
    expect(identity.status()).toBe('loading');
    expect(first.cancelled).toBe(true);
    const second = http.expectOne(`${API_CONFIG.baseUrl}/users/me`);
    second.flush(me('user-b'));
    TestBed.flushEffects();
    expect(identity.userId()).toBe('user-b');
    let cachedUserId: string | null = null;
    users.getMe().subscribe({
      next: (res) => {
        cachedUserId = res.data?.id ?? null;
      },
    });
    expect(cachedUserId).toBe('user-b');
    http.verify();
  });

  it('does not refetch on token rotation and exposes a recoverable users/me failure', () => {
    const { auth, identity, http } = setup();
    auth.applyAccessToken('token-a');
    TestBed.flushEffects();
    http.expectOne(`${API_CONFIG.baseUrl}/users/me`).flush(me('user-a'));
    TestBed.flushEffects();
    expect(identity.userId()).toBe('user-a');
    auth.applyAccessToken('token-rotated', 'rotation');
    TestBed.flushEffects();
    http.expectNone(`${API_CONFIG.baseUrl}/users/me`);
    expect(identity.userId()).toBe('user-a');
    auth.applyAccessToken(null);
    TestBed.flushEffects();
    expect(identity.userId()).toBeNull();
    expect(identity.status()).toBe('guest');
    auth.applyAccessToken('token-c');
    TestBed.flushEffects();
    http
      .expectOne(`${API_CONFIG.baseUrl}/users/me`)
      .flush({ message: 'down' }, { status: 503, statusText: 'down' });
    expect(identity.status()).toBe('error');
    expect(identity.userId()).toBeNull();
    http.verify();
  });
});

function setup() {
  const tokens = {
    value: null as string | null,
    getAccessToken: () => tokens.value,
    setAccessToken: (value: string) => {
      tokens.value = value;
    },
    clear: () => {
      tokens.value = null;
    },
    setExplicitlyLoggedOut: () => undefined,
    isAccessTokenExpired: () => false,
  };
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      { provide: TokenStorageService, useValue: tokens },
    ],
  });
  return {
    auth: TestBed.inject(AuthService),
    identity: TestBed.inject(StudyIdentity),
    users: TestBed.inject(UserService),
    http: TestBed.inject(HttpTestingController),
  };
}

function me(id: string) {
  return {
    message: 'ok',
    code: 200,
    data: {
      id,
      email: `${id}@example.com`,
      userName: id,
      level: 'A1',
      dailyGoalMinutes: 15,
      plan: 'FREE',
      role: 'USER',
      createdAt: '2026-11-01T00:00:00Z',
    },
  };
}
