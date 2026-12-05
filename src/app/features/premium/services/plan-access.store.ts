import { DOCUMENT } from '@angular/common';
import { DestroyRef, Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { Subscription } from 'rxjs';
import { AuthService } from '../../../core/services/auth.service';
import { PlanBenefit, PlanCatalog, PlanUsage, PlanUsageApi, PlanUsageRow } from './plan-usage.api';

export const USAGE_FEATURES = [
  'speaking.practice',
  'writing.grading',
  'reading.explanation',
  'vocabulary.context-reading',
  'vocabulary.word-lookup',
] as const;
export type UsageFeature = (typeof USAGE_FEATURES)[number];
export type Membership = 'unknown' | 'free' | 'premium' | 'expiring' | 'expired';
export type AllowanceState = 'unknown' | 'ready' | 'exhausted' | 'blocked';
const validDate = (value: unknown): value is string =>
  typeof value === 'string' && Number.isFinite(Date.parse(value));
const count = (value: unknown) =>
  value === null || (Number.isSafeInteger(value) && (value as number) >= 0);

/** Reject incomplete projections rather than interpreting missing usage as zero or unlimited. */
export function validUsage(value: PlanUsage): boolean {
  return (
    !!value &&
    ['FREE', 'PREMIUM'].includes(value.plan) &&
    validDate(value.observedAt) &&
    (value.premiumExpiresAt === null || validDate(value.premiumExpiresAt)) &&
    Array.isArray(value.features) &&
    value.features.length === USAGE_FEATURES.length &&
    USAGE_FEATURES.every(
      (feature) => value.features.filter((row) => row?.feature === feature).length === 1,
    ) &&
    value.features.every(
      (row) =>
        !!row &&
        validDate(row.resetsAt) &&
        typeof row.period === 'string' &&
        typeof row.timezone === 'string' &&
        typeof row.blocked === 'boolean' &&
        ['AVAILABLE', 'UNTRACKED', 'UNAVAILABLE', 'BASELINE_UNKNOWN'].includes(row.state) &&
        count(row.limit) &&
        count(row.used) &&
        count(row.remaining) &&
        Number.isSafeInteger(row.bonus) &&
        row.bonus >= 0,
    )
  );
}

export function allowanceState(row: PlanUsageRow | undefined, now = Date.now()): AllowanceState {
  if (!row || !validDate(row.resetsAt) || Date.parse(row.resetsAt) <= now) return 'unknown';
  if (row.blocked) return 'blocked';
  if (
    row.state !== 'AVAILABLE' ||
    row.remaining === null ||
    row.limit === null ||
    row.used === null
  )
    return 'unknown';
  return row.remaining === 0 ? 'exhausted' : 'ready';
}

export function benefit(
  catalog: PlanCatalog | null,
  feature: string,
  plan: 'FREE' | 'PREMIUM',
): PlanBenefit | undefined {
  const matches = Array.isArray(catalog?.benefits)
    ? catalog.benefits.filter((row) => row?.feature === feature && row.plan === plan)
    : [];
  const row = matches.length === 1 ? matches[0] : undefined;
  return row &&
    row.state === 'AVAILABLE' &&
    row.period === 'DAY' &&
    count(row.limit) &&
    row.limit !== null &&
    row.unit === (feature === 'speaking.practice' ? 'SECONDS' : 'OPERATIONS')
    ? row
    : undefined;
}

/** Shared read model only. Consumption and eligibility remain enforced by the feature APIs. */
@Injectable({ providedIn: 'root' })
export class PlanAccessStore {
  private readonly api = inject(PlanUsageApi);
  private readonly auth = inject(AuthService);
  private readonly document = inject(DOCUMENT);
  private readonly destroy = inject(DestroyRef);
  readonly usage = signal<PlanUsage | null>(null);
  readonly catalog = signal<PlanCatalog | null>(null);
  readonly loading = signal(false);
  readonly error = signal(false);
  readonly catalogLoading = signal(false);
  readonly catalogError = signal(false);
  readonly now = signal(Date.now());
  private read?: Subscription;
  private catalogRead?: Subscription;
  private loadedAt = 0;
  private serverOffset = 0;
  private requested = false;
  private epoch = 0;
  private boundary = 0;
  private refreshQueued = false;
  private disposed = false;
  private lastAuthRevision = this.auth.authRevision();

  readonly membership = computed<Membership>(() => {
    const snapshot = this.usage();
    if (!snapshot) return 'unknown';
    const expiry = Date.parse(snapshot.premiumExpiresAt ?? '');
    if (snapshot.plan === 'PREMIUM') {
      // Never continue advertising expired rights while the authoritative refresh is pending.
      if (Number.isFinite(expiry) && expiry <= this.now()) return 'unknown';
      return Number.isFinite(expiry) && expiry - this.now() <= 3 * 86400000
        ? 'expiring'
        : 'premium';
    }
    return Number.isFinite(expiry) && expiry <= this.now() ? 'expired' : 'free';
  });
  readonly isPremium = computed(() => ['premium', 'expiring'].includes(this.membership()));

  constructor() {
    effect(() => {
      const revision = this.auth.authRevision();
      if (revision === this.lastAuthRevision) return;
      this.lastAuthRevision = revision;
      untracked(() => {
        this.epoch++;
        this.read?.unsubscribe();
        this.catalogRead?.unsubscribe();
        this.refreshQueued = false;
        this.error.set(false);
        this.catalogError.set(false);
        this.loading.set(false);
        this.catalogLoading.set(false);
        this.usage.set(null);
        this.catalog.set(null);
        this.boundary = 0;
        this.loadedAt = 0;
        this.serverOffset = 0;
        if (this.requested && this.auth.isAuthenticated()) this.refresh();
      });
    });
    const revisit = () => {
      if (this.document.visibilityState === 'hidden' || !this.requested) return;
      this.checkTime();
      if (Date.now() - this.loadedAt >= 15000) this.refresh();
    };
    this.document.defaultView?.addEventListener('focus', revisit);
    this.document.addEventListener('visibilitychange', revisit);
    const clock = setInterval(() => this.checkTime(), 1000);
    this.destroy.onDestroy(() => {
      this.disposed = true;
      clearInterval(clock);
      this.read?.unsubscribe();
      this.catalogRead?.unsubscribe();
      this.document.defaultView?.removeEventListener('focus', revisit);
      this.document.removeEventListener('visibilitychange', revisit);
    });
  }

  ensure(): void {
    this.requested = true;
    this.checkTime();
    if (!this.loading() && (!this.usage() || Date.now() - this.loadedAt >= 60000))
      this.refreshUsage();
    if (!this.catalog() && !this.catalogError()) this.loadCatalog();
  }

  refresh(): void {
    this.refreshUsage();
    this.loadCatalog();
  }

  refreshUsage(): void {
    this.requested = true;
    if (!this.auth.isAuthenticated()) return;
    if (this.loading()) {
      this.refreshQueued = true;
      return;
    }
    const epoch = this.epoch;
    this.loading.set(true);
    this.error.set(false);
    this.read = this.api.usage().subscribe({
      next: (data) => {
        if (epoch !== this.epoch) return;
        if (!validUsage(data)) {
          this.fail();
          return;
        }
        const now = Date.parse(data.observedAt);
        this.serverOffset = now - Date.now();
        this.now.set(now);
        if (
          data.plan === 'PREMIUM' &&
          data.premiumExpiresAt !== null &&
          Date.parse(data.premiumExpiresAt) <= now
        ) {
          this.fail();
          return;
        }
        this.usage.set(data);
        this.loading.set(false);
        this.loadedAt = Date.now();
        const times = data.features.map((row) => Date.parse(row.resetsAt));
        if (data.plan === 'PREMIUM' && data.premiumExpiresAt)
          times.push(Date.parse(data.premiumExpiresAt));
        this.boundary = Math.min(...times.filter((time) => time > now));
        this.drainRefresh();
      },
      error: () => {
        if (epoch === this.epoch) this.fail();
      },
    });
  }

  loadCatalog(): void {
    if (this.catalogLoading() || !this.auth.isAuthenticated()) return;
    const epoch = this.epoch;
    this.catalogLoading.set(true);
    this.catalogError.set(false);
    this.catalog.set(null);
    this.catalogRead = this.api.catalog().subscribe({
      next: (data) => {
        if (epoch !== this.epoch) return;
        if (!data?.version || !Array.isArray(data.benefits) || !Array.isArray(data.offers)) {
          this.catalog.set(null);
          this.catalogError.set(true);
        } else this.catalog.set(data);
        this.catalogLoading.set(false);
      },
      error: () => {
        if (epoch !== this.epoch) return;
        this.catalog.set(null);
        this.catalogError.set(true);
        this.catalogLoading.set(false);
      },
    });
  }

  row(feature: string): PlanUsageRow | undefined {
    return this.usage()?.features.find((row) => row.feature === feature);
  }
  state(feature: string): AllowanceState {
    if (this.loading()) return 'unknown';
    return allowanceState(this.row(feature), this.now());
  }
  improves(feature: string): boolean {
    const free = benefit(this.catalog(), feature, 'FREE');
    const premium = benefit(this.catalog(), feature, 'PREMIUM');
    return (
      !!free && !!premium && free.timezone === premium.timezone && premium.limit! > free.limit!
    );
  }
  canUpgrade(feature: string): boolean {
    if (
      !['free', 'expired'].includes(this.membership()) ||
      !['ready', 'exhausted'].includes(this.state(feature)) ||
      !this.improves(feature)
    )
      return false;
    const premium = benefit(this.catalog(), feature, 'PREMIUM');
    const row = this.row(feature);
    // Existing support bonuses can already exceed Premium's base allowance.
    return (
      row?.limit != null &&
      row.used != null &&
      row.timezone === premium!.timezone &&
      premium!.limit! > Math.max(row.limit, row.used)
    );
  }

  private checkTime(): void {
    this.now.set(Date.now() + this.serverOffset);
    if (this.boundary && this.now() >= this.boundary) {
      this.boundary = 0;
      this.refreshUsage();
    }
  }
  private fail(): void {
    this.usage.set(null);
    this.error.set(true);
    this.loading.set(false);
    this.boundary = 0;
    this.drainRefresh();
  }
  private drainRefresh(): void {
    if (!this.refreshQueued) return;
    this.refreshQueued = false;
    const epoch = this.epoch;
    queueMicrotask(() => {
      if (!this.disposed && epoch === this.epoch) this.refreshUsage();
    });
  }
}
