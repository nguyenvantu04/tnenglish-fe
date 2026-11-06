import { readFileSync } from 'fs';
import { describe, expect, it } from 'vitest';

const required = [
  'hub.title',
  'hub.statsUnavailable',
  'setup.modeLater',
  'setup.cramCap',
  'player.conflict',
  'player.expired',
  'errors.writesDisabled',
  'scope.learnedBody',
  'scope.gamesBody',
];

describe('vocabNext translations', () => {
  it('covers the new slice in Vietnamese and English', () => {
    for (const lang of ['vi', 'en']) {
      const json = JSON.parse(readFileSync(`public/i18n/${lang}.json`, 'utf8'));
      for (const path of required) {
        expect(readPath(json.vocabNext, path), `${lang}.${path}`).toEqual(expect.any(String));
      }
    }
  });
});

function readPath(source: unknown, path: string): unknown {
  return path
    .split('.')
    .reduce<unknown>((current, key) => (current as Record<string, unknown>)?.[key], source);
}
