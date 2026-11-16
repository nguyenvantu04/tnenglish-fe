import { describe, expect, it, vi } from 'vitest';
import { PlayerPage, shouldIgnoreShortcut } from './player-page';

describe('Player keyboard boundaries', () => {
  it.each(['button', 'a', 'input', 'textarea', 'select'])(
    'leaves native keyboard activation to %s controls, including nested content', (tag) => {
      const control = document.createElement(tag);
      const child = document.createElement('span');
      control.append(child);
      const event = new KeyboardEvent('keydown', { code: 'Space' });
      Object.defineProperty(event, 'target', { value: child });
      expect(shouldIgnoreShortcut(event)).toBe(true);
    },
  );

  it.each([
    { ctrlKey: true }, { metaKey: true }, { altKey: true }, { shiftKey: true }, { repeat: true },
  ])('ignores modified or repeated shortcuts: %j', (options) => {
    expect(shouldIgnoreShortcut(new KeyboardEvent('keydown', { code: 'Digit1', ...options }))).toBe(true);
  });

  it('respects a keyboard event already handled by a child', () => {
    const event = new KeyboardEvent('keydown', { code: 'Space', cancelable: true });
    event.preventDefault();
    expect(shouldIgnoreShortcut(event)).toBe(true);
  });

  it.each(['QUESTION', 'REVEALED'])('does not alter the session behind an open leave dialog in %s', (phase) => {
    const reveal = vi.fn();
    const rate = vi.fn();
    const context = {
      pending: () => false,
      leaveDialogOpen: () => true,
      store: { state: () => ({ phase }), reveal, rate },
      revealed: () => phase === 'REVEALED',
      ratings: ['AGAIN', 'HARD', 'GOOD', 'EASY'],
    } as unknown as PlayerPage;
    PlayerPage.prototype.onKey.call(context, new KeyboardEvent('keydown', {
      code: phase === 'QUESTION' ? 'Space' : 'Digit1', cancelable: true,
    }));
    expect(reveal).not.toHaveBeenCalled();
    expect(rate).not.toHaveBeenCalled();
  });

  it('keeps unmodified study shortcuts available outside controls and dialogs', () => {
    expect(shouldIgnoreShortcut(new KeyboardEvent('keydown', { code: 'Space' }))).toBe(false);
    const reveal = vi.fn();
    const context = {
      pending: () => false,
      leaveDialogOpen: () => false,
      store: { state: () => ({ phase: 'QUESTION' }), reveal },
      revealed: () => false,
    } as unknown as PlayerPage;
    PlayerPage.prototype.onKey.call(context, new KeyboardEvent('keydown', { code: 'Space', cancelable: true }));
    expect(reveal).toHaveBeenCalledTimes(1);
  });
});
