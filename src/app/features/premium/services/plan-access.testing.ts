import { PlanCatalog, PlanUsage } from './plan-usage.api';
import { USAGE_FEATURES } from './plan-access.store';

export function usage(overrides: Partial<PlanUsage> = {}): PlanUsage {
  return {
    plan: 'FREE',
    premiumExpiresAt: null,
    observedAt: new Date().toISOString(),
    mode: 'CURRENT_DAILY_LIMITS',
    features: USAGE_FEATURES.map((feature) => ({
      feature,
      timezone: 'UTC',
      period: '2099-01-01',
      resetsAt: '2099-01-02T00:00:00Z',
      limit: feature === 'speaking.practice' ? 600 : 5,
      used: 0,
      remaining: feature === 'speaking.practice' ? 600 : 5,
      bonus: 0,
      blocked: false,
      state: 'AVAILABLE',
    })),
    ...overrides,
  };
}
export function catalog(): PlanCatalog {
  return {
    version: 'catalog-test',
    currency: 'VND',
    durationUnit: 'CALENDAR_MONTH',
    timezone: 'Asia/Ho_Chi_Minh',
    allowanceMode: 'CURRENT_DAILY_LIMITS',
    offers: [
      { packageType: 'ONE_MONTH', months: 1, amountVnd: 50000 },
      { packageType: 'THREE_MONTHS', months: 3, amountVnd: 120000 },
      { packageType: 'ONE_YEAR', months: 12, amountVnd: 365000 },
    ],
    benefits: USAGE_FEATURES.flatMap((feature) =>
      (['FREE', 'PREMIUM'] as const).map((plan) => ({
        feature,
        plan,
        unit: feature === 'speaking.practice' ? ('SECONDS' as const) : ('OPERATIONS' as const),
        period: 'DAY' as const,
        timezone: 'UTC',
        limit: plan === 'FREE' ? 5 : 20,
        state: 'AVAILABLE',
        revision: 1,
      })),
    ),
  };
}
