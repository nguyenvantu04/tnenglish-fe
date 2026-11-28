import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, ParamMap, Router } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subject, Subscription, debounceTime } from 'rxjs';
import { TranslocoDirective, TranslocoService, provideTranslocoScope } from '@jsverse/transloco';
import { NgSelectComponent, NgOptionComponent } from '@ng-select/ng-select';
import { StrokeIcon } from '../../../../shared/components/stroke-icon/stroke-icon';
import { DropdownDefaultsDirective } from '../../../../shared/directives/dropdown-defaults';
import { AdminPaginationComponent } from '../../components/admin-pagination/admin-pagination';
import { AdminSpeakingStatisticsApi, type SpeakingStatisticsFilters, type SpeakingStatisticsSummary, type StatisticsPanel, type ObjectiveSort, type StatisticsLesson, type ObjectivePage, type ObjectiveRate } from '../../services/admin-speaking-statistics.api';
import { SPEAKING_STATISTICS_EN, SPEAKING_STATISTICS_VI } from './admin-speaking-statistics.i18n';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMPTY_PAGE: ObjectivePage = { items: [], page: 0, size: 10, totalElements: 0, totalPages: 0, from: '', to: '' };
type ChipKey = 'lesson' | 'mode' | 'kind' | 'version' | 'purpose';

