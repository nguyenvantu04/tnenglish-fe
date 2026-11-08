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
  'games.shooter.modeLabel',
  'games.shooter.meaning.name',
  'games.shooter.meaning.steps.1',
  'games.shooter.meaning.steps.2',
  'games.shooter.meaning.steps.3',
  'games.shooter.meaning.notEnoughMeanings',
  'games.shooter.meaning.levelPassed',
  'games.shooter.typing.name',
  'games.shooter.typing.steps.1',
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

  it('keeps Vietnamese and English shooter key sets aligned', () => {
    const vi = JSON.parse(readFileSync('public/i18n/vi.json', 'utf8')).vocabNext.games.shooter;
    const en = JSON.parse(readFileSync('public/i18n/en.json', 'utf8')).vocabNext.games.shooter;
    expect(leafKeys(vi)).toEqual(leafKeys(en));
  });
});

function leafKeys(source: unknown, prefix = ''): string[] {
  if (typeof source === 'string') return [prefix];
  if (!source || typeof source !== 'object') return [];
  return Object.entries(source as Record<string, unknown>)
    .flatMap(([key, value]) => leafKeys(value, prefix ? `${prefix}.${key}` : key))
    .sort();
}

function readPath(source: unknown, path: string): unknown {
  return path
    .split('.')
    .reduce<unknown>((current, key) => (current as Record<string, unknown>)?.[key], source);
}
