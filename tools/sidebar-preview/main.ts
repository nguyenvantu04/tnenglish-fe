import { Injectable, provideBrowserGlobalErrorListeners } from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';
import { provideTransloco, TranslocoLoader, Translation } from '@jsverse/transloco';
import { of } from 'rxjs';
import { SidebarPreview } from './sidebar-preview';
import { SIDEBAR_PREVIEW_EN, SIDEBAR_PREVIEW_VI } from './sidebar-preview.i18n';

@Injectable({ providedIn: 'root' })
class SidebarPreviewLoader implements TranslocoLoader {
  getTranslation(lang: string) {
    return of<Translation>({
      sidebarPreview: lang === 'en' ? SIDEBAR_PREVIEW_EN : SIDEBAR_PREVIEW_VI,
    });
  }
}

bootstrapApplication(SidebarPreview, {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideTransloco({
      config: {
        availableLangs: ['vi', 'en'],
        defaultLang: 'vi',
        reRenderOnLangChange: true,
        prodMode: false,
      },
      loader: SidebarPreviewLoader,
    }),
  ],
}).catch(console.error);
