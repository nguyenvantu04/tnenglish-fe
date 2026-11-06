import { CanMatchFn, UrlSegment } from '@angular/router';

export const numericWordSetCanMatch: CanMatchFn = (_route, segments: UrlSegment[]) => {
  const wordSetSegment = segments.at(-1)?.path ?? '';
  return /^\d+$/.test(wordSetSegment);
};
