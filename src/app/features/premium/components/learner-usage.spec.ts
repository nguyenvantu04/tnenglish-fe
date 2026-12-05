import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideTransloco, TranslocoLoader } from '@jsverse/transloco';
import { of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { FeatureAllowance } from './feature-allowance';
import { PlanMembership } from './plan-membership';
import { PlanAccessStore, allowanceState } from '../services/plan-access.store';
import { usage } from '../services/plan-access.testing';
import { LearnerNavigation } from '../../../shared/components/learner-header/learner-header';
import { PlanUsagePage } from '../pages/plan-usage-page/plan-usage-page';
import { PageScroll } from '../../../core/navigation/page-scroll.directive';

class Loader implements TranslocoLoader {
  getTranslation() {
    return of({
      learnerUsage: {
        left: '{{amount}} left today',
        operations: '{{count}} uses',
        extra: 'Extra {{amount}}',
        until: 'use by',
        viewBenefits: 'View Premium benefits',
        membership: {
          free: 'Free',
          premium: 'Premium active',
          expiring: 'Premium expires soon',
          expired: 'Premium expired · Using Free',
          unknown: 'Checking plan',
        },
        state: {
          ready: 'Ready',
          exhausted: 'Used up today',
          blocked: 'Requests paused',
          unknown: 'Usage unconfirmed',
        },
      },
      planUsage: { minutesSeconds: '{{minutes}} min {{seconds}} sec' },
    });
  }
}
async function setup(
  component:
    | typeof FeatureAllowance
    | typeof PlanMembership
    | typeof PlanUsagePage = FeatureAllowance,
) {
  const scroll = { attach: vi.fn(), detach: vi.fn() };
  const snapshot = signal(usage());
  const membership = signal('free');
  const access = {
    usage: snapshot,
    membership,
    isPremium: () => ['premium', 'expiring'].includes(membership()),
    loading: signal(false),
    error: signal(false),
    ensure: vi.fn(),
    refresh: vi.fn(),
    refreshUsage: vi.fn(),
    row: (feature: string) => snapshot().features.find((row) => row.feature === feature),
    state: (feature: string) =>
      allowanceState(snapshot().features.find((row) => row.feature === feature)),
    canUpgrade: (feature: string) => membership() === 'free' && feature === 'writing.grading',
  };
  await TestBed.configureTestingModule({
    imports: [component],
    providers: [
      provideRouter([]),
      LearnerNavigation,
      { provide: PageScroll, useValue: scroll },
      { provide: PlanAccessStore, useValue: access },
      provideTransloco({
        config: { availableLangs: ['en'], defaultLang: 'en', prodMode: true },
        loader: Loader,
      }),
    ],
  }).compileComponents();
  const fixture = TestBed.createComponent(component as typeof FeatureAllowance);
  if (component === FeatureAllowance) fixture.componentRef.setInput('feature', 'writing.grading');
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
  return {
    fixture,
    access,
    scroll,
    snapshot,
    membership,
    text: () => fixture.nativeElement.textContent as string,
  };
}

describe('Learner usage presentation', () => {
  it('shows remaining operations and opens plan details without replacing a draft tab', async () => {
    const { fixture, text, access } = await setup();
    expect(text()).toContain('5 uses left today');
    expect(access.ensure).toHaveBeenCalledTimes(1);
    const link = fixture.nativeElement.querySelector('a');
    expect(link.getAttribute('href')).toBe('/home/plan-usage');
    expect(link.target).toBe('_blank');
    expect(link.rel).toContain('noopener');
  });
  it('offers comparison only for exhausted Free, never a refill for active Premium', async () => {
    const { fixture, snapshot, membership } = await setup();
    const data = usage();
    data.features[1].remaining = 0;
    snapshot.set(data);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('a[href="/home/premium"]')).not.toBeNull();
    membership.set('premium');
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('a[href="/home/premium"]')).toBeNull();
  });
  it('does not render unknown data as zero and refresh never repeats a consuming request', async () => {
    const { fixture, snapshot, access, text } = await setup();
    const data = usage();
    data.features[1].remaining = null;
    data.features[1].state = 'UNTRACKED';
    snapshot.set(data);
    fixture.detectChanges();
    expect(text()).toContain('Usage unconfirmed');
    expect(text()).not.toContain('0 uses left');
    fixture.nativeElement.querySelector('button').click();
    expect(access.refreshUsage).toHaveBeenCalledTimes(1);
  });
  it('reads shared usage without initiating a consuming action or redundant refresh', async () => {
    const { fixture, access } = await setup();
    fixture.detectChanges();
    expect(access.ensure).toHaveBeenCalledTimes(1);
    expect(access.refreshUsage).not.toHaveBeenCalled();
  });
  it('formats speaking seconds without dropping partial minutes and shows grant expiry', async () => {
    const { fixture, snapshot, text } = await setup();
    const data = usage();
    data.features[0].remaining = 125;
    data.features[0].bonus = 65;
    snapshot.set(data);
    fixture.componentRef.setInput('feature', 'speaking.practice');
    fixture.detectChanges();
    expect(text()).toContain('2 min 5 sec left today');
    expect(text()).toContain('Extra 1 min 5 sec');
    expect(text()).toContain('use by');
  });
  it('shows downgrade explicitly rather than displaying a stale Premium badge', async () => {
    const { fixture, snapshot, membership, text } = await setup(PlanMembership);
    membership.set('expired');
    snapshot.set(usage({ premiumExpiresAt: '2020-01-01T00:00:00Z' }));
    fixture.detectChanges();
    expect(text()).toContain('Premium expired · Using Free');
    expect(fixture.nativeElement.querySelector('a[href="/home/premium"]')).not.toBeNull();
  });
  it('invites Free members to view benefits without claiming higher AI allowances', async () => {
    const { fixture } = await setup(PlanMembership);
    const link = fixture.nativeElement.querySelector('a[href="/home/premium"]');
    expect(link.textContent.trim()).toBe('View Premium benefits');
  });
  it('can suppress duplicate membership CTAs on the checkout page', async () => {
    const { fixture, membership } = await setup(PlanMembership);
    membership.set('expiring');
    fixture.componentRef.setInput('showActions', false);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('a')).toBeNull();
  });
  it('owns a bounded scrolling viewport inside the overflow-hidden learner shell', async () => {
    const { fixture, scroll } = await setup(PlanUsagePage);
    const viewport = fixture.nativeElement.querySelector('main');
    expect(viewport.classList.contains('h-dvh')).toBe(true);
    expect(viewport.classList.contains('overflow-y-auto')).toBe(true);
    expect(scroll.attach).toHaveBeenCalledWith(viewport);
    fixture.destroy();
    expect(scroll.detach).toHaveBeenCalledWith(viewport);
  });
  it('renders all five feature cards, capped progress, and read-only refresh on the usage page', async () => {
    const { fixture, snapshot, access, text } = await setup(PlanUsagePage);
    const data = usage();
    data.features[1].used = 8;
    data.features[1].remaining = 0;
    data.features[1].bonus = 2;
    snapshot.set(data);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelectorAll('article')).toHaveLength(5);
    const bar = fixture.nativeElement.querySelectorAll('[role="progressbar"]')[1];
    expect(bar.getAttribute('aria-valuenow')).toBe('5');
    expect(bar.getAttribute('aria-valuemax')).toBe('5');
    expect(text()).toContain('Extra 2');
    fixture.nativeElement.querySelector('[data-usage-refresh]').click();
    expect(access.refresh).toHaveBeenCalledTimes(1);
  });
});