@Component({
  selector: 'app-admin-speaking-statistics-page',
  standalone: true,
  imports: [DecimalPipe, FormsModule, TranslocoDirective, NgSelectComponent, NgOptionComponent, DropdownDefaultsDirective, StrokeIcon, AdminPaginationComponent],
  providers: [provideTranslocoScope({
    scope: 'speaking-statistics', alias: 'speakingStatistics',
    loader: { vi: () => Promise.resolve(SPEAKING_STATISTICS_VI), en: () => Promise.resolve(SPEAKING_STATISTICS_EN) },
  })],
  templateUrl: './admin-speaking-statistics-page.html',
  styleUrl: './admin-speaking-statistics-page.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AdminSpeakingStatisticsPage {
  private readonly api = inject(AdminSpeakingStatisticsApi);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroy = inject(DestroyRef);
  private readonly transloco = inject(TranslocoService);
  private readonly searchChanges = new Subject<string>();
  private summaryRequest?: Subscription;
  private objectivesRequest?: Subscription;
  private summaryKey = '';
  private objectivesKey = '';
  readonly today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date());
  readonly panel = signal<StatisticsPanel>('learning');
  readonly draft = signal<SpeakingStatisticsFilters>(this.defaults());
  readonly applied = signal<SpeakingStatisticsFilters>(this.defaults());
  readonly advanced = signal(false);
  readonly dateError = signal(false);
  readonly urlNotice = signal(false);
  readonly lessons = signal<StatisticsLesson[]>([]);
  readonly filtersLoading = signal(true);
  readonly filtersError = signal(false);
  readonly summary = signal<SpeakingStatisticsSummary | null>(null);
  readonly summaryLoading = signal(true);
  readonly summaryError = signal(false);
  readonly result = signal<ObjectivePage>(EMPTY_PAGE);
  readonly objectivesLoading = signal(true);
  readonly objectivesError = signal(false);
  readonly query = signal('');
  readonly searchDraft = signal('');
  readonly sort = signal<ObjectiveSort>('lesson');
  readonly page = signal(0);
  readonly pageSize = signal(10);
  readonly searchPending = computed(() => this.searchDraft().trim() !== this.query());
  readonly dirty = computed(() => JSON.stringify(this.draft()) !== JSON.stringify(this.applied()));
  readonly versions = computed(() => this.lessons().find((lesson) => lesson.id === this.draft().lesson)?.versions ?? []);
  readonly overview = computed(() => this.summary()?.learning ?? { total: 0, completed: 0, evaluated: 0 });
  readonly completionRate = computed(() => this.overview().total ? this.overview().completed / this.overview().total * 100 : null);
  readonly operations = computed(() => this.summary()?.operations ?? { calls: 0, failures: 0 });
  readonly errorRate = computed(() => this.operations().calls ? this.operations().failures / this.operations().calls * 100 : null);
  readonly p95 = computed(() => this.summary()?.latency?.[0]?.p95Ms ?? null);
  readonly tokenUsage = computed(() => (this.summary()?.usage ?? []).filter((row) => row.unitType === 'TOKENS').reduce((total, row) => total + row.inputUnits + row.outputUnits, 0));
  readonly advancedCount = computed(() => {
    const filters = this.applied();
    return Number(!!filters.mode) + Number(!!filters.kind) + Number(filters.version !== null) + Number(this.panel() === 'operations' && !!filters.purpose);
  });
  readonly filterChips = computed(() => {
    const filters = this.applied();
    const chips: { key: ChipKey; label: string; raw: boolean; params?: { version: number } }[] = [];
    if (filters.lesson) chips.push({ key: 'lesson', label: this.lessons().find((lesson) => lesson.id === filters.lesson)?.title || filters.lesson, raw: true });
    if (filters.mode) chips.push({ key: 'mode', label: `modes.${filters.mode}`, raw: false });
    if (filters.kind) chips.push({ key: 'kind', label: `kinds.${filters.kind}`, raw: false });
    if (filters.version !== null) chips.push({ key: 'version', label: filters.version === 0 ? 'draftVersion' : 'versionNumber', raw: false, params: { version: filters.version } });
    if (this.panel() === 'operations' && filters.purpose) chips.push({ key: 'purpose', label: `purposes.${filters.purpose}`, raw: false });
    return chips;
  });

  constructor() {
    this.loadFilters();
    this.route.queryParamMap.pipe(takeUntilDestroyed(this.destroy)).subscribe((params) => this.restore(params));
    this.searchChanges.pipe(debounceTime(350), takeUntilDestroyed(this.destroy)).subscribe((value) => {
      if (value === this.searchDraft() && value.trim() !== this.query()) this.navigate({ q: value.trim() || null, page: 0 }, true);
    });
  }

  private defaults(): SpeakingStatisticsFilters {
    return { range: 'month', from: this.before(this.today, 29), to: this.today, lesson: null, mode: null, kind: null, version: null, purpose: null };
  }

  private before(end: string, days: number): string {
    const date = new Date(`${end}T12:00:00`);
    date.setDate(date.getDate() - days);
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  }

  private validDate(value: string): boolean {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value < '1900-01-01' || value > '9998-12-31') return false;
    const date = new Date(`${value}T12:00:00Z`);
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
  }

  private validWindow(from: string, to: string): boolean {
    return this.validDate(from) && this.validDate(to) && from <= to && (Date.parse(to) - Date.parse(from)) / 86400000 <= 366;
  }

  private restore(params: ParamMap): void {
    const defaults = this.defaults();
    let from = params.get('from') ?? defaults.from;
    let to = params.get('to') ?? defaults.to;
    const invalid = !this.validWindow(from, to);
    if (invalid) { from = defaults.from; to = defaults.to; }
    this.urlNotice.set(invalid);
    const lesson = params.get('scenarioId');
    const version = params.get('scenarioVersion');
    const range = params.get('range');
    const panel: StatisticsPanel = params.get('tab') === 'operations' ? 'operations' : 'learning';
    const filters: SpeakingStatisticsFilters = {
      range: range === 'week' && to === this.today && from === this.before(to, 6) ? 'week'
        : to === this.today && ((range === 'month' && from === this.before(to, 29)) || (!range && from === defaults.from)) ? 'month' : 'custom',
      from, to, lesson: lesson && UUID_PATTERN.test(lesson) ? lesson.toLowerCase() : null,
      mode: this.choice(params.get('mode'), ['REALTIME', 'TURN_BASED']),
      kind: this.choice(params.get('lessonMode'), ['ROLEPLAY', 'TOPIC', 'FREE_TALK']),
      purpose: panel === 'operations' ? this.choice(params.get('purpose'), ['LEARNER', 'ADMIN_TEST']) : null,
      version: lesson && UUID_PATTERN.test(lesson) && version !== null && /^\d+$/.test(version) && Number(version) <= 2147483647 ? Number(version) : null,
    };
    const filtersChanged = JSON.stringify(filters) !== JSON.stringify(this.applied()) || panel !== this.panel();
    this.panel.set(panel);
    this.applied.set(filters);
    if (filtersChanged) { this.draft.set({ ...filters }); this.dateError.set(false); }
    this.query.set((params.get('q') ?? '').slice(0, 160).trim()); this.searchDraft.set(this.query());
    this.sort.set(this.choice(params.get('sort'), ['lesson', 'rateAsc', 'rateDesc', 'evaluated']) ?? 'lesson');
    const size = Number(params.get('size'));
    this.pageSize.set([10, 20, 50].includes(size) ? size : 10);
    const page = Number(params.get('page'));
    this.page.set(Number.isSafeInteger(page) && page >= 0 && page <= 2147483647 ? page : 0);
    const normalized = { ...filters, purpose: this.panel() === 'learning' ? null : filters.purpose };
    const summaryKey = JSON.stringify([this.panel(), normalized]);
    if (summaryKey !== this.summaryKey) { this.summaryKey = summaryKey; this.loadSummary(); }
    if (this.panel() === 'learning') {
      const key = JSON.stringify([normalized, this.page(), this.pageSize(), this.query(), this.sort()]);
      if (key !== this.objectivesKey) { this.objectivesKey = key; this.loadObjectives(); }
    } else {
      this.objectivesRequest?.unsubscribe(); this.objectivesKey = ''; this.objectivesLoading.set(false);
    }
  }

  private choice<const T extends string>(value: string | null, allowed: readonly T[]): T | null {
    return value !== null && allowed.includes(value as T) ? value as T : null;
  }

  private navigate(patch: Record<string, string | number | null>, replace = false): void {
    const filters = this.applied();
    void this.router.navigate([], { relativeTo: this.route, replaceUrl: replace, queryParams: {
      tab: this.panel(), from: filters.from, to: filters.to, range: filters.range,
      scenarioId: filters.lesson, mode: filters.mode, lessonMode: filters.kind,
      scenarioVersion: filters.version, purpose: filters.purpose,
      q: this.query() || null, sort: this.sort(), page: this.page(), size: this.pageSize(), ...patch,
    } });
  }

  loadFilters(): void {
    this.filtersLoading.set(true); this.filtersError.set(false);
    this.api.filters().pipe(takeUntilDestroyed(this.destroy)).subscribe({
      next: ({ data }) => {
        this.lessons.set(data.lessons.map((lesson) => ({ ...lesson, id: lesson.id.toLowerCase() })));
        this.filtersLoading.set(false);
      },
      error: () => { this.filtersLoading.set(false); this.filtersError.set(true); },
    });
  }

  loadSummary(): void {
    this.summaryRequest?.unsubscribe(); this.summaryLoading.set(true); this.summaryError.set(false); this.summary.set(null);
    this.summaryRequest = this.api.summary(this.applied(), this.panel()).pipe(takeUntilDestroyed(this.destroy)).subscribe({
      next: ({ data }) => { this.summary.set(data); this.summaryLoading.set(false); },
      error: () => { this.summaryError.set(true); this.summaryLoading.set(false); },
    });
  }

  loadObjectives(): void {
    this.objectivesRequest?.unsubscribe(); this.objectivesLoading.set(true); this.objectivesError.set(false);
    this.result.set({ ...EMPTY_PAGE, size: this.pageSize() });
    this.objectivesRequest = this.api.objectives(this.applied(), this.page(), this.pageSize(), this.query(), this.sort()).pipe(takeUntilDestroyed(this.destroy)).subscribe({
      next: ({ data }) => {
        this.result.set(data); this.objectivesLoading.set(false);
        if (data.page !== this.page() && !this.searchPending()) {
          this.page.set(data.page);
          this.objectivesKey = JSON.stringify([{ ...this.applied(), purpose: null }, data.page, this.pageSize(), this.query(), this.sort()]);
          this.navigate({ page: data.page }, true);
        }
      },
      error: () => { this.objectivesError.set(true); this.objectivesLoading.set(false); },
    });
  }

  refresh(): void { this.loadSummary(); if (this.panel() === 'learning') this.loadObjectives(); }

  update<K extends keyof SpeakingStatisticsFilters>(key: K, value: SpeakingStatisticsFilters[K]): void {
    this.dateError.set(false);
    this.draft.update((filters) => ({ ...filters, [key]: value ?? null, ...(key === 'lesson' ? { version: null } : {}) }));
  }

  changeRange(range: SpeakingStatisticsFilters['range']): void {
    this.draft.update((filters) => ({ ...filters, range, ...(range === 'custom' ? {} : { from: this.before(this.today, range === 'week' ? 6 : 29), to: this.today }) }));
    this.dateError.set(false);
  }

  apply(): void {
    const filters = this.draft();
    if (!this.validWindow(filters.from, filters.to)) { this.dateError.set(true); return; }
    this.searchDraft.set('');
    this.navigate({ from: filters.from, to: filters.to, range: filters.range, scenarioId: filters.lesson, mode: filters.mode, lessonMode: filters.kind, scenarioVersion: filters.version, purpose: filters.purpose, page: 0, q: null });
  }

  reset(): void {
    const filters = this.defaults();
    this.advanced.set(false); this.dateError.set(false); this.draft.set(filters); this.searchDraft.set('');
    this.navigate({ from: filters.from, to: filters.to, range: filters.range, scenarioId: null, mode: null, lessonMode: null, scenarioVersion: null, purpose: null, q: null, sort: 'lesson', page: 0 });
  }

  removeFilter(key: ChipKey): void {
    const names = { lesson: 'scenarioId', mode: 'mode', kind: 'lessonMode', version: 'scenarioVersion', purpose: 'purpose' };
    this.navigate({ [names[key]]: null, ...(key === 'lesson' ? { scenarioVersion: null } : {}), page: 0 });
  }

  selectPanel(panel: StatisticsPanel): void {
    if (panel !== this.panel()) this.navigate({ tab: panel, page: 0, ...(panel === 'learning' ? { purpose: null } : {}) });
  }
  onTabKey(event: KeyboardEvent): void {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const panel = event.key === 'Home' ? 'learning' : event.key === 'End' ? 'operations' : this.panel() === 'learning' ? 'operations' : 'learning';
    this.selectPanel(panel);
    (event.currentTarget as HTMLElement).querySelector<HTMLButtonElement>(`#statistics-tab-${panel}`)?.focus();
  }

  search(value: string): void { this.searchDraft.set(value.slice(0, 160)); this.searchChanges.next(this.searchDraft()); }
  clearSearch(): void { this.searchDraft.set(''); this.navigate({ q: null, page: 0 }); }
  changeSort(sort: ObjectiveSort): void { this.navigate({ sort, page: 0 }); }
  changeSize(size: number): void { this.navigate({ size, page: 0 }); }
  changePage(page: number): void { this.navigate({ page }); }
  rowKey(row: ObjectiveRate): string { return `${row.scenarioId ?? 'free'}:${row.scenarioVersion ?? 0}:${row.objectiveId}`; }
  dateLabel(value: string): string {
    return new Intl.DateTimeFormat(this.transloco.getActiveLang() === 'vi' ? 'vi-VN' : 'en-GB', { day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date(`${value}T12:00:00`));
  }
}
