import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { LearnerHeader } from '../../../shared/components/learner-header/learner-header';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, FormsModule, ReactiveFormsModule } from '@angular/forms';
import { NgSelectComponent } from '@ng-select/ng-select';
import { DropdownDefaultsDirective } from '../../../shared/directives/dropdown-defaults';
import { PaginationComponent } from '../../../shared/components/pagination/pagination';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { TranslocoDirective } from '@jsverse/transloco';
import { StrokeIcon } from '../../../shared/components/stroke-icon/stroke-icon';
import {
  Subject,
  catchError,
  debounceTime,
  distinctUntilChanged,
  EMPTY,
  expand,
  reduce,
  map,
  merge,
  of,
  switchMap,
  tap,
} from 'rxjs';
import { VocabularyNextApi } from '../api/vocabulary-next.api';
import {
  ClassificationApi,
  ClassificationMetadata,
} from '../../../core/services/classification.api';
import {
  CEFR_CODES,
  contentLevelLabelKey,
  isCefrLevel,
} from '../../../core/models/content-level.model';
import { visibleCatalogDescription } from '../catalog/catalog-copy';
import { ContentTopicFilter, parseTopicId } from '../components/content-topic-filter';
import { StudySessionDialog } from '../components/study-session-dialog';
import {
  CategoryDto,
  CollectionCardDto,
  PageDto,
  ProgressStatsDto,
  VocabularyApiError,
} from '../api/vocabulary-next.models';

