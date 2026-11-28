import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { NgSelectComponent, NgOptionComponent } from '@ng-select/ng-select';
import { TranslocoDirective, TranslocoService, provideTranslocoScope } from '@jsverse/transloco';
import { StrokeIcon } from '../../../shared/components/stroke-icon/stroke-icon';
import { DropdownDefaultsDirective } from '../../../shared/directives/dropdown-defaults';
import { AdminPaginationComponent } from '../components/admin-pagination/admin-pagination';
import { PREVIEW_LESSONS, createPreviewData, dateBefore, type PreviewCall } from './speaking-statistics-preview.data';
import { SPEAKING_STATISTICS_PREVIEW_EN, SPEAKING_STATISTICS_PREVIEW_VI } from './speaking-statistics-preview.i18n';

type Panel = 'learning' | 'operations';
type PreviewState = 'data' | 'empty' | 'loading' | 'error';
type Sort = 'lesson' | 'rateAsc' | 'rateDesc' | 'evaluated';
interface Filters {
  range: 'week' | 'month' | 'custom';
  from: string;
  to: string;
  lesson: string | null;
  mode: 'REALTIME' | 'TURN_BASED' | null;
  kind: 'ROLEPLAY' | 'TOPIC' | null;
  version: number | null;
  purpose: 'LEARNER' | 'ADMIN_TEST' | null;
}
interface ObjectiveRow {
  key: string;
  lessonId: string;
  title: string;
  level: string;
  version: number;
  objective: string;
  order: number;
  achieved: number;
  evaluated: number;
  rate: number;
}

