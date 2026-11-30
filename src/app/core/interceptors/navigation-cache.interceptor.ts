import { isPlatformBrowser } from '@angular/common';
import { HttpEvent, HttpInterceptorFn, HttpRequest, HttpResponse } from '@angular/common/http';
import { Injectable, PLATFORM_ID, inject } from '@angular/core';
import { Observable, defer, finalize, map, of, shareReplay, tap } from 'rxjs';
import { API_CONFIG } from '../config/api.config';
import { TokenStorageService } from '../services/token-storage.service';

interface CachedResponse {
  response: HttpResponse<unknown>;
  expiresAt: number;
}

/** Only library/overview reads. Never cache attempts, grants, jobs, reports or media. */
function cacheLifetime(path: string): number {
  if (
    /^\/(dictation-lessons|shadowing|vocabulary|speaking)\/classification$/.test(path) ||
    /^\/(dictation-lessons|shadowing|vocabulary)\/topics$/.test(path) ||
    /^\/(reading|speaking|vocabulary)\/categories$/.test(path) ||
    path === '/writing/task-types'
  )
    return 300_000;

  if (
    /^\/(dictation-lessons|shadowing\/lessons|reading\/lessons|writing\/lessons|vocabulary\/collections)$/.test(
      path,
    ) ||
    /^\/(dictation-lessons|shadowing)\/topics\/\d+\/lessons$/.test(path) ||
    path === '/speaking/scenarios'
  )
    return 60_000;

  if (
    /^\/dictation-lessons\/home\/(resume|lessons)$/.test(path) ||
    /^\/vocabulary\/me\/home(?:\/collections)?$/.test(path) ||
    /^\/me\/daily-activities\/(today|streak)$/.test(path) ||
    path === '/me/learning-activity/week' ||
    path === '/vocabulary/me/progress/stats' ||
    path === '/vocabulary/me/wordlist' ||
    path === '/vocabulary/me/wordlist/stats' ||
    path === '/vocabulary/me/word-sets'
  )
    return 30_000;

  return 0;
}

function copyResponse(response: HttpResponse<unknown>): HttpResponse<unknown> {
  // Components must not mutate the response retained for another screen/subscriber.
  return response.clone({ body: structuredClone(response.body) });
}

@Injectable({ providedIn: 'root' })
export class NavigationResponseCache {
  private readonly tokens = inject(TokenStorageService);
  private readonly responses = new Map<string, CachedResponse>();
  private readonly pending = new Map<string, Observable<HttpEvent<unknown>>>();
  private scope: string | null = null;
  private generation = 0;

  syncSession(): void {
    const scope = this.tokens.getAccessToken();
    if (scope === this.scope) return;
    this.scope = scope;
    this.invalidate();
  }

  invalidate(): void {
    this.generation++;
    this.responses.clear();
    this.pending.clear();
  }

  read(
    key: string,
    lifetime: number,
    load: () => Observable<HttpEvent<unknown>>,
  ): Observable<HttpEvent<unknown>> {
    return defer(() => {
      this.syncSession();
      const cached = this.responses.get(key);
      if (cached && cached.expiresAt > Date.now()) return of(copyResponse(cached.response));
      this.responses.delete(key);

      let request = this.pending.get(key);
      if (!request) {
        const generation = this.generation;
        request = defer(load).pipe(
          tap((event) => {
            this.syncSession();
            if (!(event instanceof HttpResponse) || !event.ok || generation !== this.generation)
              return;
            const body = event.body as { code?: unknown } | null;
            // Some endpoints use HTTP 200 with a domain-error envelope.
            if (body?.code !== undefined && body.code !== 200) return;
            for (const [url, value] of this.responses) {
              if (value.expiresAt <= Date.now()) this.responses.delete(url);
            }
            if (this.responses.size >= 64) {
              const oldest = this.responses.keys().next().value;
              if (oldest !== undefined) this.responses.delete(oldest);
            }
            this.responses.set(key, {
              response: copyResponse(event),
              expiresAt: Date.now() + lifetime,
            });
          }),
          finalize(() => {
            if (this.pending.get(key) === request) this.pending.delete(key);
          }),
          shareReplay({ bufferSize: 1, refCount: true }),
        );
        this.pending.set(key, request);
      }
      return request.pipe(
        map((event) => (event instanceof HttpResponse ? copyResponse(event) : event)),
      );
    });
  }
}

function apiPath(request: HttpRequest<unknown>): string | null {
  const base = API_CONFIG.baseUrl.replace(/\/$/, '');
  if (!request.url.startsWith(`${base}/`)) return null;
  return request.url.slice(base.length).split(/[?#]/, 1)[0];
}

/** Runs before auth so both cached and in-flight reads are scoped to the current session. */
export const navigationCacheInterceptor: HttpInterceptorFn = (request, next) => {
  const path = apiPath(request);
  if (!path || !isPlatformBrowser(inject(PLATFORM_ID))) return next(request);
  const cache = inject(NavigationResponseCache);
  const tokens = inject(TokenStorageService);
  cache.syncSession();

  if (!['GET', 'HEAD', 'OPTIONS'].includes(request.method)) {
    // Invalidate on dispatch AND response: an older in-flight GET cannot refill stale data.
    cache.invalidate();
    return next(request).pipe(
      tap((event) => {
        if (event instanceof HttpResponse) cache.invalidate();
      }),
    );
  }

  const lifetime =
    request.method === 'GET' && request.responseType === 'json' ? cacheLifetime(path) : 0;
  const token = tokens.getAccessToken();
  if (
    !lifetime ||
    request.reportProgress ||
    request.headers.has('Cache-Control') ||
    (request.headers.has('Authorization') &&
      request.headers.get('Authorization') !== `Bearer ${token}`) ||
    (token && tokens.isAccessTokenExpired(token)) ||
    (!token && (path.includes('/me/') || path.includes('/home/')))
  )
    return next(request);

  // Keep pagination/filters, language and credential mode separate; never put tokens in keys.
  const key = JSON.stringify([
    request.urlWithParams,
    request.headers.get('Accept-Language'),
    request.headers.get('Accept'),
    request.withCredentials,
  ]);
  return cache.read(key, lifetime, () => next(request));
};
