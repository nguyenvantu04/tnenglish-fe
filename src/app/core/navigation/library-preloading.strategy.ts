import { isPlatformBrowser } from '@angular/common';
import { Injectable, PLATFORM_ID, inject } from '@angular/core';
import { PreloadingStrategy, Route } from '@angular/router';
import { EMPTY, Observable, catchError, switchMap } from 'rxjs';
import { TokenStorageService } from '../services/token-storage.service';

interface IdleBrowser {
  requestIdleCallback?: (callback: () => void, options: { timeout: number }) => number;
  cancelIdleCallback?: (handle: number) => void;
}

/** Preload explicitly marked library routes only; never instantiate pages or call APIs. */
@Injectable({ providedIn: 'root' })
export class LibraryPreloadingStrategy implements PreloadingStrategy {
  private readonly platform = inject(PLATFORM_ID);
  private readonly tokens = inject(TokenStorageService);

  preload(route: Route, load: () => Observable<unknown>): Observable<unknown> {
    if (!isPlatformBrowser(this.platform) || !route.data?.['preloadLibrary']) return EMPTY;
    const token = this.tokens.getAccessToken();
    const connection = (
      navigator as Navigator & {
        connection?: { saveData?: boolean; effectiveType?: string };
      }
    ).connection;
    if (
      !token ||
      this.tokens.isAccessTokenExpired(token) ||
      connection?.saveData ||
      ['slow-2g', '2g', '3g'].includes(connection?.effectiveType ?? '')
    )
      return EMPTY;

    return new Observable<void>((subscriber) => {
      const browser: IdleBrowser = window;
      let idle: number | undefined;
      // Let the current screen finish its initial requests before warming route code.
      const timer = window.setTimeout(() => {
        const ready = () => {
          const currentToken = this.tokens.getAccessToken();
          if (currentToken && !this.tokens.isAccessTokenExpired(currentToken)) subscriber.next();
          subscriber.complete();
        };
        if (browser.requestIdleCallback)
          idle = browser.requestIdleCallback(ready, { timeout: 3000 });
        else ready();
      }, 1500);
      return () => {
        window.clearTimeout(timer);
        if (idle !== undefined) browser.cancelIdleCallback?.(idle);
      };
    }).pipe(
      switchMap(load),
      catchError(() => EMPTY),
    );
  }
}
