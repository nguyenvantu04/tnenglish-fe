import { DatePipe, DecimalPipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { Subscription, catchError, map, of, timeout } from 'rxjs';
import {
  AdminDashboardService,
  DashboardLearningOverview,
  DashboardModule,
} from '../../services/admin-dashboard.service';
import { AdminReportService, ReportFormat } from '../../services/admin-report.service';
import {
  AdminSpeakingStatisticsApi,
  SpeakingStatisticsFilters,
  SpeakingStatisticsSummary,
} from '../../services/admin-speaking-statistics.api';
import { DashboardStatsResponse } from '../../dto/admin-dashboard.dto';
import { StrokeIcon, StrokeIconName } from '../../../../shared/components/stroke-icon/stroke-icon';

interface CatalogCard {
  key: DashboardModule;
  icon: StrokeIconName;
  count: number | null;
  state: 'loading' | 'ready' | 'error';
}
interface SummaryState {
  state: 'loading' | 'ready' | 'error';
  data: SpeakingStatisticsSummary | null;
}

@Component({
  selector: 'app-admin-dashboard-page',
  standalone: true,
  imports: [TranslocoDirective, RouterLink, DatePipe, DecimalPipe, StrokeIcon],
  templateUrl: './admin-dashboard-page.html',
  styleUrl: './admin-dashboard-page.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AdminDashboardPageComponent {
  private readonly dashboardService = inject(AdminDashboardService);
  private readonly speakingApi = inject(AdminSpeakingStatisticsApi);
  private readonly reportService = inject(AdminReportService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly i18n = inject(TranslocoService);
  private statsGeneration = 0;
  private speakingGeneration = 0;
  private catalogGeneration = 0;
  private activityGeneration = 0;
  private activitySubscription?: Subscription;
  private operationsSubscription?: Subscription;

  readonly stats = signal<DashboardStatsResponse | null>(null);
  readonly loading = signal(false);
  readonly error = signal(false);
  readonly lastRefreshedAt = signal<Date | null>(null);
  readonly range = signal<7 | 30>(7);
  readonly period = signal({ from: '', to: '' });
  readonly activity = signal<{
    state: 'loading' | 'ready' | 'error';
    data: DashboardLearningOverview | null;
  }>({ state: 'loading', data: null });
  readonly operations = signal<SummaryState>({ state: 'loading', data: null });
  readonly writingOperations = signal<{
    state: 'loading' | 'ready' | 'error';
    data: { failed: number; pending: number } | null;
  }>({ state: 'loading', data: null });
  readonly catalog = signal<CatalogCard[]>([
    { key: 'vocabulary', icon: 'book', count: null, state: 'loading' },
    { key: 'dictation', icon: 'headphones', count: null, state: 'loading' },
    { key: 'shadowing', icon: 'audio-lines', count: null, state: 'loading' },
    { key: 'speaking', icon: 'mic', count: null, state: 'loading' },
    { key: 'reading', icon: 'file-text', count: null, state: 'loading' },
    { key: 'writing', icon: 'pen', count: null, state: 'loading' },
  ]);
  readonly catalogErrors = computed(() => this.catalog().filter((item) => item.state === 'error'));
  readonly catalogLoading = computed(() => this.catalog().some((item) => item.state === 'loading'));
  readonly speakingLoading = computed(() => this.operations().state === 'loading');
  readonly refreshing = computed(
    () =>
      this.loading() ||
      this.catalogLoading() ||
      this.speakingLoading() ||
      this.activity().state === 'loading' ||
      this.writingOperations().state === 'loading',
  );
  readonly operationsLink = '/admin/speaking/statistics';
  readonly operationsQuery = computed(() => ({
    tab: 'operations',
    range: 'custom',
    ...this.period(),
    purpose: 'LEARNER',
  }));
  readonly chartDayIndex = signal<number | null>(null);
  readonly chartScale = computed(() => {
    const maximum = Math.max(
      1,
      ...(this.activity().data?.days.map((day) => day.activeSeconds / 60) ?? []),
    );
    const roughStep = maximum / 4;
    const magnitude = 10 ** Math.floor(Math.log10(roughStep));
    const step = [1, 2, 5, 10].find((value) => value * magnitude >= roughStep)! * magnitude;
    return { maximum: step * 4, ticks: [4, 3, 2, 1, 0].map((value) => value * step) };
  });
  readonly chartDay = computed(() => {
    const days = this.activity().data?.days ?? [];
    return days[this.chartDayIndex() ?? days.length - 1];
  });
  readonly chartLabels = computed(() => {
    const days = this.activity().data?.days ?? [];
    return [
      ...new Set([
        0,
        Math.round((days.length - 1) / 3),
        Math.round(((days.length - 1) * 2) / 3),
        days.length - 1,
      ]),
    ]
      .filter((index) => index >= 0 && days[index])
      .map((index) => ({ date: days[index].date, position: ((index + 0.5) / days.length) * 100 }));
  });

  selectChartDay(event: PointerEvent | MouseEvent): void {
    if (
      event instanceof PointerEvent &&
      event.pointerType === 'touch' &&
      event.type === 'pointermove'
    )
      return;
    const element = event.currentTarget as HTMLElement;
    const bounds = element.getBoundingClientRect();
    const count = this.activity().data?.days.length ?? 0;
    if (count)
      this.chartDayIndex.set(
        Math.max(
          0,
          Math.min(count - 1, Math.floor(((event.clientX - bounds.left) / bounds.width) * count)),
        ),
      );
  }

  moveChartDay(event: KeyboardEvent): void {
    const last = (this.activity().data?.days.length ?? 1) - 1;
    const current = this.chartDayIndex() ?? last;
    const next: Record<string, number> = {
      ArrowLeft: current - 1,
      ArrowDown: current - 1,
      ArrowRight: current + 1,
      ArrowUp: current + 1,
      Home: 0,
      End: last,
    };
    if (event.key in next) {
      event.preventDefault();
      this.chartDayIndex.set(Math.max(0, Math.min(last, next[event.key])));
    }
  }

  ngOnInit(): void {
    this.reload();
  }

  reload(): void {
    if (this.refreshing() && this.statsGeneration > 0) return;
    this.loadStats();
    this.loadCatalog();
    this.retryWriting();
    this.loadActivity();
    this.loadSpeaking();
  }

  setRange(days: 7 | 30): void {
    if (this.range() === days) return;
    this.range.set(days);
    this.loadActivity();
    this.loadSpeaking();
  }

  reloadCatalog(): void {
    if (!this.catalogLoading()) this.loadCatalog();
  }
  retrySpeaking(): void {
    this.loadSpeaking();
  }

  retryWriting(): void {
    this.writingOperations.set({ state: 'loading', data: null });
    this.dashboardService
      .getWritingOperations()
      .pipe(timeout(15000), takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (data) => this.writingOperations.set({ state: 'ready', data }),
        error: () => this.writingOperations.set({ state: 'error', data: null }),
      });
  }

  retryActivity(): void {
    this.loadActivity();
  }

  private loadActivity(): void {
    const generation = ++this.activityGeneration;
    this.activitySubscription?.unsubscribe();
    this.chartDayIndex.set(null);
    this.activity.set({ state: 'loading', data: null });
    this.activitySubscription = this.dashboardService
      .getLearning(this.range())
      .pipe(timeout(15000), takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (data) => {
          if (generation === this.activityGeneration) this.activity.set({ state: 'ready', data });
        },
        error: () => {
          if (generation === this.activityGeneration)
            this.activity.set({ state: 'error', data: null });
        },
      });
  }

  formatVnd(amount: number): string {
    return new Intl.NumberFormat(this.i18n.getActiveLang() === 'en' ? 'en-US' : 'vi-VN', {
      style: 'currency',
      currency: 'VND',
      maximumFractionDigits: 0,
    }).format(amount);
  }

  exportPremiumRevenue(format: ReportFormat): void {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Ho_Chi_Minh',
      year: 'numeric',
      month: '2-digit',
    }).formatToParts(new Date());
    this.reportService.downloadPremiumRevenueReport(
      Number(parts.find((part) => part.type === 'month')!.value),
      Number(parts.find((part) => part.type === 'year')!.value),
      format,
    );
  }

  private loadStats(): void {
    const generation = ++this.statsGeneration;
    this.loading.set(true);
    this.error.set(false);
    this.dashboardService
      .getStats()
      .pipe(timeout(15000), takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (response) => {
          if (generation !== this.statsGeneration) return;
          if (!response.data) {
            this.error.set(true);
            this.loading.set(false);
            return;
          }
          this.stats.set(response.data);
          this.lastRefreshedAt.set(new Date());
          this.loading.set(false);
        },
        error: () => {
          if (generation !== this.statsGeneration) return;
          this.error.set(true);
          this.loading.set(false);
        },
      });
  }

  private loadCatalog(): void {
    // Keep each module independent: a stopped service must not blank the whole overview.
    const generation = ++this.catalogGeneration;
    const keys = this.catalog().map((item) => item.key);
    this.catalog.update((items) =>
      items.map((item) => ({ ...item, state: 'loading', count: null })),
    );
    for (const key of keys) {
      this.dashboardService
        .getContentCount(key)
        .pipe(
          timeout(15000),
          map((count) => ({ count, state: 'ready' as const })),
          catchError(() => of({ count: null, state: 'error' as const })),
          takeUntilDestroyed(this.destroyRef),
        )
        .subscribe((result) => {
          if (generation !== this.catalogGeneration) return;
          this.catalog.update((items) =>
            items.map((item) => (item.key === key ? { ...item, ...result } : item)),
          );
        });
    }
  }

  private loadSpeaking(): void {
    const generation = ++this.speakingGeneration;
    const today = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Ho_Chi_Minh',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
    const start = new Date(`${today}T00:00:00Z`);
    start.setUTCDate(start.getUTCDate() - this.range() + 1);
    const filters: SpeakingStatisticsFilters = {
      range: 'custom',
      from: start.toISOString().slice(0, 10),
      to: today,
      lesson: null,
      mode: null,
      kind: null,
      version: null,
      purpose: 'LEARNER',
    };
    this.period.set({ from: filters.from, to: filters.to });
    this.operationsSubscription?.unsubscribe();
    const section = 'operations';
    const target = this.operations;
    target.set({ state: 'loading', data: null });
    this.operationsSubscription = this.speakingApi
      .summary(filters, section)
      .pipe(timeout(15000), takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (response) => {
          if (generation !== this.speakingGeneration) return;
          const value = response.data;
          const counts = [value?.operations?.calls, value?.operations?.failures];
          const valid =
            value?.section === section &&
            counts.every(
              (count) => typeof count === 'number' && Number.isSafeInteger(count) && count >= 0,
            );
          target.set(valid ? { state: 'ready', data: value } : { state: 'error', data: null });
        },
        error: () => {
          if (generation === this.speakingGeneration) target.set({ state: 'error', data: null });
        },
      });
  }
}
