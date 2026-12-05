import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  DestroyRef,
  OnInit,
  signal,
} from '@angular/core';
import { NgClass } from '@angular/common';
import { RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { PlanCatalog, PlanUsageApi } from '../../services/plan-usage.api';
import { PlanMembership } from '../../components/plan-membership';
import { PlanAccessStore, USAGE_FEATURES, benefit } from '../../services/plan-access.store';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';

import { LearnerNavigation } from '../../../../shared/components/learner-header/learner-header';
import { SpinnerComponent } from '../../../../shared/components/spinner/spinner.component';
import { ToastService } from '../../../../shared/services/toast.service';
import { PremiumService } from '../../services/premium.service';
import { PremiumPackageType } from '../../dto/premium.dto';
import { StrokeIcon } from '../../../../shared/components/stroke-icon/stroke-icon';

interface PremiumPackageOption {
  readonly type: PremiumPackageType;
  readonly titleKey: string;
  readonly durationKey: string;
  readonly descriptionKey: string;
  readonly badgeKey?: string;
  readonly highlighted?: boolean;
  readonly features?: readonly string[];
}

const ALLOWED_PAYMENT_HOSTS = new Set(['pay.payos.vn']);

@Component({
  selector: 'app-premium-page',
  standalone: true,
  imports: [StrokeIcon, TranslocoDirective, NgClass, SpinnerComponent, RouterLink, PlanMembership],
  templateUrl: './premium-page.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PremiumPageComponent implements OnInit {
  private readonly premiumService = inject(PremiumService);
  private readonly toast = inject(ToastService);
  private readonly transloco = inject(TranslocoService);
  readonly access = inject(PlanAccessStore);
  readonly features = USAGE_FEATURES;
  private readonly plans = inject(PlanUsageApi);
  private readonly destroy = inject(DestroyRef);
  readonly catalog = signal<PlanCatalog | null>(null);
  readonly loadingCatalog = signal(false);
  readonly catalogError = signal(false);
  readonly allAllowancesShared = computed(() =>
    this.features.every((feature) => this.sharedAllowance(feature)),
  );

  readonly drawerOpen = inject(LearnerNavigation).drawerOpen;

  readonly selectedPackage = signal<PremiumPackageType>('THREE_MONTHS');
  readonly submittingPackage = signal<PremiumPackageType | null>(null);
  readonly errorMessageKey = signal<string | undefined>(undefined);

  readonly isPremium = this.access.isPremium;

  readonly selectedOption = computed(
    () => this.packages.find((p) => p.type === this.selectedPackage()) ?? this.packages[1],
  );

  ngOnInit(): void {
    this.access.ensure();
    this.loadCatalog();
  }

  loadCatalog(): void {
    if (this.loadingCatalog()) return;
    this.loadingCatalog.set(true);
    this.catalogError.set(false);
    this.catalog.set(null);
    this.plans
      .catalog()
      .pipe(takeUntilDestroyed(this.destroy))
      .subscribe({
        next: (data) => {
          if (
            !data?.version ||
            data.currency !== 'VND' ||
            data.durationUnit !== 'CALENDAR_MONTH' ||
            !Array.isArray(data.offers) ||
            !Array.isArray(data.benefits) ||
            !this.packages.every(
              (option) =>
                data.offers.filter((offer) => offer?.packageType === option.type).length === 1 &&
                data.offers.some(
                  (offer) =>
                    offer?.packageType === option.type &&
                    Number.isSafeInteger(offer.amountVnd) &&
                    offer.amountVnd > 0,
                ),
            )
          ) {
            this.catalogError.set(true);
          } else this.catalog.set(data);
          this.loadingCatalog.set(false);
        },
        error: () => {
          this.catalogError.set(true);
          this.loadingCatalog.set(false);
        },
      });
  }

  price(type: PremiumPackageType): string {
    const offer = this.catalog()?.offers.find((row) => row.packageType === type);
    if (!offer) return '—';
    return new Intl.NumberFormat(this.transloco.getActiveLang() === 'en' ? 'en-US' : 'vi-VN', {
      style: 'currency',
      currency: 'VND',
      maximumFractionDigits: 0,
    }).format(offer.amountVnd);
  }

  sharedAllowance(feature: string): boolean {
    const free = benefit(this.catalog(), feature, 'FREE');
    const premium = benefit(this.catalog(), feature, 'PREMIUM');
    return !!(
      free &&
      premium &&
      free.limit === premium.limit &&
      free.unit === premium.unit &&
      free.period === premium.period &&
      typeof free.timezone === 'string' &&
      free.timezone.length > 0 &&
      free.timezone === premium.timezone
    );
  }

  benefitLabel(feature: string, plan: 'FREE' | 'PREMIUM'): string {
    const row = benefit(this.catalog(), feature, plan);
    if (!row) return this.transloco.translate('aiAllowance.unknown');
    if (row.unit === 'SECONDS')
      return (
        this.transloco.translate('planUsage.minutesSeconds', {
          minutes: Math.floor(row.limit! / 60),
          seconds: row.limit! % 60,
        }) +
        ' · ' +
        this.transloco.translate('learnerUsage.daily')
      );
    return this.transloco.translate('planUsage.countPerDay', { count: row.limit });
  }

  openDrawer(): void {
    this.drawerOpen.set(true);
  }

  closeDrawer(): void {
    this.drawerOpen.set(false);
  }

  readonly packages: ReadonlyArray<PremiumPackageOption> = [
    {
      type: 'ONE_MONTH',
      titleKey: 'premium.packages.oneMonth.title',
      durationKey: 'premium.packages.oneMonth.duration',
      descriptionKey: 'premium.packages.oneMonth.description',
    },
    {
      type: 'THREE_MONTHS',
      titleKey: 'premium.packages.threeMonths.title',
      durationKey: 'premium.packages.threeMonths.duration',
      descriptionKey: 'premium.packages.threeMonths.description',
      badgeKey: 'premium.recommended',
      highlighted: true,
    },
    {
      type: 'ONE_YEAR',
      titleKey: 'premium.packages.oneYear.title',
      durationKey: 'premium.packages.oneYear.duration',
      descriptionKey: 'premium.packages.oneYear.description',
      badgeKey: 'premium.bestValue',
    },
  ];

  selectPackage(packageType: PremiumPackageType): void {
    if (this.submittingPackage()) {
      return;
    }

    this.selectedPackage.set(packageType);
    this.errorMessageKey.set(undefined);
  }

  checkout(packageType = this.selectedPackage()): void {
    const catalog = this.catalog();
    if (
      this.submittingPackage() ||
      !catalog ||
      this.access.loading() ||
      this.access.membership() === 'unknown'
    ) {
      return;
    }

    this.selectedPackage.set(packageType);
    this.submittingPackage.set(packageType);
    this.errorMessageKey.set(undefined);

    this.premiumService
      .register({ packageType, catalogVersion: catalog.version })
      .pipe(takeUntilDestroyed(this.destroy))
      .subscribe({
        next: (response) => {
          const paymentUrl = response.data?.paymentUrl;

          if (!paymentUrl) {
            this.handleCheckoutError('premium.errors.missingPaymentUrl');
            return;
          }

          const safePaymentUrl = this.toSafePaymentUrl(paymentUrl);
          if (!safePaymentUrl) {
            this.handleCheckoutError('premium.errors.missingPaymentUrl');
            return;
          }

          window.location.href = safePaymentUrl;
        },
        error: (error: { status?: number }) => {
          this.handleCheckoutError(
            error.status === 409 ? 'planUsage.catalogChanged' : 'premium.errors.registerFailed',
          );
          if (error.status === 409) this.loadCatalog();
        },
      });
  }

  private handleCheckoutError(messageKey: string): void {
    this.submittingPackage.set(null);
    this.errorMessageKey.set(messageKey);
    this.toast.error(this.transloco.translate(messageKey));
  }

  private toSafePaymentUrl(paymentUrl: string): string | null {
    try {
      const url = new URL(paymentUrl);
      if (
        url.protocol !== 'https:' ||
        url.username ||
        url.password ||
        url.port ||
        !ALLOWED_PAYMENT_HOSTS.has(url.hostname.toLowerCase())
      ) {
        return null;
      }
      return url.toString();
    } catch {
      return null;
    }
  }
}
