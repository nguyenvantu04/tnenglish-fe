import { Injectable, inject } from '@angular/core';
import { Router } from '@angular/router';
import { TranslocoService } from '@jsverse/transloco';

import { AuthNavigationService } from '../../../core/services/auth-navigation.service';
import { ToastService } from '../../../shared/services/toast.service';

@Injectable({ providedIn: 'root' })
export class VocabAccessUiService {
  private readonly router = inject(Router);
  private readonly authNavigation = inject(AuthNavigationService);
  private readonly toast = inject(ToastService);
  private readonly transloco = inject(TranslocoService);

  redirectToLogin(returnUrl: string): void {
    this.toast.info(
      this.transloco.translate('access.loginRequiredMessage'),
      this.transloco.translate('access.loginRequiredTitle'),
    );
    void this.authNavigation.redirectToLogin(returnUrl, '/vocab');
  }

  showPremiumRequiredToast(): void {
    this.toast.warning(
      this.transloco.translate('access.premiumRequiredMessage'),
      this.transloco.translate('access.premiumRequiredTitle'),
    );
  }

  goToUpgrade(): void {
    this.showPremiumRequiredToast();
    void this.router.navigate(['/home/premium']);
  }
}
