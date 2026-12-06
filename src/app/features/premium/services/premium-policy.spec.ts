import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AuthService } from '../../../core/services/auth.service';
import { PlanAccessStore, USAGE_FEATURES, benefit } from './plan-access.store';
import { catalog, usage } from './plan-access.testing';
import { PlanCatalog, PlanUsage, PlanUsageApi } from './plan-usage.api';

// Approved policy fixture, never a frontend fallback or multiplier.
const limits = {
  FREE: [1800, 5, 30, 5, 20],
  PREMIUM: [3600, 15, 90, 15, 60],
};
function policy(): PlanCatalog {
  const data = catalog();
  data.version = 'premium-policy-approved';
  data.benefits = USAGE_FEATURES.flatMap((feature, index) =>
    (['FREE', 'PREMIUM'] as const).map((plan) => ({
      feature,
      plan,
      unit: feature === 'speaking.practice' ? ('SECONDS' as const) : ('OPERATIONS' as const),
      period: 'DAY' as const,
      timezone: index < 2 ? 'Asia/Ho_Chi_Minh' : 'UTC',
      limit: limits[plan][index],
      state: 'AVAILABLE',
      revision: plan === 'PREMIUM' ? 1 : 0,
    })),
  );
  return data;
}
function snapshot(plan: 'FREE' | 'PREMIUM', consumed = limits.FREE): PlanUsage {
  const data = usage({
    plan,
    observedAt: '2030-01-01T00:00:00Z',
    premiumExpiresAt: plan === 'PREMIUM' ? '2030-02-01T00:00:00Z' : null,
  });
  data.features = data.features.map((row, index) => ({
    ...row,
    timezone: index < 2 ? 'Asia/Ho_Chi_Minh' : 'UTC',
    limit: limits[plan][index],
    used: consumed[index],
    remaining: Math.max(0, limits[plan][index] - consumed[index]),
  }));
  return data;
}
function setup() {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2030-01-01T00:00:00Z'));
  const api = { usage: vi.fn(() => of(snapshot('FREE'))), catalog: vi.fn(() => of(policy())) };
  TestBed.configureTestingModule({
    providers: [
      { provide: PlanUsageApi, useValue: api },
      {
        provide: AuthService,
        useValue: { isAuthenticated: signal(true), authRevision: signal(0) },
      },
    ],
  });
  const store = TestBed.inject(PlanAccessStore);
  store.ensure();
  return { store, api };
}
afterEach(() => {
  TestBed.resetTestingModule();
  vi.useRealTimers();
});

describe('Approved Premium policy remains server-authoritative', () => {
  it('offers all five genuine increases only to exhausted Free users, without frontend arithmetic', () => {
    const { store } = setup();
    USAGE_FEATURES.forEach((feature, index) => {
      expect(store.state(feature)).toBe('exhausted');
      expect(store.canUpgrade(feature)).toBe(true);
      expect(benefit(store.catalog(), feature, 'FREE')?.limit).toBe(limits.FREE[index]);
      expect(benefit(store.catalog(), feature, 'PREMIUM')?.limit).toBe(limits.PREMIUM[index]);
    });
  });
  it('upgrades all five limits while preserving consumption and giving only the remaining difference', () => {
    const { store, api } = setup();
    api.usage.mockReturnValue(of(snapshot('PREMIUM')));
    store.refreshUsage();
    expect(store.membership()).toBe('premium');
    USAGE_FEATURES.forEach((feature, index) => {
      expect(store.row(feature)?.used).toBe(limits.FREE[index]);
      expect(store.row(feature)?.remaining).toBe(limits.PREMIUM[index] - limits.FREE[index]);
      expect(store.canUpgrade(feature)).toBe(false);
    });
  });
  it('keeps above-Free consumption and exhaustion after Premium expires', () => {
    const { store, api } = setup();
    const consumed = [2000, 8, 40, 8, 30];
    api.usage.mockReturnValue(of(snapshot('PREMIUM', consumed)));
    store.refreshUsage();
    const downgraded = snapshot('FREE', consumed);
    downgraded.premiumExpiresAt = '2029-12-31T23:59:59Z';
    api.usage.mockReturnValue(of(downgraded));
    store.refreshUsage();
    expect(store.membership()).toBe('expired');
    USAGE_FEATURES.forEach((feature, index) => {
      expect(store.row(feature)?.used).toBe(consumed[index]);
      expect(store.row(feature)?.limit).toBe(limits.FREE[index]);
      expect(store.state(feature)).toBe('exhausted');
    });
  });
  it('renewal changes expiry only and never replenishes daily usage', () => {
    const { store, api } = setup();
    const premium = snapshot('PREMIUM', [3500, 14, 89, 14, 59]);
    api.usage.mockReturnValue(of(premium));
    store.refreshUsage();
    const before = structuredClone(store.usage()!.features);
    api.usage.mockReturnValue(of({ ...premium, premiumExpiresAt: '2030-05-01T00:00:00Z' }));
    store.refreshUsage();
    expect(store.usage()?.features).toEqual(before);
    expect(store.usage()?.premiumExpiresAt).toBe('2030-05-01T00:00:00Z');
  });
  it('never recommends an upgrade over an equivalent bonus, a block or an unknown policy', () => {
    const { store, api } = setup();
    const free = snapshot('FREE');
    free.features[1] = { ...free.features[1], bonus: 10, limit: 15, remaining: 10 };
    api.usage.mockReturnValue(of(free));
    store.refreshUsage();
    expect(store.canUpgrade('writing.grading')).toBe(false);
    free.features[2].blocked = true;
    store.usage.set(structuredClone(free));
    expect(store.canUpgrade('reading.explanation')).toBe(false);
    const unknown = policy();
    unknown.benefits.find(
      (row) => row.feature === 'vocabulary.word-lookup' && row.plan === 'PREMIUM',
    )!.state = 'BASELINE_UNKNOWN';
    store.catalog.set(unknown);
    expect(store.canUpgrade('vocabulary.word-lookup')).toBe(false);
  });
});
