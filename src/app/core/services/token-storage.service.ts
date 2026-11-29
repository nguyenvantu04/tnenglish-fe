import { Injectable, PLATFORM_ID, inject } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';

const ACCESS_TOKEN_KEY = 'tn_access_token';
const LOGOUT_FLAG_KEY = 'tn_logged_out';

@Injectable({ providedIn: 'root' })
export class TokenStorageService {
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));

  getAccessToken(): string | null {
    if (!this.isBrowser) return null;
    return localStorage.getItem(ACCESS_TOKEN_KEY);
  }

  isExplicitlyLoggedOut(): boolean {
    if (!this.isBrowser) return false;
    return localStorage.getItem(LOGOUT_FLAG_KEY) === 'true';
  }

  setExplicitlyLoggedOut(value: boolean): void {
    if (!this.isBrowser) return;
    if (value) {
      localStorage.setItem(LOGOUT_FLAG_KEY, 'true');
      return;
    }
    localStorage.removeItem(LOGOUT_FLAG_KEY);
  }

  isAccessTokenExpired(token: string | null = this.getAccessToken()): boolean {
    if (!token) return true;

    try {
      const [, payload] = token.split('.');
      if (!payload) return true;

      const parsed = JSON.parse(atob(payload.replace(/-/g, '+').replace(/_/g, '/'))) as {
        exp?: number;
      };
      if (!parsed.exp) return false;

      return parsed.exp * 1000 <= Date.now();
    } catch {
      return true;
    }
  }

  setAccessToken(token: string): void {
    if (!this.isBrowser) return;
    localStorage.setItem(ACCESS_TOKEN_KEY, token);
  }

  clear(): void {
    if (!this.isBrowser) return;
    localStorage.removeItem(ACCESS_TOKEN_KEY);
  }

  getDecodedPayload(): Record<string, unknown> | null {
    const token = this.getAccessToken();
    if (!token) return null;

    try {
      const [, payload] = token.split('.');
      if (!payload) return null;

      return JSON.parse(atob(payload.replace(/-/g, '+').replace(/_/g, '/'))) as Record<
        string,
        unknown
      >;
    } catch {
      return null;
    }
  }
}