@Component({
  selector: 'app-vocab-hub',
  standalone: true,
  imports: [
    LearnerHeader,
    RouterLink,
    FormsModule,
    ReactiveFormsModule,
    NgSelectComponent,
    DropdownDefaultsDirective,
    StrokeIcon,
    TranslocoDirective,
    ContentTopicFilter,
    StudySessionDialog,
    PaginationComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './hub-page.html',
})
export class HubPage {
  private readonly api = inject(VocabularyNextApi);
  private readonly classificationApi = inject(ClassificationApi);
  readonly classification = signal<ClassificationMetadata | null>(null);
  readonly classificationLoading = signal(false);
  readonly classificationFailed = signal(false);
  readonly goal = signal<string | null>(null);
  readonly mobileFiltersOpen = signal(false);
  readonly contentLevelLabelKey = contentLevelLabelKey;
  readonly isCefrLevel = isCefrLevel;
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  readonly reviewOpen = signal(false);
  readonly reviewRequestedLimit = signal<number | null>(null);
  readonly reviewTrigger = viewChild<ElementRef<HTMLButtonElement>>('reviewTrigger');
  readonly reviewFallback = viewChild<ElementRef<HTMLHeadingElement>>('reviewFallback');
  readonly brokenImages = signal<Set<number>>(new Set());
  imageFailed(id: number): void {
    this.brokenImages.update((ids) => new Set([...ids, id]));
  }
  readonly keyword = new FormControl('', { nonNullable: true });
  readonly collections = signal<CollectionCardDto[]>([]);
  readonly categories = signal<CategoryDto[]>([]);
  readonly category = signal<string | null>(null);
  readonly level = signal<string | null>(null);
  readonly topic = signal<number | null>(null);
  readonly levels = [...CEFR_CODES];
  readonly categoriesLoading = signal(false);
  readonly categoriesFailed = signal(false);
  readonly page = signal(0);
  readonly pageSize = signal(12);
  readonly pageSizeOptions = [12, 24, 48] as const;
  readonly totalPages = signal(1);
  readonly totalItems = signal(0);
  readonly hasNext = signal(false);
  readonly hasPrevious = signal(false);
  readonly loading = signal(true);
  readonly error = signal<VocabularyApiError | null>(null);
  readonly stats = signal<ProgressStatsDto | null>(null);
  readonly statsLoading = signal(false);
  readonly statsError = signal<VocabularyApiError | null>(null);
  private readonly refresh$ = new Subject<void>();

  constructor() {
    this.route.queryParamMap.pipe(takeUntilDestroyed()).subscribe((params) => {
      this.keyword.setValue(params.get('keyword') ?? '', { emitEvent: false });
      this.category.set(params.get('category'));
      this.level.set(params.get('level'));
      this.goal.set(params.get('goal'));
      this.topic.set(parseTopicId(params.get('topic')));
      this.page.set(Number(params.get('page') ?? 0));
      const size = Number(params.get('size') ?? 12);
      this.pageSize.set([12, 24, 48].includes(size) ? size : 12);
      if (params.get('review') === '1') {
        const rawLimit = Number(params.get('limit'));
        const limit = Number.isSafeInteger(rawLimit) && rawLimit > 0 ? rawLimit : null;
        this.reviewRequestedLimit.set(limit);
        this.reviewOpen.set(true);
        // Saved review links open the same modal; remove only the one-shot marker.
        void this.router.navigate([], {
          relativeTo: this.route,
          queryParams: { review: null, limit: null },
          queryParamsHandling: 'merge',
          replaceUrl: true,
        });
      }
    });
    this.keyword.valueChanges
      .pipe(debounceTime(300), distinctUntilChanged(), takeUntilDestroyed())
      .subscribe((keyword) => {
        void this.router.navigate([], {
          relativeTo: this.route,
          queryParams: { keyword: keyword.trim() || null, page: 0 },
          queryParamsHandling: 'merge',
        });
      });
    merge(
      this.route.queryParamMap.pipe(
        // Opening a legacy review link must not reload the catalog or reset its scroll.
        distinctUntilChanged((previous, current) =>
          ['keyword', 'category', 'level', 'topic', 'goal', 'page', 'size'].every(
            (key) => previous.get(key) === current.get(key),
          ),
        ),
      ),
      this.refresh$.pipe(map(() => this.route.snapshot.queryParamMap)),
    )
      .pipe(
        tap(() => {
          this.loading.set(true);
          this.error.set(null);
          this.collections.set([]);
        }),
        switchMap((params) => {
          const rawSize = Number(params.get('size') ?? 12);
          const size = [12, 24, 48].includes(rawSize) ? rawSize : 12;
          return this.api
            .collections(
              params.get('keyword') ?? '',
              params.get('category'),
              Number(params.get('page') ?? 0),
              size,
              parseTopicId(params.get('topic')),
              params.get('level'),
              params.get('goal'),
            )
            .pipe(catchError((error: VocabularyApiError) => of(error)));
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((result) => {
        if (isPage(result)) this.applyPage(result);
        else {
          this.collections.set([]);
          this.error.set(result);
          this.loading.set(false);
        }
      });
    this.loadCategories();
    this.loadStats();
    this.loadClassification();
  }

  loadClassification(): void {
    if (this.classificationLoading()) return;
    this.classificationLoading.set(true);
    this.classificationFailed.set(false);
    this.classificationApi
      .metadata('vocabulary')
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (metadata) => {
          this.classification.set(metadata);
          this.classificationLoading.set(false);
        },
        error: () => {
          this.classificationFailed.set(true);
          this.classificationLoading.set(false);
        },
      });
  }

  onReviewClosed(): void {
    this.reviewOpen.set(false);
    this.reviewRequestedLimit.set(null);
  }

  loadCategories(): void {
    if (this.categoriesLoading()) return;
    this.categoriesLoading.set(true);
    this.categoriesFailed.set(false);
    this.api
      .categories(0, 50)
      .pipe(
        expand((page) => (page.hasNext ? this.api.categories(page.page + 1, 50) : EMPTY)),
        reduce((items, page) => [...items, ...page.items], [] as CategoryDto[]),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (items) => {
          this.categories.set(items);
          this.categoriesLoading.set(false);
        },
        error: () => {
          this.categoriesFailed.set(true);
          this.categoriesLoading.set(false);
        },
      });
  }

  hasFilters(): boolean {
    return !!(
      this.keyword.value.trim() ||
      this.category() ||
      this.level() ||
      this.topic() ||
      this.goal()
    );
  }
  activeDropdownFilterCount(): number {
    return [this.level(), this.goal(), this.topic(), this.category()].filter((v) => v !== null)
      .length;
  }
  toggleMobileFilters(): void {
    this.mobileFiltersOpen.update((open) => !open);
  }
  clearKeyword(): void {
    this.keyword.setValue('', { emitEvent: false });
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { keyword: null, page: 0 },
      queryParamsHandling: 'merge',
    });
  }
  browseContext() {
    return {
      keyword: this.keyword.value || null,
      category: this.category(),
      level: this.level(),
      topic: this.topic(),
      goal: this.goal(),
      browsePage: this.page(),
    };
  }
  clearFilters(): void {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { keyword: null, category: null, level: null, topic: null, goal: null, page: 0 },
      queryParamsHandling: 'merge',
    });
  }
  goalCodes(id: number): string[] {
    return (
      this.classification()?.assignments.find((item) => item.contentId === String(id))?.goalCodes ??
      []
    );
  }
  setGoal(goal: string | null): void {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { goal, page: 0 },
      queryParamsHandling: 'merge',
    });
  }
  setLevel(level: string | null): void {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { level, page: 0 },
      queryParamsHandling: 'merge',
    });
  }

  loadStats(): void {
    if (this.statsLoading()) return;
    this.statsLoading.set(true);
    this.statsError.set(null);
    this.api
      .progressStats()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (stats) => {
          this.stats.set(stats);
          this.statsLoading.set(false);
        },
        error: (error: VocabularyApiError) => {
          this.stats.set(null);
          this.statsError.set(error);
          this.statsLoading.set(false);
        },
      });
  }

  visibleDescription(card: CollectionCardDto): string | null {
    return visibleCatalogDescription(card.description, card.totalWords);
  }
  categoryName(item: CategoryDto): string {
    return item.name.replace(/^Từ vựng\s+/i, '');
  }

  setCategory(slug: string | null): void {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { category: slug, page: 0 },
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

  setPageSize(size: number): void {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { size, page: 0 },
      queryParamsHandling: 'merge',
    });
  }

  reload(): void {
    this.refresh$.next();
  }

  errorKey(): string {
    const status = this.error()?.status;
    if (status === 401) return 'vocabNext.errors.login';
    if (status === 403) return 'vocabNext.errors.premium';
    if (status === 429) return 'vocabNext.errors.rateLimit';
    if (status === 503) return 'vocabNext.errors.dependency';
    return 'vocabNext.errors.generic';
  }

  private applyPage(page: PageDto<CollectionCardDto>): void {
    this.collections.set(page.items);
    this.totalItems.set(page.totalElements);
    this.totalPages.set(Math.max(page.totalPages, 1));
    this.hasNext.set(page.hasNext);
    this.hasPrevious.set(page.hasPrevious);
    this.loading.set(false);
    this.error.set(null);
  }
}

function isPage(
  value: PageDto<CollectionCardDto> | VocabularyApiError,
): value is PageDto<CollectionCardDto> {
  return Array.isArray((value as PageDto<CollectionCardDto>).items);
}
