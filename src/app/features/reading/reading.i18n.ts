import { inject } from '@angular/core';
import { TranslocoService } from '@jsverse/transloco';

/** Reading strings live in the normal VI/EN dictionaries, including lazy-route titles. */
export function registerReadingTranslations(): TranslocoService {
  return inject(TranslocoService);
}
