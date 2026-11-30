import { ApplicationConfig, provideBrowserGlobalErrorListeners, isDevMode } from '@angular/core';
import {
  provideRouter,
  TitleStrategy,
  withComponentInputBinding,
  withPreloading,
} from '@angular/router';
import { provideHttpClient, withFetch, withInterceptors } from '@angular/common/http';
import { provideAnimations } from '@angular/platform-browser/animations';
import { authInterceptor } from './core/interceptors/auth.interceptor';
import { navigationCacheInterceptor } from './core/interceptors/navigation-cache.interceptor';
import { LibraryPreloadingStrategy } from './core/navigation/library-preloading.strategy';
import { provideTransloco } from '@jsverse/transloco';

import { routes } from './app.routes';
import { TranslocoHttpLoader } from './transloco-loader';
import { provideTranslocoInit } from './core/config/transloco-init.provider';
import { TranslocoTitleStrategy } from './core/navigation/transloco-title.strategy';
import { provideTnEnglishPrimeNG } from './core/config/primeng.config';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideTnEnglishPrimeNG(),
    provideRouter(routes, withComponentInputBinding(), withPreloading(LibraryPreloadingStrategy)),
    { provide: TitleStrategy, useClass: TranslocoTitleStrategy },
    provideHttpClient(withFetch(), withInterceptors([navigationCacheInterceptor, authInterceptor])),
    provideTransloco({
      config: {
        availableLangs: ['vi', 'en'],
        defaultLang: 'vi',
        reRenderOnLangChange: true,
        prodMode: !isDevMode(),
      },
      loader: TranslocoHttpLoader,
    }),
    provideTranslocoInit,
    provideAnimations(),
  ],
};
