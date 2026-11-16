import { signal } from '@angular/core';
import { describe, expect, it, vi } from 'vitest';
import { PlayerPage } from './player-page';

/** Characterize the existing route-guard contract without simulating browser focus trapping. */
describe('Player leave confirmation contract', () => {
  it('shares one confirmation between repeated guard requests and stays on cancel', async () => {
    const { page, dialog, abandon } = setup('QUESTION');
    const first = page.confirmLeave();
    expect(page.confirmLeave()).toBe(first);
    expect(page.leaveDialogOpen()).toBe(true);
    dialog.closeWith('');
    expect(await first).toBe(false);
    expect(abandon).not.toHaveBeenCalled();
    const next = page.confirmLeave();
    expect(next).not.toBe(first);
    dialog.closeWith('stay');
    expect(await next).toBe(false);
  });

  it('allows leaving an active session only after abandonment succeeds', async () => {
    const { page, dialog, abandon } = setup('REVEALED');
    let finish!: (success: boolean) => void;
    abandon.mockReturnValue(new Promise<boolean>((resolve) => { finish = resolve; }));
    let resolved = false;
    const pending = page.confirmLeave();
    void pending.then(() => { resolved = true; });
    dialog.closeWith('leave');
    expect(abandon).toHaveBeenCalledTimes(1);
    expect(resolved).toBe(false);
    expect(page.confirmLeave()).toBe(pending);
    finish(true);
    expect(await pending).toBe(true);
    expect(await page.confirmLeave()).toBe(true);
    expect(page.leaveDialogOpen()).toBe(false);
  });

  it('keeps the user in the session after abandonment fails and permits a new confirmation', async () => {
    const { page, dialog, abandon } = setup('READY_TO_COMPLETE');
    abandon.mockResolvedValue(false);
    const first = page.confirmLeave();
    dialog.closeWith('leave');
    expect(await first).toBe(false);
    const second = page.confirmLeave();
    expect(page.leaveDialogOpen()).toBe(true);
    dialog.closeWith('stay');
    expect(await second).toBe(false);
  });

  it.each(['COMPLETED', 'ABANDONED', 'EXPIRED', 'IDLE'])(
    'does not open a confirmation or send abandonment in %s', async (phase) => {
      const { page, abandon } = setup(phase);
      expect(await page.confirmLeave()).toBe(true);
      expect(page.leaveDialogOpen()).toBe(false);
      expect(abandon).not.toHaveBeenCalled();
    },
  );
});

function setup(phase: string) {
  const abandon = vi.fn<() => Promise<boolean>>().mockResolvedValue(true);
  const page = Object.assign(Object.create(PlayerPage.prototype), {
    store: { state: () => ({ phase }) },
    leaveDialogOpen: signal(false),
    leavePromise: null,
    leaving: false,
    abandonAndWait: abandon,
  }) as PlayerPage;
  const dialog = { closeWith: (value: string) => page.decideLeave(value === 'leave') };
  return { page, dialog, abandon };
}
