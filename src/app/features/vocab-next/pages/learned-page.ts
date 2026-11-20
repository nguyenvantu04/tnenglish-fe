import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { DropdownDefaultsDirective } from '../../../shared/directives/dropdown-defaults';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { NgSelectComponent } from '@ng-select/ng-select';
import { CardModule } from 'primeng/card';
import { DataViewModule } from 'primeng/dataview';
import { SelectButtonModule } from 'primeng/selectbutton';
import { ButtonModule } from 'primeng/button';
import { Subscription } from 'rxjs';
import { StrokeIcon } from '../../../shared/components/stroke-icon/stroke-icon';
import { VocabularyNextApi } from '../api/vocabulary-next.api';
import { LearnedWordDto, PageDto, VocabularyApiError } from '../api/vocabulary-next.models';
import { StudyAudio } from '../audio/study-audio';
import { safeMediaUrl } from '../audio/media-url';
import { StudyIdentity } from '../auth/study-identity';

export type LearnedFilter = 'ALL' | 'LEARNING' | 'REVIEWING' | 'MASTERED';
export type LearnedSort = 'RECENT' | 'ALPHABETICAL';

@Component({
  selector: 'app-vocab-learned',
  standalone: true,
  imports: [
    DropdownDefaultsDirective,
    RouterLink,
    FormsModule,
    NgSelectComponent,
    CardModule,
    DataViewModule,
    SelectButtonModule,
    StrokeIcon,
    TranslocoDirective,
    ButtonModule,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './learned-page.html',
})
export class LearnedPage {
  private readonly api = inject(VocabularyNextApi);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly audio = inject(StudyAudio);
  private readonly transloco = inject(TranslocoService);
  private readonly destroyRef = inject(DestroyRef);
  readonly identity = inject(StudyIdentity);
  private request?: Subscription;
  private requestVersion = 0;
  private readonly queryParams = toSignal(this.route.queryParamMap, {
    initialValue: this.route.snapshot.queryParamMap,
  });
  private readonly activeLang = toSignal(this.transloco.langChanges$, {
    initialValue: this.transloco.getActiveLang(),
  });

  readonly filterTabs: { key: LearnedFilter }[] = [
    { key: 'ALL' },
    { key: 'LEARNING' },
    { key: 'REVIEWING' },
    { key: 'MASTERED' },
  ];

  readonly sortOptions = computed(() => {
    this.activeLang();
    return [
      {
        value: 'RECENT' as LearnedSort,
        label: this.transloco.translate('vocabNext.learned.sort.recent'),
      },
      {
        value: 'ALPHABETICAL' as LearnedSort,
        label: this.transloco.translate('vocabNext.learned.sort.alphabetical'),
      },
    ];
  });

  readonly words = signal<LearnedWordDto[]>([]);
  readonly filter = signal<LearnedFilter>('ALL');
  readonly sort = signal<LearnedSort>('RECENT');
  readonly page = signal(0);
  readonly totalPages = signal(1);
  readonly totalWords = signal(0);
  readonly hasNext = signal(false);
  readonly hasPrevious = signal(false);
  readonly loading = signal(true);
  readonly error = signal<VocabularyApiError | null>(null);

  constructor() {
    effect((onCleanup) => {
      this.identity.userId();
      const params = this.queryParams();
      untracked(() => {
        const status = params.get('status');
        const sort = params.get('sort');
        const page = Number(params.get('page') ?? 0);
        this.filter.set(
          this.filterTabs.some((tab) => tab.key === status) ? (status as LearnedFilter) : 'ALL',
        );
        this.sort.set(sort === 'ALPHABETICAL' ? sort : 'RECENT');
        this.page.set(Number.isSafeInteger(page) && page >= 0 ? page : 0);
        this.load();
      });
      onCleanup(() => this.request?.unsubscribe());
    });
  }

  load(): void {
    this.request?.unsubscribe();
    const version = ++this.requestVersion;
    const userId = this.identity.userId();
    this.words.set([]);
    this.totalWords.set(0);
    this.totalPages.set(1);
    this.hasNext.set(false);
    this.hasPrevious.set(false);
    this.error.set(null);
    if (!userId) {
      this.loading.set(false);
      return;
    }
    this.loading.set(true);
    this.request = this.api
      .learnedWords(this.filter(), this.sort(), this.page(), 20)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (res: PageDto<LearnedWordDto>) => {
          if (this.identity.userId() !== userId || version !== this.requestVersion) return;
          this.words.set(res.items);
          this.totalWords.set(res.totalElements);
          this.totalPages.set(Math.max(res.totalPages, 1));
          this.hasNext.set(res.hasNext);
          this.hasPrevious.set(res.hasPrevious);
          this.loading.set(false);
        },
        error: (err: VocabularyApiError) => {
          if (this.identity.userId() !== userId || version !== this.requestVersion) return;
          this.error.set(err);
          this.loading.set(false);
        },
      });
  }

  setFilter(status: LearnedFilter): void {
    this.filter.set(status);
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { status: status === 'ALL' ? null : status, page: 0 },
      queryParamsHandling: 'merge',
    });
  }

  setSort(sort: LearnedSort): void {
    this.sort.set(sort);
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { sort, page: 0 },
      queryParamsHandling: 'merge',
    });
  }

  setPage(page: number): void {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { page },
      queryParamsHandling: 'merge',
    });
  }

  playAudio(url: string | null): void {
    this.audio.play(safeMediaUrl(url));
  }

  statusBadgeClass(status: string): string {
    if (status === 'MASTERED') {
      return 'rounded-full px-2.5 py-0.5 text-xs font-semibold bg-[var(--color-success-100)] text-[var(--color-success-700)]';
    }
    if (status === 'REVIEWING') {
      return 'rounded-full px-2.5 py-0.5 text-xs font-semibold bg-[var(--color-info-100)] text-[var(--color-info-700)]';
    }
    return 'rounded-full px-2.5 py-0.5 text-xs font-semibold bg-[var(--color-warning-100)] text-[var(--color-warning-700)]';
  }
}
