import { LearnerHeader } from '../../../shared/components/learner-header/learner-header';
import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { NgSelectComponent, NgOptionComponent } from '@ng-select/ng-select';
import { debounceTime, distinctUntilChanged, firstValueFrom } from 'rxjs';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { StrokeIcon } from '../../../shared/components/stroke-icon/stroke-icon';
import { DropdownDefaultsDirective } from '../../../shared/directives/dropdown-defaults';
import { PaginationComponent } from '../../../shared/components/pagination/pagination';
import { WritingApi, writingError } from '../api/writing.api';
import { WritingTaskTypesStore } from '../api/writing-task-types.store';
import { Copy, WritingHistory, WritingPage, WritingTask } from '../api/writing.models';
@Component({
  selector: 'app-writing-library',
  standalone: true,
  imports: [
    LearnerHeader,
    ReactiveFormsModule,
    RouterLink,
    TranslocoDirective,
    NgSelectComponent,
    NgOptionComponent,
    DropdownDefaultsDirective,
    StrokeIcon,
    PaginationComponent,
  ],
  templateUrl: './writing-library.html',
  styleUrl: '../writing.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WritingLibrary {
  private readonly api = inject(WritingApi);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroy = inject(DestroyRef);
  readonly i18n = inject(TranslocoService);
  readonly search = new FormControl('', { nonNullable: true });
  readonly level = new FormControl<string | null>(null);
  readonly type = new FormControl<string | null>(null);
  readonly status = new FormControl<string | null>(null);
  readonly statuses = [
    'draft',
    'pending',
    'reviewed',
    'failed',
    'notAssessable',
    'blocked',
    'closed',
  ];
  readonly tab = signal<'tasks' | 'mine'>('tasks');
  readonly taskPageSize = signal(12);
  readonly taskPageSizeOptions = [6, 12, 24, 48] as const;
  readonly minePageSize = signal(20);
  readonly minePageSizeOptions = [10, 20, 50] as const;
  readonly lessons = signal<WritingPage<WritingTask> | null>(null);
  readonly history = signal<WritingPage<WritingHistory> | null>(null);
  readonly loading = signal(true);
  readonly error = signal('');
  readonly levels = ['A1', 'A2', 'B1', 'B2'];
  readonly taskTypes = inject(WritingTaskTypesStore);
  private request = 0;
  constructor() {
    void this.taskTypes.load(false);
    this.route.queryParamMap.pipe(takeUntilDestroyed()).subscribe((params) => {
      this.tab.set(params.get('tab') === 'mine' ? 'mine' : 'tasks');
      this.search.setValue(params.get('q') ?? '', { emitEvent: false });
      this.level.setValue(params.get('level'), { emitEvent: false });
      this.type.setValue(params.get('type'), { emitEvent: false });
      this.status.setValue(params.get('state'), { emitEvent: false });
      const rawSize = Number(params.get('size'));
      if (this.tab() === 'mine') {
        this.minePageSize.set([10, 20, 50].includes(rawSize) ? rawSize : 20);
      } else {
        this.taskPageSize.set([6, 12, 24, 48].includes(rawSize) ? rawSize : 12);
      }
      void this.load(Math.max(0, Number(params.get('page')) || 0));
    });
    this.search.valueChanges
      .pipe(debounceTime(350), distinctUntilChanged(), takeUntilDestroyed())
      .subscribe(() => this.filters());
    this.level.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => this.filters());
    this.type.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => this.filters());
    this.status.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => this.filters());
    this.destroy.onDestroy(() => ++this.request);
  }
  copy(value: Copy) {
    return value[this.i18n.getActiveLang() === 'en' ? 'en' : 'vi'];
  }
  filters() {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: {
        tab: this.tab() === 'mine' ? 'mine' : null,
        q: this.search.value || null,
        level: this.level.value,
        type: this.type.value,
        state: this.tab() === 'mine' ? this.status.value : null,
        page: null,
      },
    });
  }
  selectTab(tab: 'tasks' | 'mine') {
    this.tab.set(tab);
    this.filters();
  }
  clear() {
    this.search.setValue('', { emitEvent: false });
    this.level.setValue(null, { emitEvent: false });
    this.type.setValue(null, { emitEvent: false });
    this.filters();
  }
  async load(page = 0) {
    const request = ++this.request;
    this.loading.set(true);
    this.error.set('');
    try {
      if (this.tab() === 'tasks') {
        const data = await firstValueFrom(
          this.api.lessons({
            q: this.search.value,
            level: this.level.value,
            type: this.type.value,
            page,
            size: this.taskPageSize(),
          }),
        );
        if (request === this.request) this.lessons.set(data);
      } else {
        const data = await firstValueFrom(
          this.api.history(page, this.status.value ?? '', this.minePageSize()),
        );
        if (request === this.request) this.history.set(data);
      }
    } catch (e) {
      if (request === this.request) this.error.set(writingError(e));
    } finally {
      if (request === this.request) this.loading.set(false);
    }
  }
  page(index: number) {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParamsHandling: 'merge',
      queryParams: { page: index || null },
    });
  }
  setPageSize(size: number) {
    if (this.tab() === 'tasks') {
      this.taskPageSize.set(size);
    } else {
      this.minePageSize.set(size);
    }
    const defaultSize = this.tab() === 'tasks' ? 12 : 20;
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParamsHandling: 'merge',
      queryParams: {
        page: null,
        size: size === defaultSize ? null : size,
      },
    });
  }
  state(work: WritingHistory) {
    return work.blocked
      ? 'blocked'
      : work.lifecycle !== 'OPEN'
        ? 'closed'
        : work.mode === 'EDITING'
          ? 'draft'
          : ['QUEUED', 'RUNNING'].includes(work.state ?? '')
            ? 'pending'
            : work.state === 'FAILED'
              ? 'failed'
              : work.state === 'NOT_ASSESSABLE'
                ? 'notAssessable'
                : 'reviewed';
  }
}
