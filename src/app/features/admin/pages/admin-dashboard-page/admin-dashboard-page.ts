import { DatePipe, NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslocoDirective } from '@jsverse/transloco';
import { AdminDashboardService } from '../../services/admin-dashboard.service';
import { AdminReportService, ReportFormat } from '../../services/admin-report.service';
import { DashboardStatsResponse } from '../../dto/admin-dashboard.dto';
import { AdminStatCardComponent } from '../../components/admin-stat-card/admin-stat-card';

interface ContentColumnStack {
  readonly primary: number;
  readonly secondary: number;
  readonly primaryPct: number;
  readonly secondaryPct: number;
}

interface ContentColumn {
  readonly key: string;
  readonly value: number;
  readonly pct: number;
  readonly tone: 'brand' | 'slate' | 'emerald';
  readonly stack?: ContentColumnStack;
}

interface QuickAction {
  readonly labelKey: string;
  readonly descKey: string;
  readonly route: string;
  readonly icon: string;
}

interface KpiCard {
  readonly labelKey: string;
  readonly metaKey: string;
  readonly value: (s: DashboardStatsResponse) => string;
  readonly ratio: (s: DashboardStatsResponse) => number;
  readonly icon: string;
  readonly tone: 'brand' | 'slate' | 'emerald' | 'amber';
  readonly route?: string;
}

