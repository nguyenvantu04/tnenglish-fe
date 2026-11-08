import { describe, expect, it } from 'vitest';
import { routes } from '../../app.routes';
import { VOCAB_NEXT_ROUTES } from './vocab-next.routes';
import { numericWordSetCanMatch } from './vocab-route.match';

describe('vocab routing after legacy removal', () => {
  it('exposes exactly one vocabulary route backed by vocab-next', () => {
    const vocabularyRoutes = routes.filter((route) => route.path === 'vocab');
    expect(vocabularyRoutes).toHaveLength(1);
    expect(vocabularyRoutes[0].canMatch).toBeUndefined();
    expect(vocabularyRoutes[0].loadChildren).toBeTypeOf('function');
  });

  it('accepts only a numeric word set segment', () => {
    expect(numericWordSetCanMatch({} as never, [{ path: 'travel' }, { path: '12' }] as never)).toBe(
      true,
    );
    expect(
      numericWordSetCanMatch({} as never, [{ path: 'travel' }, { path: 'setup' }] as never),
    ).toBe(false);
    expect(
      numericWordSetCanMatch(
        { path: ':slug/:wordSetId/setup' } as never,
        [{ path: 'senglish-oxford-5000' }, { path: '24' }, { path: 'setup' }] as never,
      ),
    ).toBe(true);
    expect(
      numericWordSetCanMatch(
        { path: ':slug/:wordSetId/games' } as never,
        [{ path: 'senglish-oxford-5000' }, { path: 'setup' }, { path: 'games' }] as never,
      ),
    ).toBe(false);
  });

  it('registers a static game hub before collection slug routes', () => {
    const children = VOCAB_NEXT_ROUTES[0].children ?? [];
    const paths = children.map((route) => route.path);
    const hubIndex = paths.indexOf('games');
    const slugGamesIndex = paths.indexOf(':slug/games');
    const slugIndex = paths.indexOf(':slug');
    expect(hubIndex).toBeGreaterThanOrEqual(0);
    expect(hubIndex).toBeLessThan(slugIndex);
    expect(paths).toContain(':slug/:wordSetId/games');
    expect(slugGamesIndex).toBeGreaterThan(hubIndex);
    expect(children[hubIndex].data).toMatchObject({ titleKey: 'vocabNext.routeTitles.gameHub' });
  });
});
