import { APP_INITIALIZER, PLATFORM_ID, Provider } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { TranslocoService } from '@jsverse/transloco';
import { lastValueFrom } from 'rxjs';

function initTransloco(transloco: TranslocoService, platformId: object) {
  return () => {
    if (!isPlatformBrowser(platformId)) {
      return Promise.resolve();
    }
    const saved = localStorage.getItem('preferredLang');
    const targetLang = (saved && ['vi', 'en'].includes(saved)) ? saved : transloco.getActiveLang() || 'vi';
    if (targetLang !== transloco.getActiveLang()) {
      transloco.setActiveLang(targetLang);
    }
    // Block bootstrap until the active language's translations are loaded.
    // This prevents raw translation keys (e.g. "sidebar.speakingPractice") from flashing on hard refresh / F5.
    return lastValueFrom(transloco.load(targetLang));
  };
}

export const provideTranslocoInit: Provider = {
  provide: APP_INITIALIZER,
  useFactory: initTransloco,
  deps: [TranslocoService, PLATFORM_ID],
  multi: true,
};
