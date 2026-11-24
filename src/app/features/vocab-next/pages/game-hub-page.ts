import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { TranslocoDirective } from '@jsverse/transloco';
import { ButtonModule } from 'primeng/button';
import { CardModule } from 'primeng/card';
import { TooltipModule } from 'primeng/tooltip';
import { NgSelectComponent } from '@ng-select/ng-select';
import { DropdownDefaultsDirective } from '../../../shared/directives/dropdown-defaults';
import { InputTextModule } from 'primeng/inputtext';
import { FormsModule } from '@angular/forms';
import { StrokeIcon } from '../../../shared/components/stroke-icon/stroke-icon';
import { LanguageSwitcherComponent } from '../../../shared/components/language-switcher/language-switcher';
import {
  Subject,
  catchError,
  debounceTime,
  distinctUntilChanged,
  map,
  merge,
  of,
  switchMap,
  tap,
} from 'rxjs';
import { VocabularyNextApi } from '../api/vocabulary-next.api';
import { visibleCatalogDescription } from '../catalog/catalog-copy';
import { ContentTopicFilter, parseTopicId } from '../components/content-topic-filter';
import { PaginationComponent } from '../../../shared/components/pagination/pagination';
import {
  CategoryDto,
  CollectionCardDto,
  PageDto,
  VocabularyApiError,
} from '../api/vocabulary-next.models';

/**
 * Top-level game area. Picks a published collection, then hands off to the
 * existing collection GamesPage so gameplay and query params stay unchanged.
 */
@Component({
  selector: 'app-game-hub',
  standalone: true,
  imports: [
    RouterLink,
    ReactiveFormsModule,
    LanguageSwitcherComponent,
    StrokeIcon,
    TranslocoDirective,
    ButtonModule,
    ContentTopicFilter,
    CardModule,
    TooltipModule,
    NgSelectComponent,
    DropdownDefaultsDirective,
    InputTextModule,
    FormsModule,
    PaginationComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './game-hub-page.html',
})
export class GameHubPage {
  private readonly api = inject(VocabularyNextApi);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  readonly keyword = new FormControl('', { nonNullable: true });
  readonly collections = signal<CollectionCardDto[]>([]);
  readonly categories = signal<CategoryDto[]>([]);
  readonly category = signal<string | null>(null);
  readonly page = signal(0);
  readonly pageSize = signal(12);
  readonly pageSizeOptions = [12, 24, 48] as const;
  readonly totalPages = signal(1);
  readonly totalElements = signal(0);
  readonly hasNext = signal(false);
  readonly hasPrevious = signal(false);
  readonly loading = signal(true);
  readonly error = signal<VocabularyApiError | null>(null);
  private readonly refresh$ = new Subject<void>();

  constructor() {
    this.route.queryParamMap.pipe(takeUntilDestroyed()).subscribe((params) => {
      this.keyword.setValue(params.get('keyword') ?? '', { emitEvent: false });
      this.category.set(params.get('category'));
      this.page.set(normalizeCatalogPage(params.get('page')));
      const size = Number(params.get('size') ?? 12);
      this.pageSize.set([12, 24, 48].includes(size) ? size : 12);
    });
    this.keyword.valueChanges
      .pipe(debounceTime(300), distinctUntilChanged(), takeUntilDestroyed())
      .subscribe((keyword) => {
        void this.router.navigate([], {
          relativeTo: this.route,
          queryParams: { keyword, page: 0 },
          queryParamsHandling: 'merge',
        });
      });
    merge(
      this.route.queryParamMap,
      this.refresh$.pipe(map(() => this.route.snapshot.queryParamMap)),
    )
      .pipe(
        tap(() => {
          this.loading.set(true);
          this.error.set(null);
        }),
        switchMap((params) => {
          const rawSize = Number(params.get('size') ?? 12);
          const size = [12, 24, 48].includes(rawSize) ? rawSize : 12;
          return this.api
            .collections(
              params.get('keyword') ?? '',
              params.get('category'),
              normalizeCatalogPage(params.get('page')),
              size,
              parseTopicId(params.get('topic')),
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
    this.api
      .categories(0, 24)
      .pipe(takeUntilDestroyed())
      .subscribe({
        next: (page) => this.categories.set(page.items),
        error: () => this.categories.set([]),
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
    this.totalPages.set(Math.max(page.totalPages, 1));
    this.totalElements.set(page.totalElements);
    this.hasNext.set(page.hasNext);
    this.hasPrevious.set(page.hasPrevious);
    this.loading.set(false);
    this.error.set(null);
  }
}

function normalizeCatalogPage(value: string | null): number {
  const page = Number(value ?? 0);
  return Number.isSafeInteger(page) && page >= 0 ? page : 0;
}

function isPage(
  value: PageDto<CollectionCardDto> | VocabularyApiError,
): value is PageDto<CollectionCardDto> {
  return Array.isArray((value as PageDto<CollectionCardDto>).items);
}