@Component({
  selector: 'app-admin-dashboard-page',
  standalone: true,
  imports: [TranslocoDirective, AdminStatCardComponent, RouterLink, NgTemplateOutlet, DatePipe],
  templateUrl: './admin-dashboard-page.html',
  styleUrl: './admin-dashboard-page.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AdminDashboardPageComponent {
  private readonly dashboardService = inject(AdminDashboardService);
  private readonly reportService = inject(AdminReportService);
  private readonly destroyRef = inject(DestroyRef);

  readonly stats = signal<DashboardStatsResponse | undefined>(undefined);
  readonly loading = signal(true);
  readonly error = signal(false);
  readonly exporting = signal(false);
  readonly lastRefreshedAt = signal<Date | null>(null);

  readonly kpiCards: readonly KpiCard[] = [
    {
      labelKey: 'admin.dashboard.kpi.totalUsers',
      metaKey: 'admin.dashboard.stats.usersActive',
      value: (s) => s.totalUsers.toLocaleString(),
      ratio: (s) => this.activeUserRatio(s),
      icon: 'users',
      tone: 'brand',
      route: '/admin/users',
    },
    {
      labelKey: 'admin.dashboard.kpi.activeUsers',
      metaKey: 'admin.dashboard.users.activeToday',
      value: (s) => s.activeUsers.toLocaleString(),
      ratio: (s) => this.activeUserRatio(s),
      icon: 'activity',
      tone: 'emerald',
    },
    {
      labelKey: 'admin.dashboard.kpi.revenueMonth',
      metaKey: 'admin.dashboard.premium.revenueMonthSubtitle',
      value: (s) => this.formatVnd(s.premiumRevenueThisMonthVnd),
      ratio: (s) => this.monthRevenueShare(s),
      icon: 'revenue',
      tone: 'amber',
    },
    {
      labelKey: 'admin.dashboard.kpi.premiumActive',
      metaKey: 'admin.dashboard.premium.activeUsersSubtitle',
      value: (s) => s.activePremiumUsers.toLocaleString(),
      ratio: (s) => this.premiumActiveRatio(s),
      icon: 'premium',
      tone: 'slate',
      route: '/admin/users',
    },
  ];

  readonly quickActions: readonly QuickAction[] = [
    {
      labelKey: 'admin.dashboard.quickActions.users',
      descKey: 'admin.dashboard.quickActions.usersDesc',
      route: '/admin/users',
      icon: 'users',
    },
    {
      labelKey: 'admin.dashboard.quickActions.categories',
      descKey: 'admin.dashboard.quickActions.categoriesDesc',
      route: '/admin/categories',
      icon: 'categories',
    },
    {
      labelKey: 'admin.dashboard.quickActions.vocabularySets',
      descKey: 'admin.dashboard.quickActions.vocabularySetsDesc',
      route: '/admin/vocabulary-sets',
      icon: 'vocabSets',
    },
    {
      labelKey: 'admin.dashboard.quickActions.dictation',
      descKey: 'admin.dashboard.quickActions.dictationDesc',
      route: '/admin/dictation',
      icon: 'dictation',
    },
  ];

  ngOnInit(): void {
    this.loadStats();
  }

  reload(): void {
    this.loadStats();
  }

  formatVnd(amount: number): string {
    return new Intl.NumberFormat('vi-VN', {
      style: 'currency',
      currency: 'VND',
      maximumFractionDigits: 0,
    }).format(amount ?? 0);
  }

  exportPremiumRevenue(format: ReportFormat = 'PDF'): void {
    const now = new Date();
    this.exporting.set(true);
    this.reportService.downloadPremiumRevenueReport(now.getMonth() + 1, now.getFullYear(), format);
    this.exporting.set(false);
  }

  pct(part: number, total: number): number {
    if (!total || total <= 0) return 0;
    return Math.min(100, Math.round((part / total) * 100));
  }

  publishedRatio(s: DashboardStatsResponse): number {
    return this.pct(s.publishedVocabularySets, s.totalVocabularySets);
  }

  premiumActiveRatio(s: DashboardStatsResponse): number {
    const total = s.activePremiumUsers + s.expiredPremiumUsers;
    return this.pct(s.activePremiumUsers, total);
  }

  activeUserRatio(s: DashboardStatsResponse): number {
    return this.pct(s.activeUsers, s.totalUsers);
  }

  monthRevenueShare(s: DashboardStatsResponse): number {
    return this.pct(s.premiumRevenueThisMonthVnd, s.premiumRevenueTotalVnd);
  }

  readonly chartGridLines = [100, 75, 50, 25, 0] as const;

  contentColumns(s: DashboardStatsResponse): ContentColumn[] {
    const publishedSets = s.publishedVocabularySets;
    const draftSets = Math.max(0, s.totalVocabularySets - publishedSets);
    const publishedShare = this.pct(publishedSets, s.totalVocabularySets);

    const items = [
      { key: 'categories', value: s.totalCategories, tone: 'slate' as const },
      {
        key: 'vocabularySets',
        value: s.totalVocabularySets,
        tone: 'brand' as const,
        stack: {
          primary: publishedSets,
          secondary: draftSets,
          primaryPct: publishedShare,
          secondaryPct: Math.max(0, 100 - publishedShare),
        },
      },
      { key: 'wordSets', value: s.totalWordSets, tone: 'emerald' as const },
    ];
    const max = Math.max(...items.map((item) => item.value), 1);

    return items.map((item) => ({
      key: item.key,
      value: item.value,
      tone: item.tone,
      stack: item.stack,
      pct: item.value === 0 ? 0 : Math.round((item.value / max) * 100),
    }));
  }

  chartMaxValue(s: DashboardStatsResponse): number {
    return Math.max(s.totalCategories, s.totalVocabularySets, s.totalWordSets, 1);
  }

  chartTick(max: number, linePct: number): string {
    return Math.round((max * linePct) / 100).toLocaleString();
  }

  kpiMetaCount(s: DashboardStatsResponse, key: string): number {
    switch (key) {
      case 'admin.dashboard.stats.usersActive':
        return s.activeUsers;
      case 'admin.dashboard.users.activeToday':
        return s.activeUsersToday;
      case 'admin.dashboard.premium.revenueMonthSubtitle':
        return s.premiumPaymentsThisMonth;
      case 'admin.dashboard.premium.activeUsersSubtitle':
        return s.expiredPremiumUsers;
      default:
        return 0;
    }
  }

  private loadStats(): void {
    this.loading.set(true);
    this.error.set(false);
    const sub = this.dashboardService.getStats().subscribe({
      next: (res) => {
        this.stats.set(res.data);
        this.lastRefreshedAt.set(new Date());
        this.loading.set(false);
      },
      error: () => {
        this.error.set(true);
        this.loading.set(false);
      },
    });
    this.destroyRef.onDestroy(() => sub.unsubscribe());
  }
}