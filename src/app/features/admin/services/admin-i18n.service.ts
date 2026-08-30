import { inject, Injectable } from '@angular/core';
import { TranslocoService } from '@jsverse/transloco';

import { AdminPlan, AdminPremiumPackage, AdminRole } from '../dto/admin-common.dto';
import { AdminUserStatusFilter } from '../utils/admin-label.util';

@Injectable({ providedIn: 'root' })
export class AdminI18nService {
  private readonly transloco = inject(TranslocoService);

  t(key: string, params?: Record<string, unknown>): string {
    return this.transloco.translate(key, params);
  }

  actionError(): string {
    return this.t('admin.common.actionError');
  }

  formatRole(role?: AdminRole | null): string {
    return role === 'ADMIN' ? this.t('admin.roles.admin') : this.t('admin.roles.user');
  }

  formatPlan(plan?: AdminPlan | null): string {
    return plan === 'PREMIUM' ? this.t('admin.plans.premium') : this.t('admin.plans.free');
  }

  formatStatus(value?: string | null): string {
    if (!value) return this.t('admin.statuses.unknown');

    const keyMap: Record<string, string> = {
      ACTIVE: 'admin.statuses.active',
      INACTIVE: 'admin.statuses.inactive',
      active: 'admin.statuses.active',
      inactive: 'admin.statuses.inactive',
      DRAFT: 'admin.statuses.draft',
      PUBLISHED: 'admin.statuses.published',
      REVOKED: 'admin.statuses.revoked',
      PROCESSING: 'admin.statuses.processing',
      FAILED: 'admin.statuses.failed',
    };

    const key = keyMap[value];
    return key ? this.t(key) : value;
  }

  formatUserStatusFilter(status: AdminUserStatusFilter | ''): string {
    if (!status) return this.t('admin.users.filters.allStatuses');
    return this.formatStatus(status);
  }

  formatPremiumPackage(packageType: AdminPremiumPackage): string {
    const keyMap: Record<AdminPremiumPackage, string> = {
      ONE_MONTH: 'admin.users.premiumPackages.oneMonth',
      THREE_MONTHS: 'admin.users.premiumPackages.threeMonths',
      ONE_YEAR: 'admin.users.premiumPackages.oneYear',
    };

    return this.t(keyMap[packageType]);
  }
}