/** Interactive visual prototype. No statistics API, mutations, AI usage or persistent storage. */
@Component({
  selector: 'app-speaking-statistics-preview',
  standalone: true,
  imports: [DecimalPipe, FormsModule, RouterLink, NgSelectComponent, NgOptionComponent, TranslocoDirective, StrokeIcon, DropdownDefaultsDirective, AdminPaginationComponent],
  providers: [
    provideTranslocoScope({
      scope: 'speaking-statistics-preview',
      alias: 'speakingStatisticsPreview',
      loader: {
        vi: () => Promise.resolve(SPEAKING_STATISTICS_PREVIEW_VI),
        en: () => Promise.resolve(SPEAKING_STATISTICS_PREVIEW_EN),
      },
    }),
  ],
  templateUrl: './speaking-statistics-preview.html',
  styleUrl: './speaking-statistics-preview.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SpeakingStatisticsPreviewComponent {
  private readonly transloco = inject(TranslocoService);
  readonly today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date());
  private readonly fixtures = createPreviewData(this.today);
  readonly lessons = PREVIEW_LESSONS;
  readonly panel = signal<Panel>('learning');
  readonly state = signal<PreviewState>('data');
  readonly advanced = signal(false);
  readonly draft = signal<Filters>(this.defaultFilters());
  readonly applied = signal<Filters>(this.defaultFilters());
  readonly dateError = signal(false);
  readonly query = signal('');
  readonly sort = signal<Sort>('lesson');
  readonly page = signal(0);
  readonly pageSize = signal(10);
  readonly dirty = computed(() => JSON.stringify(this.draft()) !== JSON.stringify(this.applied()));
  readonly versions = computed(() => this.lessons.find((lesson) => lesson.id === this.draft().lesson)?.versions ?? []);
  readonly advancedCount = computed(() => {
    const filters = this.applied();
    return Number(!!filters.mode) + Number(!!filters.kind) + Number(filters.version !== null) + Number(this.panel() === 'operations' && !!filters.purpose);
  });
  readonly filterChips = computed(() => {
    const filters = this.applied();
    const chips: { key: 'lesson' | 'mode' | 'kind' | 'version' | 'purpose'; label: string; raw: boolean; params?: { version: number } }[] = [];
    const lesson = this.lessons.find((item) => item.id === filters.lesson);
    if (lesson) chips.push({ key: 'lesson', label: lesson.title, raw: true });
    if (filters.mode) chips.push({ key: 'mode', label: `modes.${filters.mode}`, raw: false });
    if (filters.kind) chips.push({ key: 'kind', label: `kinds.${filters.kind}`, raw: false });
    if (filters.version !== null) chips.push({ key: 'version', label: 'versionNumber', raw: false, params: { version: filters.version } });
    if (this.panel() === 'operations' && filters.purpose) chips.push({ key: 'purpose', label: `purposes.${filters.purpose}`, raw: false });
    return chips;
  });
  readonly sessions = computed(() => {
    if (this.state() === 'empty') return [];
    const filters = this.applied();
    return this.fixtures.sessions.filter((session) =>
      session.date >= filters.from && session.date <= filters.to &&
      (!filters.lesson || session.lessonId === filters.lesson) &&
      (!filters.mode || session.mode === filters.mode) &&
      (!filters.kind || session.kind === filters.kind) &&
      (filters.version === null || session.version === filters.version) &&
      (this.panel() === 'learning' ? session.purpose === 'LEARNER' : !filters.purpose || session.purpose === filters.purpose),
    );
  });
  // All three KPIs count distinct session fixtures, never objective denominators.
  readonly overview = computed(() => {
    const sessions = this.sessions();
    const completed = sessions.filter((session) => session.completed).length;
    return {
      total: sessions.length,
      completed,
      evaluated: sessions.filter((session) => session.evaluated).length,
      completionRate: sessions.length ? Math.round(completed / sessions.length * 100) : 0,
    };
  });
  readonly objectiveRows = computed<ObjectiveRow[]>(() => {
    const rows: ObjectiveRow[] = [];
    for (const [lessonIndex, lesson] of this.lessons.entries()) {
      for (const version of lesson.versions) {
        const evaluated = this.sessions().filter((session) => session.lessonId === lesson.id && session.version === version && session.evaluated);
        if (!evaluated.length) continue;
        lesson.objectives.forEach((objective, index) => {
          const achieved = evaluated.filter((session) => session.achieved.includes(index)).length;
          rows.push({
            key: `${lesson.id}:${version}:${index}`,
            lessonId: lesson.id,
            title: lesson.title,
            level: lesson.level,
            version,
            objective,
            order: lessonIndex * 100 + version * 10 + index,
            achieved,
            evaluated: evaluated.length,
            rate: achieved / evaluated.length * 100,
          });
        });
      }
    }
    const query = this.query().trim().toLocaleLowerCase();
    return rows.filter((row) => !query || `${row.title} ${row.objective}`.toLocaleLowerCase().includes(query)).sort((a, b) => {
      const sort = this.sort();
      const difference = sort === 'rateAsc' ? a.rate - b.rate : sort === 'rateDesc' ? b.rate - a.rate : sort === 'evaluated' ? b.evaluated - a.evaluated : 0;
      return difference || a.order - b.order || a.key.localeCompare(b.key);
    });
  });
  // Local slicing is preview-only. Production needs server-side filtering, count and pagination.
  readonly pageRows = computed(() => this.objectiveRows().slice(this.page() * this.pageSize(), (this.page() + 1) * this.pageSize()));
  readonly totalPages = computed(() => Math.ceil(this.objectiveRows().length / this.pageSize()));
  readonly calls = computed(() => {
    const ids = new Set(this.sessions().map((session) => session.id));
    return this.fixtures.calls.filter((call) => ids.has(call.sessionId));
  });
  readonly operations = computed(() => {
    const calls = this.calls();
    const errors = calls.filter((call) => call.failed).length;
    return {
      total: calls.length,
      errors,
      errorRate: calls.length ? errors / calls.length * 100 : 0,
      p95: this.percentile(calls),
      units: calls.reduce((sum, call) => sum + call.units, 0),
    };
  });
  readonly operationRows = computed(() => (['conversation', 'transcription', 'evaluation'] as const).map((operation) => {
    const calls = this.calls().filter((call) => call.operation === operation);
    const successes = calls.filter((call) => !call.failed);
    return {
      operation,
      count: calls.length,
      errors: calls.filter((call) => call.failed).length,
      average: successes.length ? successes.reduce((sum, call) => sum + call.latency, 0) / successes.length / 1000 : null,
      p95: this.percentile(calls),
    };
  }));

  private defaultFilters(): Filters {
    return { range: 'month', from: dateBefore(this.today, 29), to: this.today, lesson: null, mode: null, kind: null, version: null, purpose: null };
  }

  private percentile(calls: PreviewCall[]): number | null {
    const latencies = calls.filter((call) => !call.failed).map((call) => call.latency).sort((a, b) => a - b);
    return latencies.length ? latencies[Math.ceil(latencies.length * 0.95) - 1] / 1000 : null;
  }

  dateLabel(value: string): string {
    return new Intl.DateTimeFormat(this.transloco.getActiveLang() === 'vi' ? 'vi-VN' : 'en-GB', { day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date(`${value}T12:00:00`));
  }

  update<K extends keyof Filters>(key: K, value: Filters[K]): void {
    this.dateError.set(false);
    this.draft.update((filters) => ({ ...filters, [key]: value ?? null, ...(key === 'lesson' ? { version: null } : {}) }));
  }

  changeRange(range: Filters['range']): void {
    this.draft.update((filters) => ({ ...filters, range, ...(range !== 'custom' ? { from: dateBefore(this.today, range === 'week' ? 6 : 29), to: this.today } : {}) }));
    this.dateError.set(false);
  }

  apply(): void {
    const filters = this.draft();
    if (!filters.from || !filters.to || filters.from > filters.to) {
      this.dateError.set(true);
      return;
    }
    this.applied.set({ ...filters });
    this.page.set(0);
    this.query.set('');
  }

  reset(): void {
    this.draft.set(this.defaultFilters());
    this.applied.set(this.defaultFilters());
    this.query.set('');
    this.sort.set('lesson');
    this.page.set(0);
    this.dateError.set(false);
    this.advanced.set(false);
    this.state.set('data');
  }

  removeFilter(key: 'lesson' | 'mode' | 'kind' | 'version' | 'purpose'): void {
    const patch = { [key]: null, ...(key === 'lesson' ? { version: null } : {}) };
    this.applied.update((filters) => ({ ...filters, ...patch }));
    this.draft.update((filters) => ({ ...filters, ...patch }));
    this.page.set(0);
  }

  selectPanel(panel: Panel): void {
    this.panel.set(panel);
    this.page.set(0);
  }

  onTabKey(event: KeyboardEvent): void {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const next: Panel = event.key === 'Home' ? 'learning' : event.key === 'End' ? 'operations' : this.panel() === 'learning' ? 'operations' : 'learning';
    this.selectPanel(next);
    const tab = (event.currentTarget as HTMLElement).querySelector<HTMLButtonElement>(`#statistics-tab-${next}`);
    tab?.focus();
  }

  search(value: string): void {
    this.query.set(value);
    this.page.set(0);
  }

  changeSort(value: Sort): void {
    this.sort.set(value);
    this.page.set(0);
  }

  changeSize(size: number): void {
    this.pageSize.set(size);
    this.page.set(0);
  }

  showState(state: PreviewState): void {
    this.state.set(state);
    this.page.set(0);
  }
}
