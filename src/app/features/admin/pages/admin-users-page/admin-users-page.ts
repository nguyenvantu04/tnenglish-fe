import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  OnInit,
  signal,
} from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { finalize } from 'rxjs';
import { TranslocoDirective } from '@jsverse/transloco';

import { PageResponse } from '../../../../core/dto/page-response.dto';
import { ToastService } from '../../../../shared/services/toast.service';
import { NgSelectComponent } from '@ng-select/ng-select';
import { AdminConfirmDialogComponent } from '../../components/admin-confirm-dialog/admin-confirm-dialog';
import { AdminPaginationComponent } from '../../components/admin-pagination/admin-pagination';
import { AdminI18nService } from '../../services/admin-i18n.service';
import { AdminUserService } from '../../services/admin-user.service';
import {
  AdminPlan,
  AdminPremiumPackage,
  AdminRole,
  AdminUserResponse,
  AdminUserStatus,
} from '../../dto/admin-user.dto';

@Component({
  selector: 'app-admin-users-page',
  standalone: true,
  imports: [
    TranslocoDirective,
    FormsModule,
    DatePipe,
    NgSelectComponent,
    AdminConfirmDialogComponent,
    AdminPaginationComponent,
  ],
  templateUrl: './admin-users-page.html',
  styleUrl: '../../styles/admin-shells.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AdminUsersPageComponent implements OnInit {
  private readonly userService = inject(AdminUserService);
  private readonly toast = inject(ToastService);
  private readonly i18n = inject(AdminI18nService);

  readonly keyword = signal('');
  readonly roleFilter = signal<AdminRole | ''>('');
  readonly planFilter = signal<AdminPlan | ''>('');
  readonly statusFilter = signal<AdminUserStatus | ''>('');
  readonly page = signal(0);
  readonly size = 20;
  readonly loading = signal(true);
  readonly actionBusy = signal(false);
  readonly pageData = signal<PageResponse<AdminUserResponse> | null>(null);

  readonly premiumUser = signal<AdminUserResponse | null>(null);
  readonly selectedPackage = signal<AdminPremiumPackage>('THREE_MONTHS');

  readonly users = computed(() => this.pageData()?.items ?? []);
  readonly totalPages = computed(() => this.pageData()?.totalPages ?? 0);
  readonly totalElements = computed(() => this.pageData()?.totalElements ?? 0);

  readonly confirmOpen = signal(false);
  readonly confirmTitle = signal('');
  readonly confirmMessage = signal('');
  readonly confirmDanger = signal(false);
  readonly confirmLabel = signal('');
  private confirmAction: (() => void) | null = null;

  readonly premiumPackages: readonly AdminPremiumPackage[] = [
    'ONE_MONTH',
    'THREE_MONTHS',
    'ONE_YEAR',
  ];

  readonly roleOptions = computed(() => [
    { value: '' as const, label: this.i18n.t('admin.users.filters.allRoles') },
    { value: 'USER' as const, label: this.roleLabel('USER') },
    { value: 'ADMIN' as const, label: this.roleLabel('ADMIN') },
  ]);

  readonly planOptions = computed(() => [
    { value: '' as const, label: this.i18n.t('admin.users.filters.allPlans') },
    { value: 'FREE' as const, label: this.planLabel('FREE') },
    { value: 'PREMIUM' as const, label: this.planLabel('PREMIUM') },
  ]);

  readonly statusOptions = computed(() => [
    { value: '' as const, label: this.i18n.t('admin.users.filters.allStatuses') },
    { value: 'active' as const, label: this.i18n.t('admin.common.active') },
    { value: 'inactive' as const, label: this.i18n.t('admin.common.deactivated') },
  ]);

  readonly packageOptions = computed(() =>
    this.premiumPackages.map((pkg) => ({
      value: pkg,
      label: this.premiumPackageLabel(pkg),
    })),
  );

  ngOnInit(): void {
    this.loadUsers();
  }

  search(): void {
    if (this.actionBusy()) return;

    this.page.set(0);
    this.loadUsers();
  }

  resetFilters(): void {
    if (this.actionBusy()) return;

    this.keyword.set('');
    this.roleFilter.set('');
    this.planFilter.set('');
    this.statusFilter.set('');
    this.search();
  }

  onPageChange(p: number): void {
    if (this.actionBusy()) return;

    this.page.set(p);
    this.loadUsers();
  }

  requestToggleRole(user: AdminUserResponse): void {
    if (this.actionBusy() || user.deactivatedAt) return;

    const newRole: AdminRole = user.role === 'ADMIN' ? 'USER' : 'ADMIN';
    this.openConfirm(
      this.i18n.t('admin.users.roleChangeTitle'),
      this.i18n.t('admin.users.roleChangeMessage', {
        email: user.email,
        role: this.roleLabel(newRole),
      }),
      false,
      this.i18n.t('admin.users.roleChangeConfirm'),
      () => {
        this.actionBusy.set(true);
        this.userService
          .updateRole(user.id, { role: newRole })
          .pipe(finalize(() => this.actionBusy.set(false)))
          .subscribe({
            next: () => {
              this.toast.success(this.i18n.t('admin.users.roleUpdated'));
              this.loadUsers();
            },
            error: (err) =>
              this.toast.error(err?.error?.message ?? this.i18n.t('admin.common.actionError')),
          });
      },
    );
  }

  requestDeactivate(user: AdminUserResponse): void {
    if (this.actionBusy() || user.deactivatedAt) return;

    this.openConfirm(
      this.i18n.t('admin.users.deactivateTitle'),
      this.i18n.t('admin.users.deactivateMessage', { email: user.email }),
      true,
      this.i18n.t('admin.common.deactivate'),
      () => {
        this.actionBusy.set(true);
        this.userService
          .deactivate(user.id)
          .pipe(finalize(() => this.actionBusy.set(false)))
          .subscribe({
            next: () => {
              this.toast.success(this.i18n.t('admin.users.deactivated'));
              this.loadUsers();
            },
            error: (err) =>
              this.toast.error(err?.error?.message ?? this.i18n.t('admin.common.actionError')),
          });
      },
    );
  }

  requestReactivate(user: AdminUserResponse): void {
    if (this.actionBusy() || !user.deactivatedAt) return;

    this.openConfirm(
      this.i18n.t('admin.users.reactivateTitle'),
      this.i18n.t('admin.users.reactivateMessage', { email: user.email }),
      false,
      this.i18n.t('admin.common.reactivate'),
      () => {
        this.actionBusy.set(true);
        this.userService
          .reactivate(user.id)
          .pipe(finalize(() => this.actionBusy.set(false)))
          .subscribe({
            next: () => {
              this.toast.success(this.i18n.t('admin.users.reactivated'));
              this.loadUsers();
            },
            error: (err) =>
              this.toast.error(err?.error?.message ?? this.i18n.t('admin.common.actionError')),
          });
      },
    );
  }

  openPremiumModal(user: AdminUserResponse): void {
    if (this.actionBusy() || user.deactivatedAt) return;

    this.selectedPackage.set('THREE_MONTHS');
    this.premiumUser.set(user);
  }

  closePremiumModal(): void {
    if (!this.actionBusy()) {
      this.premiumUser.set(null);
    }
  }

  confirmPremiumGrant(): void {
    const user = this.premiumUser();
    if (!user || this.actionBusy()) return;

    this.actionBusy.set(true);
    this.userService
      .updatePremium(user.id, { packageType: this.selectedPackage() })
      .pipe(finalize(() => this.actionBusy.set(false)))
      .subscribe({
        next: () => {
          this.toast.success(this.i18n.t('admin.users.premiumUpdated'));
          this.premiumUser.set(null);
          this.loadUsers();
        },
        error: (err) =>
          this.toast.error(err?.error?.message ?? this.i18n.t('admin.common.actionError')),
      });
  }

  onConfirmed(): void {
    if (this.actionBusy()) return;

    this.confirmAction?.();
    this.confirmOpen.set(false);
  }

  onCancelled(): void {
    if (!this.actionBusy()) {
      this.confirmOpen.set(false);
    }
  }

  getInitials(name: string): string {
    return (name || '?')
      .split(' ')
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0])
      .join('')
      .toUpperCase();
  }

  roleLabel(role: AdminRole): string {
    return this.i18n.formatRole(role);
  }

  planLabel(plan: AdminPlan): string {
    return this.i18n.formatPlan(plan);
  }

  userStatusLabel(user: AdminUserResponse): string {
    return this.i18n.t(user.deactivatedAt ? 'admin.common.deactivated' : 'admin.common.active');
  }

  premiumStateLabel(user: AdminUserResponse): string {
    if (user.premiumActive) return this.i18n.t('admin.users.premiumActive');
    if (user.plan === 'PREMIUM') return this.i18n.t('admin.users.premiumExpired');
    return this.i18n.t('admin.users.premiumNone');
  }

  premiumPackageLabel(packageType: AdminPremiumPackage): string {
    return this.i18n.formatPremiumPackage(packageType);
  }

  emailVerificationLabel(verified: boolean | null): string {
    return this.i18n.t(verified ? 'admin.users.emailVerified' : 'admin.users.emailUnverified');
  }

  private loadUsers(): void {
    this.loading.set(true);
    this.userService
      .getAll({
        keyword: this.keyword().trim() || undefined,
        role: this.roleFilter(),
        plan: this.planFilter(),
        status: this.statusFilter(),
        page: this.page(),
        size: this.size,
      })
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: (res) => {
          this.pageData.set(res.data ?? null);
        },
        error: (err) =>
          this.toast.error(err?.error?.message ?? this.i18n.t('admin.users.loadError')),
      });
  }

  private openConfirm(
    title: string,
    message: string,
    danger: boolean,
    confirmLabel: string,
    action: () => void,
  ): void {
    if (this.actionBusy()) return;

    this.confirmTitle.set(title);
    this.confirmMessage.set(message);
    this.confirmDanger.set(danger);
    this.confirmLabel.set(confirmLabel);
    this.confirmAction = action;
    this.confirmOpen.set(true);
  }
}
