import { signal } from '@angular/core';
import { describe, expect, it, vi } from 'vitest';
import { PlayerPage } from './player-page';

/** Lifecycle promise contract only: fake store/audio/dialog, not browser/router E2E. */
describe('Player leave confirmation destruction', () => {
  it('settles an open confirmation as false on destruction without waiting for a close event', async () => {
    const { page, dialog, abandon, reset, stop } = setup();
    const confirmation = page.confirmLeave();
    let result: boolean | undefined;
    void confirmation.then((allowed) => { result = allowed; });
    page.ngOnDestroy();
    await Promise.resolve();
    expect(reset).toHaveBeenCalledTimes(1);
    expect(stop).toHaveBeenCalledTimes(1);
    expect(result).toBe(false);
    dialog.closeWith('leave');
    await Promise.resolve();
    expect(abandon).not.toHaveBeenCalled();
    expect(await page.confirmLeave()).toBe(false);
  });

  it('settles as false during abandonment and ignores its late success', async () => {
    const { page, dialog, abandon } = setup();
    let complete!: (success: boolean) => void;
    abandon.mockReturnValue(new Promise<boolean>((resolve) => { complete = resolve; }));
    const confirmation = page.confirmLeave();
    let result: boolean | undefined;
    void confirmation.then((allowed) => { result = allowed; });
    dialog.closeWith('leave');
    expect(abandon).toHaveBeenCalledTimes(1);
    page.ngOnDestroy();
    await Promise.resolve();
    expect(result).toBe(false);
    complete(true);
    await Promise.resolve();
    expect(await confirmation).toBe(false);
    expect(await page.confirmLeave()).toBe(false);
  });
});

function setup() {
  const abandon = vi.fn<() => Promise<boolean>>().mockResolvedValue(true);
  const reset = vi.fn();
  const stop = vi.fn();
  const page = Object.assign(Object.create(PlayerPage.prototype), {
    store: {
      state: () => ({ phase: 'QUESTION', userId: 'user-a', boundSessionId: 'session-a', pending: null }),
      reset,
    },
    audio: { stop },
    leaveDialogOpen: signal(false),
    leavePromise: null,
    leaving: false,
    abandonAndWait: abandon,
  }) as PlayerPage;
  const dialog = { closeWith: (value: string) => page.decideLeave(value === 'leave') };
  return { page, dialog, abandon, reset, stop };
}
