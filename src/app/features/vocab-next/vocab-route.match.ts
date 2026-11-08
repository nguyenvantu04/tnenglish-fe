import { CanMatchFn, UrlSegment } from '@angular/router';

export const numericWordSetCanMatch: CanMatchFn = (route, segments: UrlSegment[]) => {
  const parts = (route.path ?? '').split('/').filter(Boolean);
  const idIndex = parts.indexOf(':wordSetId');
  const wordSetSegment = (idIndex >= 0 ? segments[idIndex] : segments.at(-1))?.path ?? '';
  return /^\d+$/.test(wordSetSegment);
};
