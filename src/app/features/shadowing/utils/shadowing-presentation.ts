import { InjectionToken } from '@angular/core';

/** Isolates preview data, side effects and disclosures; the production UI shares the same design. */
export const SHADOWING_FEEDBACK_PREVIEW = new InjectionToken<boolean>(
  'SHADOWING_FEEDBACK_PREVIEW',
  { providedIn: 'root', factory: () => false },
);
