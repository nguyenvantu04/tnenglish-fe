/// <reference types="@angular/localize" />

import { bootstrapApplication } from '@angular/platform-browser';
import { isDevMode, provideBrowserGlobalErrorListeners } from '@angular/core';
import { provideTransloco } from '@jsverse/transloco';
import { FarewellComponent, FarewellTranslations } from './app/farewell/farewell';

// Closure mode deliberately does not bootstrap the router, authentication or API services.
// Every existing URL displays the same farewell without loading the old application.
bootstrapApplication(FarewellComponent, {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideTransloco({
      config: {
        availableLangs: ['vi', 'en'],
        defaultLang: 'vi',
        reRenderOnLangChange: true,
        prodMode: !isDevMode(),
      },
      loader: FarewellTranslations,
    }),
  ],
}).catch((err) => console.error(err));
