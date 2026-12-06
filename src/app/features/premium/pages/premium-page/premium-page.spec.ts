import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideTransloco, TranslocoLoader } from '@jsverse/transloco';
import { Subject, of, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { LearnerNavigation } from '../../../../shared/components/learner-header/learner-header';
import { ToastService } from '../../../../shared/services/toast.service';
import { PremiumService } from '../../services/premium.service';
import { PlanUsageApi } from '../../services/plan-usage.api';
import { PlanAccessStore } from '../../services/plan-access.store';
import { catalog } from '../../services/plan-access.testing';
import { PremiumPageComponent } from './premium-page';

class Loader implements TranslocoLoader {
  getTranslation() {
    return of({});
  }
}
async function render() {
  const register = vi.fn(() => of({ data: {} }));
  const membership = signal('free');
  const plans = { catalog: vi.fn(() => of(catalog())) };
  await TestBed.configureTestingModule({
    imports: [PremiumPageComponent],
    providers: [
      provideRouter([]),
      LearnerNavigation,
      {
        provide: PlanAccessStore,
        useValue: {
          ensure: vi.fn(),
          membership,
          isPremium: () => membership() === 'premium',
          loading: signal(false),
          error: signal(false),
          usage: signal(null),
        },
      },
      { provide: PlanUsageApi, useValue: plans },
      { provide: PremiumService, useValue: { register } },
      { provide: ToastService, useValue: { error: vi.fn() } },
      provideTransloco({
        config: { availableLangs: ['en'], defaultLang: 'en', prodMode: true },
        loader: Loader,
      }),
    ],
  }).compileComponents();
  const fixture = TestBed.createComponent(PremiumPageComponent);
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
  return { fixture, component: fixture.componentInstance, register, membership, plans };
}

describe('Premium package choice and checkout', () => {
  it('exposes native button semantics and selection without starting checkout', async () => {
    const { fixture, component, register } = await render();
    const choices = [
      ...fixture.nativeElement.querySelectorAll('button[aria-pressed]'),
    ] as HTMLButtonElement[];
    expect(choices).toHaveLength(3);
    expect(choices.map((button) => button.type)).toEqual(['button', 'button', 'button']);
    expect(choices.map((button) => button.getAttribute('aria-pressed'))).toEqual([
      'false',
      'true',
      'false',
    ]);
    choices[0].click();
    fixture.detectChanges();
    expect(component.selectedPackage()).toBe('ONE_MONTH');
    expect(register).not.toHaveBeenCalled();
  });
  it('prevents package changes and duplicate checkout while payment is pending', async () => {
    const { fixture, component, register } = await render();
    const pending = new Subject<{ data: {} }>();
    register.mockReturnValue(pending);
    component.checkout();
    component.checkout();
    component.selectPackage('ONE_YEAR');
    fixture.detectChanges();
    expect(register).toHaveBeenCalledTimes(1);
    expect(register).toHaveBeenCalledWith({
      packageType: 'THREE_MONTHS',
      catalogVersion: 'catalog-test',
    });
    expect(component.selectedPackage()).toBe('THREE_MONTHS');
    expect(
      [...fixture.nativeElement.querySelectorAll('button[aria-pressed]')].every(
        (button: any) => button.disabled,
      ),
    ).toBe(true);
  });
  it('does not checkout with unknown membership or missing catalog', async () => {
    const { component, register, membership } = await render();
    membership.set('unknown');
    component.checkout();
    expect(register).not.toHaveBeenCalled();
    membership.set('expired');
    component.catalog.set(null);
    component.checkout();
    expect(register).not.toHaveBeenCalled();
  });
  it('rejects unsafe redirects without leaving the page', async () => {
    const { component, register } = await render();
    for (const paymentUrl of [
      'https://pay.payos.vn.evil.example/pay',
      'http://pay.payos.vn/pay',
      'https://user:password@pay.payos.vn/pay',
      'https://pay.payos.vn:8443/pay',
      'javascript:alert(1)',
    ]) {
      register.mockReturnValue(of({ data: { paymentUrl } }));
      component.checkout();
      expect(component.errorMessageKey()).toBe('premium.errors.missingPaymentUrl');
      expect(component.submittingPackage()).toBeNull();
    }
  });
  it('requires review of changed catalog before a new checkout', async () => {
    const { component, register, plans } = await render();
    register.mockReturnValue(throwError(() => ({ status: 409 })));
    component.checkout();
    expect(component.errorMessageKey()).toBe('planUsage.catalogChanged');
    expect(plans.catalog).toHaveBeenCalledTimes(2);
    expect(register).toHaveBeenCalledTimes(1);
  });
  it('uses only validated catalog benefits including zero, not missing or unknown limits', async () => {
    const { component } = await render();
    expect(component.benefitLabel('missing', 'PREMIUM')).toBe('aiAllowance.unknown');
    const data = catalog();
    data.benefits[3].state = 'BASELINE_UNKNOWN';
    component.catalog.set(data);
    expect(component.benefitLabel('writing.grading', 'PREMIUM')).toBe('aiAllowance.unknown');
  });
  it('rejects ambiguous server offers and mismatched currency instead of substituting prices', async () => {
    const { component, plans, register } = await render();
    const duplicate = catalog();
    duplicate.offers.push(duplicate.offers[0]);
    plans.catalog.mockReturnValueOnce(of(duplicate));
    component.loadCatalog();
    component.checkout();
    expect(component.catalog()).toBeNull();
    expect(register).not.toHaveBeenCalled();
    plans.catalog.mockReturnValueOnce(of({ ...catalog(), currency: 'USD' }));
    component.loadCatalog();
    expect(component.catalogError()).toBe(true);
    expect(component.catalog()).toBeNull();
  });
  it('merges confirmed equal allowances instead of implying an AI upgrade benefit', async () => {
    const { component, fixture } = await render();
    const shared = catalog();
    shared.benefits.forEach((row) => (row.limit = row.feature === 'speaking.practice' ? 1800 : 5));
    component.catalog.set(shared);
    fixture.detectChanges();
    expect(component.allAllowancesShared()).toBe(true);
    expect(fixture.nativeElement.querySelectorAll('[data-shared-allowance="true"]')).toHaveLength(5);
    expect(fixture.nativeElement.textContent).toContain('planUsage.sharedAllowancesHint');
    const speaking = fixture.nativeElement.querySelector('[data-allowance-feature="speaking.practice"]');
    expect(speaking.textContent).toContain('planUsage.bothPlans');
    expect(speaking.textContent).not.toContain('premium.premiumMember');
    expect(speaking.textContent).not.toContain('premium.freeMember');
  });
  it('retains separate values for real differences and never merges unknown or mismatched periods', async () => {
    const { component, fixture } = await render();
    const mixed = catalog();
    mixed.benefits.forEach((row) => (row.limit = 5));
    mixed.benefits[3].limit = 20;
    mixed.benefits[5].state = 'BASELINE_UNKNOWN';
    mixed.benefits[7].timezone = 'Asia/Ho_Chi_Minh';
    component.catalog.set(mixed);
    fixture.detectChanges();
    expect(component.allAllowancesShared()).toBe(false);
    expect(component.sharedAllowance('speaking.practice')).toBe(true);
    expect(component.sharedAllowance('writing.grading')).toBe(false);
    expect(component.sharedAllowance('reading.explanation')).toBe(false);
    expect(component.sharedAllowance('vocabulary.context-reading')).toBe(false);
    const rows = fixture.nativeElement.querySelectorAll('[data-shared-allowance="false"]');
    expect(rows).toHaveLength(3);
    expect(fixture.nativeElement.textContent).not.toContain('planUsage.sharedAllowancesHint');
    for (const row of rows) {
      expect(row.textContent).toContain('premium.freeMember');
      expect(row.textContent).toContain('premium.premiumMember');
    }
    mixed.benefits[1].period = 'MONTH' as 'DAY';
    component.catalog.set({ ...mixed });
    expect(component.sharedAllowance('speaking.practice')).toBe(false);
  });
  it('renders all five approved Premium increases as separate server-provided benefits', async () => {
    const { component, fixture } = await render();
    const approved = catalog();
    const free = [1800, 5, 30, 5, 20];
    const premium = [3600, 15, 90, 15, 60];
    approved.benefits.forEach((row, index) => {
      row.limit = (row.plan === 'FREE' ? free : premium)[Math.floor(index / 2)];
    });
    component.catalog.set(approved);
    fixture.detectChanges();
    expect(component.allAllowancesShared()).toBe(false);
    expect(fixture.nativeElement.querySelectorAll('[data-shared-allowance="false"]')).toHaveLength(5);
    expect(fixture.nativeElement.textContent).not.toContain('planUsage.sharedAllowancesHint');
    for (const row of fixture.nativeElement.querySelectorAll('[data-allowance-feature]')) {
      expect(row.textContent).toContain('premium.freeMember');
      expect(row.textContent).toContain('premium.premiumMember');
    }
  });
  it('treats confirmed zero as a shared limit, not missing benefits', async () => {
    const { component } = await render();
    const zero = catalog();
    zero.benefits.forEach((row) => (row.limit = 0));
    component.catalog.set(zero);
    expect(component.allAllowancesShared()).toBe(true);
    component.catalog.set(null);
    expect(component.allAllowancesShared()).toBe(false);
  });
  it('disables checkout when server prices are unavailable', async () => {
    const { component, plans } = await render();
    plans.catalog.mockReturnValueOnce(throwError(() => new Error('offline')));
    component.loadCatalog();
    expect(component.catalogError()).toBe(true);
    expect(component.catalog()).toBeNull();
    expect(component.price('ONE_MONTH')).toBe('—');
  });
});
