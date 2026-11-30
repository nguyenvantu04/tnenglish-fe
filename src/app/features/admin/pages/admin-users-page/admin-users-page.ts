import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  OnInit,
  signal,
  ViewChild,
} from '@angular/core';
import { DatePipe } from '@angular/common';
import { DropdownDefaultsDirective } from '../../../../shared/directives/dropdown-defaults';
import { FormsModule } from '@angular/forms';
import { finalize, Subscription } from 'rxjs';
import { DestroyRef } from '@angular/core';
import { PageNavigation, pageIndex, pageSize } from '../../../../shared/navigation/page-navigation';
import { TranslocoDirective } from '@jsverse/transloco';

import { PageResponse } from '../../../../core/dto/page-response.dto';
import { ToastService } from '../../../../shared/services/toast.service';
import { NgSelectComponent } from '@ng-select/ng-select';
import { StrokeIcon } from '../../../../shared/components/stroke-icon/stroke-icon';
import { AdminConfirmDialogComponent } from '../../components/admin-confirm-dialog/admin-confirm-dialog';
import { AdminPaginationComponent } from '../../components/admin-pagination/admin-pagination';
import {
  AdminActiveFilterChip,
  AdminSearchFiltersComponent,
} from '../../components/admin-search-filters/admin-search-filters';
import { AdminI18nService } from '../../services/admin-i18n.service';
import { AdminUserService } from '../../services/admin-user.service';
import { AdminAiAllowances } from '../../components/admin-ai-allowances/admin-ai-allowances';
import { DialogModule } from 'primeng/dialog';
import {
  AdminPlan,
  AdminPremiumPackage,
  AdminRole,
  AdminUserResponse,
  AdminUserStatus,
} from '../../dto/admin-user.dto';

@Component({
  selector: 'app-admin-users-page',
  providers: [PageNavigation],
  standalone: true,
  imports: [
    DropdownDefaultsDirective,
    TranslocoDirective,
    FormsModule,
    DatePipe,
    NgSelectComponent,
    StrokeIcon,
    AdminConfirmDialogComponent,
    AdminPaginationComponent,
    AdminSearchFiltersComponent,
    AdminAiAllowances,
    DialogModule,
  ],
  templateUrl: './admin-users-page.html',
  styleUrl: '../../styles/admin-shells.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AdminUsersPageComponent implements OnInit {
  private readonly userService = inject(AdminUserService);
  private readonly navigation = inject(PageNavigation);
  private readonly destroy = inject(DestroyRef);
  private read?: Subscription;
  private readonly toast = inject(ToastService);
  private readonly i18n = inject(AdminI18nService);

  readonly keyword = signal('');
  readonly roleFilter = signal<AdminRole | ''>('');
  readonly planFilter = signal<AdminPlan | ''>('');
  readonly statusFilter = signal<AdminUserStatus | ''>('');
  readonly page = signal(0);
  readonly size = signal(20);
  readonly loading = signal(true);
  readonly actionBusy = signal(false);
  readonly pageData = signal<PageResponse<AdminUserResponse> | null>(null);

  @ViewChild(AdminAiAllowances) private allowancePanel?: AdminAiAllowances;
  canLeave(): boolean {
    return !this.allowancePanel || this.allowancePanel.canLeave();
  }
  readonly aiUser = signal<AdminUserResponse | null>(null);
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

  readonly activeFilterChips = computed<AdminActiveFilterChip[]>(() => {
    const chips: AdminActiveFilterChip[] = [];
    const kw = this.keyword().trim();
    if (kw) {
      chips.push({
        id: 'keyword',
        label: this.i18n.t('admin.common.search'),
        valueLabel: `"${kw}"`,
      });
    }
    const role = this.roleFilter();
    if (role) {
      chips.push({
        id: 'role',
        label: this.i18n.t('admin.users.filters.role'),
        valueLabel: this.roleLabel(role),
      });
    }
    const plan = this.planFilter();
    if (plan) {
      chips.push({
        id: 'plan',
        label: this.i18n.t('admin.users.filters.plan'),
        valueLabel: this.planLabel(plan),
      });
    }
    const status = this.statusFilter();
    if (status) {
      chips.push({
        id: 'status',
        label: this.i18n.t('admin.users.filters.status'),
        valueLabel:
          status === 'active'
            ? this.i18n.t('admin.common.active')
            : this.i18n.t('admin.common.deactivated'),
      });
    }
    return chips;
  });

  removeFilter(id: string): void {
    if (this.actionBusy()) return;
    if (id === 'keyword') this.keyword.set('');
    else if (id === 'role') this.roleFilter.set('');
    else if (id === 'plan') this.planFilter.set('');
    else if (id === 'status') this.statusFilter.set('');
    this.search();
  }

  constructor() {
    this.navigation.panel('premium', this.premiumUser, null);
    this.navigation.panel('confirmation', this.confirmOpen, false);
  }

  ngOnInit(): void {
    this.navigation.watch((params) => {
      this.keyword.set(params['keyword'] ?? '');
      this.roleFilter.set(
        params['role'] === 'ADMIN' || params['role'] === 'USER' ? params['role'] : '',
      );
      this.planFilter.set(
        params['plan'] === 'FREE' || params['plan'] === 'PREMIUM' ? params['plan'] : '',
      );
      this.statusFilter.set(
        params['status'] === 'active' || params['status'] === 'inactive' ? params['status'] : '',
      );
      this.page.set(pageIndex(params['page']));
      this.size.set(pageSize(params['size']));
      this.loadUsers();
    });
    this.destroy.onDestroy(() => this.read?.unsubscribe());
  }

  private navigateList(): void {
    if (
      !this.navigation.update({
        keyword: this.keyword().trim() || null,
        role: this.roleFilter() || null,
        plan: this.planFilter() || null,
        status: this.statusFilter() || null,
        page: this.page() || null,
        size: this.size() === 20 ? null : this.size(),
      })
    )
      this.loadUsers();
  }

  search(): void {
    if (this.actionBusy()) return;

    this.page.set(0);
    this.navigateList();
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
    this.navigateList();
  }

  onPageSizeChange(size: number): void {
    if (this.loading() || this.actionBusy()) return;
    this.size.set(size);
    this.page.set(0);
    this.navigateList();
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
    this.read?.unsubscribe();
    this.loading.set(true);
    this.read = this.userService
      .getAll({
        keyword: this.keyword().trim() || undefined,
        role: this.roleFilter(),
        plan: this.planFilter(),
        status: this.statusFilter(),
        page: this.page(),
        size: this.size(),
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
