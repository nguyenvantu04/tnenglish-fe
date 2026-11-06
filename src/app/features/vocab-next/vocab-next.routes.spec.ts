import { describe, expect, it } from 'vitest';
import { routes } from '../../app.routes';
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
  });
});
