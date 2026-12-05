import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { Subject, of, throwError } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AuthService } from '../../../core/services/auth.service';
import { PlanAccessStore, allowanceState, benefit, validUsage } from './plan-access.store';
import { PlanUsage, PlanUsageApi } from './plan-usage.api';
import { usage, catalog } from './plan-access.testing';

function setup() {
  const auth = { isAuthenticated: signal(true), authRevision: signal(0) };
  const api = { usage: vi.fn(() => of(usage())), catalog: vi.fn(() => of(catalog())) };
  TestBed.configureTestingModule({
    providers: [
      { provide: PlanUsageApi, useValue: api },
      { provide: AuthService, useValue: auth },
    ],
  });
  const store = TestBed.inject(PlanAccessStore);
  TestBed.tick();
  return { store, api, auth };
}
afterEach(() => {
  TestBed.resetTestingModule();
  vi.useRealTimers();
});

describe('Plan access read model', () => {
  it('deduplicates simultaneous reads from multiple feature panels', () => {
    const { store, api } = setup();
    const response = new Subject<PlanUsage>();
    api.usage.mockReturnValue(response);
    store.ensure();
    store.ensure();
    expect(api.usage).toHaveBeenCalledTimes(1);
    response.next(usage());
    store.ensure();
    expect(api.usage).toHaveBeenCalledTimes(1);
    expect(store.membership()).toBe('free');
  });
  it('keeps a refresh requested during an in-flight usage read instead of losing a consumption update', async () => {
    const { store, api } = setup();
    const response = new Subject<PlanUsage>();
    api.usage.mockReturnValueOnce(response);
    store.ensure();
    store.refreshUsage();
    const updated = usage();
    updated.features[1].used = 1;
    updated.features[1].remaining = 4;
    api.usage.mockReturnValue(of(updated));
    response.next(usage());
    await Promise.resolve();
    expect(api.usage).toHaveBeenCalledTimes(2);
    expect(store.row('writing.grading')?.remaining).toBe(4);
  });
  it('uses server observation time when the device clock is ahead', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2040-01-01T00:00:00Z'));
    const { store, api } = setup();
    api.usage.mockReturnValue(
      of(
        usage({
          plan: 'PREMIUM',
          observedAt: '2030-01-01T00:00:00Z',
          premiumExpiresAt: '2030-01-10T00:00:00Z',
        }),
      ),
    );
    store.ensure();
    expect(store.membership()).toBe('premium');
    expect(store.now()).toBe(Date.parse('2030-01-01T00:00:00Z'));
  });
  it('distinguishes active Premium, expiring Premium and formerly Premium', () => {
    const { store } = setup();
    store.usage.set(
      usage({
        plan: 'PREMIUM',
        premiumExpiresAt: new Date(Date.now() + 10 * 86400000).toISOString(),
      }),
    );
    expect(store.membership()).toBe('premium');
    store.usage.set(
      usage({ plan: 'PREMIUM', premiumExpiresAt: new Date(Date.now() + 86400000).toISOString() }),
    );
    expect(store.membership()).toBe('expiring');
    store.usage.set(usage({ premiumExpiresAt: new Date(Date.now() - 1000).toISOString() }));
    expect(store.membership()).toBe('expired');
    expect(store.isPremium()).toBe(false);
  });
  it('does not advertise expired Premium rights from a stale server projection', () => {
    const { store, api } = setup();
    api.usage.mockReturnValue(
      of(usage({ plan: 'PREMIUM', premiumExpiresAt: new Date(Date.now() - 1).toISOString() })),
    );
    store.ensure();
    expect(store.membership()).toBe('unknown');
    expect(store.error()).toBe(true);
  });
  it('refreshes at the exact expiration boundary, retaining server consumption after downgrade', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2030-01-01T00:00:00Z'));
    const { store, api } = setup();
    api.usage.mockReturnValueOnce(
      of(usage({ plan: 'PREMIUM', premiumExpiresAt: '2030-01-01T00:00:01Z' })),
    );
    store.ensure();
    const downgraded = usage({
      observedAt: '2030-01-01T00:00:01Z',
      premiumExpiresAt: '2030-01-01T00:00:01Z',
    });
    downgraded.features[1] = { ...downgraded.features[1], used: 8, remaining: 0 };
    api.usage.mockReturnValue(of(downgraded));
    vi.advanceTimersByTime(1000);
    expect(api.usage).toHaveBeenCalledTimes(2);
    expect(store.membership()).toBe('expired');
    expect(store.row('writing.grading')?.used).toBe(8);
    expect(store.state('writing.grading')).toBe('exhausted');
  });
  it('refreshes on the earliest feature reset, not hardcoded local midnight', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2030-01-01T00:00:00Z'));
    const { store, api } = setup();
    const data = usage();
    data.features[2].resetsAt = '2030-01-01T00:00:01Z';
    api.usage.mockReturnValueOnce(of(data));
    store.ensure();
    vi.advanceTimersByTime(1000);
    expect(api.usage).toHaveBeenCalledTimes(2);
  });
  it('clears account-scoped data and cancels old reads when the account changes', () => {
    const { store, api, auth } = setup();
    const old = new Subject<PlanUsage>();
    api.usage.mockReturnValueOnce(old);
    store.ensure();
    auth.authRevision.update((v) => v + 1);
    TestBed.tick();
    expect(api.usage).toHaveBeenCalledTimes(2);
    old.next(usage({ plan: 'PREMIUM' }));
    expect(store.membership()).toBe('free');
    auth.isAuthenticated.set(false);
    auth.authRevision.update((v) => v + 1);
    TestBed.tick();
    expect(store.usage()).toBeNull();
    expect(store.catalog()).toBeNull();
  });
  it('fails closed on duplicate, partial, invalid and negative usage projections', () => {
    const data = usage();
    expect(validUsage(data)).toBe(true);
    expect(validUsage({ ...data, features: data.features.slice(1) })).toBe(false);
    const duplicate = usage();
    duplicate.features[0] = duplicate.features[1];
    expect(validUsage(duplicate)).toBe(false);
    const negative = usage();
    negative.features[0].remaining = -1;
    expect(validUsage(negative)).toBe(false);
    expect(validUsage({ ...data, premiumExpiresAt: 'invalid' })).toBe(false);
  });
  it('keeps unknown, blocked, exhausted and stale rows distinct', () => {
    const row = usage().features[1];
    expect(allowanceState({ ...row, remaining: 0 })).toBe('exhausted');
    expect(allowanceState({ ...row, remaining: 0, blocked: true })).toBe('blocked');
    expect(allowanceState({ ...row, remaining: null, state: 'UNTRACKED' })).toBe('unknown');
    expect(allowanceState({ ...row, resetsAt: '2000-01-01T00:00:00Z' })).toBe('unknown');
  });
  it('never sells renewal as a refill and only suggests a genuinely higher allowance', () => {
    const { store } = setup();
    store.ensure();
    expect(store.canUpgrade('writing.grading')).toBe(true);
    store.usage.set(usage({ plan: 'PREMIUM' }));
    expect(store.canUpgrade('writing.grading')).toBe(false);
    const free = usage();
    free.features[1].blocked = true;
    store.usage.set(free);
    expect(store.canUpgrade('writing.grading')).toBe(false);
    free.features[1].blocked = false;
    free.features[1].limit = 25;
    store.usage.set(structuredClone(free));
    expect(store.canUpgrade('writing.grading')).toBe(false);
    free.features[1].limit = 5;
    free.features[1].used = 20;
    store.usage.set(structuredClone(free));
    expect(store.canUpgrade('writing.grading')).toBe(false);
    free.features[1].used = 0;
    free.features[1].state = 'BASELINE_UNKNOWN';
    store.usage.set(structuredClone(free));
    expect(store.canUpgrade('writing.grading')).toBe(false);
    free.features[1].state = 'AVAILABLE';
    free.features[1].timezone = 'Asia/Ho_Chi_Minh';
    store.usage.set(structuredClone(free));
    expect(store.canUpgrade('writing.grading')).toBe(false);
  });
  it('does not invent a benefit for inherited/unknown, duplicate or mismatched units', () => {
    const data = catalog();
    data.benefits[3].limit = null;
    expect(benefit(data, 'writing.grading', 'PREMIUM')).toBeUndefined();
    data.benefits.push(data.benefits[0]);
    expect(benefit(data, 'speaking.practice', 'FREE')).toBeUndefined();
    data.benefits[5].unit = 'SECONDS';
    expect(benefit(data, 'reading.explanation', 'PREMIUM')).toBeUndefined();
  });
  it('clears stale numbers on refresh failures and supports read-only retry', () => {
    const { store, api } = setup();
    store.ensure();
    api.usage.mockReturnValueOnce(throwError(() => new Error('offline')));
    store.refreshUsage();
    expect(store.error()).toBe(true);
    expect(store.usage()).toBeNull();
    expect(store.state('writing.grading')).toBe('unknown');
    store.refreshUsage();
    expect(store.error()).toBe(false);
    expect(store.membership()).toBe('free');
  });
  it('refreshes grants on return to the tab and removes listeners on destroy', () => {
    vi.useFakeTimers();
    const { store, api } = setup();
    store.ensure();
    vi.advanceTimersByTime(16000);
    window.dispatchEvent(new Event('focus'));
    expect(api.usage).toHaveBeenCalledTimes(2);
    TestBed.resetTestingModule();
    vi.advanceTimersByTime(16000);
    window.dispatchEvent(new Event('focus'));
    expect(api.usage).toHaveBeenCalledTimes(2);
  });
});
