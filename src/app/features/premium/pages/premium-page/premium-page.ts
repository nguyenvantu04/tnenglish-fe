import { ChangeDetectionStrategy, Component, computed, inject, OnInit, signal } from '@angular/core';
import { NgClass } from '@angular/common';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';

import { HomeSidebarComponent } from '../../../home/components/home-sidebar/home-sidebar';
import { SpinnerComponent } from '../../../../shared/components/spinner/spinner.component';
import { ToastService } from '../../../../shared/services/toast.service';
import { UserService } from '../../../user/services/user-service';
import { UserResponse } from '../../../user/dto/user.dto';
import { PremiumService } from '../../services/premium.service';
import { PremiumPackageType } from '../../dto/premium.dto';
import { StrokeIcon } from '../../../../shared/components/stroke-icon/stroke-icon';

interface PremiumPackageOption {
  readonly type: PremiumPackageType;
  readonly titleKey: string;
  readonly priceKey: string;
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
  imports: [StrokeIcon, TranslocoDirective, NgClass, HomeSidebarComponent, SpinnerComponent],
  templateUrl: './premium-page.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PremiumPageComponent implements OnInit {
  private readonly premiumService = inject(PremiumService);
  private readonly toast = inject(ToastService);
  private readonly transloco = inject(TranslocoService);
  private readonly userService = inject(UserService);

  readonly drawerOpen = signal(false);
  readonly user = signal<UserResponse | undefined>(undefined);
  readonly loadingUser = signal(true);

  readonly selectedPackage = signal<PremiumPackageType>('THREE_MONTHS');
  readonly submittingPackage = signal<PremiumPackageType | null>(null);
  readonly errorMessageKey = signal<string | undefined>(undefined);

  readonly isPremium = computed(() => this.user()?.premiumActive === true);

  readonly selectedOption = computed(() =>
    this.packages.find((p) => p.type === this.selectedPackage()) ?? this.packages[1]
  );

  readonly premiumExpiryLabel = computed(() => {
    const exp = this.user()?.premiumExpiresAt;
    if (!exp) return null;
    try {
      const d = new Date(exp);
      return d.toLocaleDateString('vi-VN');
    } catch {
      return exp.substring(0, 10);
    }
  });

  ngOnInit(): void {
    this.userService.getMe().subscribe({
      next: (res) => {
        this.user.set(res.data);
        this.loadingUser.set(false);
      },
      error: () => this.loadingUser.set(false),
    });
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
      priceKey: 'premium.packages.oneMonth.price',
      durationKey: 'premium.packages.oneMonth.duration',
      descriptionKey: 'premium.packages.oneMonth.description',
    },
    {
      type: 'THREE_MONTHS',
      titleKey: 'premium.packages.threeMonths.title',
      priceKey: 'premium.packages.threeMonths.price',
      durationKey: 'premium.packages.threeMonths.duration',
      descriptionKey: 'premium.packages.threeMonths.description',
      badgeKey: 'premium.recommended',
      highlighted: true,
    },
    {
      type: 'ONE_YEAR',
      titleKey: 'premium.packages.oneYear.title',
      priceKey: 'premium.packages.oneYear.price',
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
    if (this.submittingPackage()) {
      return;
    }

    this.selectedPackage.set(packageType);
    this.submittingPackage.set(packageType);
    this.errorMessageKey.set(undefined);

    this.premiumService.register({ packageType }).subscribe({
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
      error: () => this.handleCheckoutError('premium.errors.registerFailed'),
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
      if (url.protocol !== 'https:' || !ALLOWED_PAYMENT_HOSTS.has(url.hostname.toLowerCase())) {
        return null;
      }
      return url.toString();
    } catch {
      return null;
    }
  }
}
