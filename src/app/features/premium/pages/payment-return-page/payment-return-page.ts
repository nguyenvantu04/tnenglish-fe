import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  OnInit,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NgClass } from '@angular/common';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';

import { SpinnerComponent } from '../../../../shared/components/spinner/spinner.component';
import { ToastService } from '../../../../shared/services/toast.service';
import { UserService } from '../../../user/services/user-service';
import { PremiumService } from '../../services/premium.service';
import { PremiumPaymentReturnResponse } from '../../dto/premium.dto';
import { PlanAccessStore } from '../../services/plan-access.store';
import { StrokeIcon, StrokeIconName } from '../../../../shared/components/stroke-icon/stroke-icon';

type ReturnState = 'loading' | 'success' | 'pending' | 'unconfirmed' | 'failed' | 'invalid';

@Component({
  selector: 'app-payment-return-page',
  standalone: true,
  imports: [TranslocoDirective, NgClass, RouterLink, SpinnerComponent, StrokeIcon],
  templateUrl: './payment-return-page.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PaymentReturnPageComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly access = inject(PlanAccessStore);
  private readonly destroy = inject(DestroyRef);
  private readonly premiumService = inject(PremiumService);
  private readonly userService = inject(UserService);
  private readonly toast = inject(ToastService);
  private readonly transloco = inject(TranslocoService);

  readonly state = signal<ReturnState>('loading');
  readonly backendMessage = signal<string | undefined>(undefined);
  readonly txnRef = signal<string | undefined>(undefined);
  readonly queryParams = signal<Record<string, string>>({});

  ngOnInit(): void {
    const params = this.readQueryParams();
    this.queryParams.set(params);

    if (Object.keys(params).length === 0) {
      this.state.set('invalid');
      return;
    }

    this.verifyReturn(params);
  }

  checkAgain(): void {
    if (this.state() === 'loading') {
      return;
    }

    const params = this.queryParams();
    if (Object.keys(params).length === 0) {
      this.state.set('invalid');
      return;
    }

    this.verifyReturn(params);
  }

  statusTitleKey(): string {
    switch (this.state()) {
      case 'success':
        return 'premium.return.successTitle';
      case 'pending':
        return 'premium.return.pendingTitle';
      case 'unconfirmed':
        return 'learnerUsage.paymentUnconfirmed';
      case 'failed':
        return 'premium.return.failedTitle';
      case 'invalid':
        return 'premium.return.invalidTitle';
      default:
        return 'premium.return.checkingTitle';
    }
  }

  statusDescriptionKey(): string {
    switch (this.state()) {
      case 'success':
        return 'premium.return.successMessage';
      case 'pending':
        return 'premium.return.pendingMessage';
      case 'unconfirmed':
        return 'learnerUsage.paymentRetryHint';
      case 'failed':
        return 'premium.return.failedMessage';
      case 'invalid':
        return 'premium.return.invalidMessage';
      default:
        return 'premium.return.checkingMessage';
    }
  }

  statusIcon(): StrokeIconName {
    switch (this.state()) {
      case 'success':
        return 'check';
      case 'pending':
        return 'clock';
      case 'failed':
      case 'invalid':
        return 'alert-circle';
      default:
        return 'clock';
    }
  }

  statusToneClass(): string {
    switch (this.state()) {
      case 'success':
        return 'bg-[var(--color-success-50)] text-[var(--color-success-700)] border-[var(--color-success-200)]';
      case 'pending':
      case 'unconfirmed':
        return 'bg-[var(--color-warning-50)] text-[var(--color-warning-700)] border-[var(--color-warning-200)]';
      case 'failed':
      case 'invalid':
        return 'bg-[var(--color-danger-50)] text-[var(--color-danger-600)] border-[var(--color-danger-200)]';
      default:
        return 'bg-[var(--color-brand-50)] text-[var(--color-brand-600)] border-[var(--color-brand-200)]';
    }
  }

  private verifyReturn(params: Record<string, string>): void {
    this.state.set('loading');
    this.backendMessage.set(undefined);

    this.premiumService
      .handlePaymentReturn(params)
      .pipe(takeUntilDestroyed(this.destroy))
      .subscribe({
        next: (response) => this.applyReturnResult(response.data),
        error: () => {
          this.state.set('unconfirmed');
          this.toast.error(this.transloco.translate('premium.errors.returnFailed'));
        },
      });
  }

  private applyReturnResult(data: PremiumPaymentReturnResponse | undefined): void {
    if (!data) {
      this.state.set('failed');
      return;
    }

    this.txnRef.set(data.txnRef ?? undefined);
    this.backendMessage.set(data.message);

    if (!data.verified) {
      this.state.set('invalid');
      return;
    }

    if (data.paymentSuccess) {
      this.state.set('success');
      this.toast.success(this.transloco.translate('premium.return.successTitle'));
      this.access.refresh();
      this.userService
        .getMe(true)
        .pipe(takeUntilDestroyed(this.destroy))
        .subscribe({ error: () => this.userService.clearMeCache() });
      return;
    }

    if (this.isPending(data)) {
      this.state.set('pending');
      return;
    }

    this.state.set('failed');
  }

  private isPending(data: PremiumPaymentReturnResponse): boolean {
    if (this.isCancelled(data)) {
      return false;
    }

    const paymentStatus = data.paymentStatus?.toUpperCase();
    const providerCode = data.providerCode?.toUpperCase();
    const providerStatus = data.providerStatus?.toUpperCase();

    if (paymentStatus && paymentStatus !== 'PENDING') {
      return false;
    }

    return (
      paymentStatus === 'PENDING' ||
      providerCode === '00' ||
      providerStatus === 'PAID' ||
      providerStatus === 'SUCCESS'
    );
  }

  private isCancelled(data: PremiumPaymentReturnResponse): boolean {
    const providerStatus = data.providerStatus?.toUpperCase();
    return providerStatus === 'CANCELLED' || providerStatus === 'CANCELED';
  }

  private readQueryParams(): Record<string, string> {
    const params: Record<string, string> = {};
    const queryParamMap = this.route.snapshot.queryParamMap;

    for (const key of queryParamMap.keys) {
      const value = queryParamMap.get(key);
      if (value !== null) {
        params[key] = value;
      }
    }

    return params;
  }
}
