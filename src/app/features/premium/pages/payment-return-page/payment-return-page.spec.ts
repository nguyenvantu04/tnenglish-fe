import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { provideTransloco, TranslocoLoader } from '@jsverse/transloco';
import { Subject, of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { PlanAccessStore } from '../../services/plan-access.store';
import { PremiumService } from '../../services/premium.service';
import { PremiumPaymentReturnResponse } from '../../dto/premium.dto';
import { UserService } from '../../../user/services/user-service';
import { ToastService } from '../../../../shared/services/toast.service';
import { PaymentReturnPageComponent } from './payment-return-page';

class Loader implements TranslocoLoader {
  getTranslation() {
    return of({});
  }
}
async function setup(query = { orderCode: 'mock-order' } as Record<string, string>) {
  const response = new Subject<{ data: PremiumPaymentReturnResponse }>();
  const handlePaymentReturn = vi.fn(() => response);
  const refresh = vi.fn();
  const getMe = vi.fn(() => of({ data: {} }));
  await TestBed.configureTestingModule({
    imports: [PaymentReturnPageComponent],
    providers: [
      provideRouter([]),
      {
        provide: ActivatedRoute,
        useValue: { snapshot: { queryParamMap: convertToParamMap(query) } },
      },
      { provide: PremiumService, useValue: { handlePaymentReturn } },
      { provide: PlanAccessStore, useValue: { refresh } },
      { provide: UserService, useValue: { getMe, clearMeCache: vi.fn() } },
      { provide: ToastService, useValue: { success: vi.fn(), error: vi.fn() } },
      provideTransloco({
        config: { availableLangs: ['en'], defaultLang: 'en', prodMode: true },
        loader: Loader,
      }),
    ],
  }).compileComponents();
  const fixture = TestBed.createComponent(PaymentReturnPageComponent);
  fixture.detectChanges();
  await fixture.whenStable();
  const reply = (partial: Partial<PremiumPaymentReturnResponse>) => {
    response.next({
      data: {
        txnRef: 'mock-txn',
        orderCode: null,
        verified: true,
        paymentSuccess: false,
        providerCode: null,
        providerStatus: null,
        paymentStatus: 'PENDING',
        message: 'Internal message is not UI copy',
        ...partial,
      },
    });
    fixture.detectChanges();
  };
  return {
    fixture,
    component: fixture.componentInstance,
    response,
    reply,
    refresh,
    getMe,
    handlePaymentReturn,
  };
}
describe('Payment return to learning', () => {
  it('refreshes effective entitlements only after verified success and links to actual usage', async () => {
    const { fixture, reply, refresh, getMe } = await setup();
    reply({ paymentSuccess: true });
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(getMe).toHaveBeenCalledWith(true);
    expect(fixture.nativeElement.querySelector('a[href="/home/plan-usage"]')).not.toBeNull();
    expect(fixture.nativeElement.textContent).not.toContain('Internal message');
  });
  it('does not grant Premium from an unverified success flag', async () => {
    const { component, reply, refresh } = await setup();
    reply({ verified: false, paymentSuccess: true });
    expect(component.state()).toBe('invalid');
    expect(refresh).not.toHaveBeenCalled();
  });
  it('keeps pending distinct from failure and prevents duplicate verification', async () => {
    const { component, reply, handlePaymentReturn, refresh } = await setup();
    component.checkAgain();
    expect(handlePaymentReturn).toHaveBeenCalledTimes(1);
    reply({ paymentStatus: 'PENDING' });
    expect(component.state()).toBe('pending');
    expect(refresh).not.toHaveBeenCalled();
    component.checkAgain();
    component.checkAgain();
    expect(handlePaymentReturn).toHaveBeenCalledTimes(2);
  });
  it('does not treat cancellation as pending or refresh entitlements', async () => {
    const { component, reply, refresh } = await setup();
    reply({ providerStatus: 'CANCELLED' });
    expect(component.state()).toBe('failed');
    expect(refresh).not.toHaveBeenCalled();
  });
  it('keeps a network failure unconfirmed and offers verification again instead of another purchase', async () => {
    const { component, response, fixture, handlePaymentReturn, refresh } = await setup();
    response.error(new Error('offline'));
    fixture.detectChanges();
    expect(component.state()).toBe('unconfirmed');
    expect(fixture.nativeElement.querySelector('button')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('a[href="/home/premium"]')).toBeNull();
    component.checkAgain();
    expect(handlePaymentReturn).toHaveBeenCalledTimes(2);
    expect(refresh).not.toHaveBeenCalled();
  });
  it('does not verify a missing return query', async () => {
    const { component, handlePaymentReturn } = await setup({});
    expect(component.state()).toBe('invalid');
    expect(handlePaymentReturn).not.toHaveBeenCalled();
  });
});
