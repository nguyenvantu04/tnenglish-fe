import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { provideHttpClientTesting, HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import { authInterceptor } from './auth.interceptor';
import { AuthService } from '../services/auth.service';
import { TokenStorageService } from '../services/token-storage.service';

describe('authInterceptor', () => {
  it('does not attach an expired access token to public vocabulary catalog requests', () => {
    const tokens = {
      getAccessToken: vi.fn(() => 'expired-token'),
      isAccessTokenExpired: vi.fn(() => true),
    };
    const auth = {
      refreshAccessToken: vi.fn(() => of(null)),
      applyAccessToken: vi.fn(),
    };

    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
        { provide: TokenStorageService, useValue: tokens },
        { provide: AuthService, useValue: auth },
      ],
    });

    const http = TestBed.inject(HttpClient);
    const controller = TestBed.inject(HttpTestingController);

    http.get('/vocabulary/collections').subscribe();

    const request = controller.expectOne('/vocabulary/collections');
    expect(request.request.headers.has('Authorization')).toBe(false);
    request.flush({ data: { items: [] } });
    controller.verify();
  });

  it('attaches a valid access token to authenticated requests', () => {
    const tokens = {
      getAccessToken: vi.fn(() => 'valid-token'),
      isAccessTokenExpired: vi.fn(() => false),
    };
    const auth = {
      refreshAccessToken: vi.fn(() => of(null)),
      applyAccessToken: vi.fn(),
    };

    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
        { provide: TokenStorageService, useValue: tokens },
        { provide: AuthService, useValue: auth },
      ],
    });

    const http = TestBed.inject(HttpClient);
    const controller = TestBed.inject(HttpTestingController);

    http.get('/vocabulary/me/progress/stats').subscribe();

    const request = controller.expectOne('/vocabulary/me/progress/stats');
    expect(request.request.headers.get('Authorization')).toBe('Bearer valid-token');
    request.flush({ data: { wordsLearned: 0, dueToday: 0, mastered: 0 } });
    controller.verify();
  });
});
