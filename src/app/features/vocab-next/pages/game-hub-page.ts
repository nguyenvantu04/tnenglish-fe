import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { TranslocoDirective } from '@jsverse/transloco';
import { StrokeIcon } from '../../../shared/components/stroke-icon/stroke-icon';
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
  imports: [RouterLink, ReactiveFormsModule, StrokeIcon, TranslocoDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="mx-auto max-w-6xl px-4 py-7 sm:px-6 lg:px-8" *transloco="let t">
      <header class="mb-7 max-w-2xl">
        <p class="text-sm font-bold uppercase tracking-[0.14em] text-[var(--color-brand-600)]">
          {{ t('vocabNext.gameHub.eyebrow') }}
        </p>
        <h1
          class="mt-1 font-display text-3xl font-bold tracking-tight text-[var(--color-on-surface)] sm:text-4xl"
        >
          {{ t('vocabNext.gameHub.title') }}
        </h1>
        <p class="mt-2 text-sm leading-6 text-[var(--color-on-surface-muted)] sm:text-base">
          {{ t('vocabNext.gameHub.subtitle') }}
        </p>
      </header>

      <div class="mb-6 space-y-4">
        <label class="block">
          <span class="sr-only">{{ t('vocabNext.gameHub.search') }}</span>
          <span class="field flex min-h-11 items-center gap-2 px-4 py-2">
            <app-stroke-icon
              name="search"
              iconClass="h-4 w-4 text-[var(--color-on-surface-muted)]"
            />
            <input
              class="w-full border-none bg-transparent text-sm text-[var(--color-on-surface)] shadow-none outline-none"
              type="search"
              [formControl]="keyword"
              [attr.placeholder]="t('vocabNext.gameHub.searchPlaceholder')"
            />
          </span>
        </label>
        <div
          class="flex gap-2 overflow-x-auto pb-1"
          role="tablist"
          [attr.aria-label]="t('vocabNext.gameHub.categoryLabel')"
        >
          <button
            type="button"
            role="tab"
            class="relative h-8 shrink-0 rounded-[10px] px-4 text-sm font-semibold transition-colors before:absolute before:-inset-2 before:content-['']"
            [class.bg-[var(--color-brand-500)]]="category() === null"
            [class.text-white]="category() === null"
            [class.text-[var(--color-on-surface-muted)]]="category() !== null"
            [attr.aria-selected]="category() === null"
            (click)="setCategory(null)"
          >
            {{ t('vocabNext.hub.all') }}
          </button>
          @for (item of categories(); track item.id) {
            <button
              type="button"
              role="tab"
              class="relative h-8 shrink-0 rounded-[10px] px-4 text-sm font-semibold transition-colors before:absolute before:-inset-2 before:content-['']"
              [class.bg-[var(--color-brand-500)]]="category() === item.slug"
              [class.text-white]="category() === item.slug"
              [class.text-[var(--color-on-surface-muted)]]="category() !== item.slug"
              [attr.aria-selected]="category() === item.slug"
              (click)="setCategory(item.slug)"
            >
              {{ categoryName(item) }}
            </button>
          }
        </div>
      </div>

      @if (loading()) {
        <div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" aria-busy="true">
          @for (item of [1, 2, 3, 4, 5, 6]; track item) {
            <div
              class="overflow-hidden rounded-[12px] border border-[var(--color-outline)]/15 bg-[var(--color-surface-bright)]"
            >
              <div class="skeleton aspect-[16/8]"></div>
              <div class="space-y-3 p-5">
                <div class="skeleton h-5 w-2/3 rounded"></div>
                <div class="skeleton h-3 w-full rounded"></div>
              </div>
            </div>
          }
        </div>
      } @else if (error()) {
        <div class="banner-error" role="alert">
          <p>{{ t(errorKey()) }}</p>
          <button type="button" class="btn-primary mt-3 min-h-11" (click)="reload()">
            {{ t('vocabNext.player.retry') }}
          </button>
        </div>
      } @else if (collections().length === 0) {
        <div class="app-card flex flex-col items-center rounded-[12px] p-10 text-center">
          <app-stroke-icon name="gamepad" iconClass="h-10 w-10 text-[var(--color-brand-600)]" />
          <h2 class="mt-3 font-display text-xl text-[var(--color-on-surface)]">
            {{ t('vocabNext.gameHub.emptyTitle') }}
          </h2>
          <p class="mt-1 text-sm text-[var(--color-on-surface-muted)]">
            {{ t('vocabNext.gameHub.empty') }}
          </p>
        </div>
      } @else {
        <ul class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          @for (card of collections(); track card.id) {
            <li
              class="group overflow-hidden rounded-[12px] border border-[var(--color-outline)]/15 bg-[var(--color-surface-bright)] shadow-sm transition duration-200 motion-reduce:transition-none hover:-translate-y-0.5 hover:shadow-[var(--shadow-card-hover)] motion-reduce:hover:translate-y-0"
            >
              <a [routerLink]="['/vocab', card.slug, 'games']" class="block h-full">
                <div class="p-5">
                  <div class="flex items-start gap-3">
                    <span
                      class="grid h-9 w-9 shrink-0 place-items-center rounded-[10px] bg-[var(--color-brand-100)] text-[var(--color-brand-600)]"
                      aria-hidden="true"
                    >
                      <app-stroke-icon name="gamepad" iconClass="h-5 w-5" />
                    </span>
                    <div class="min-w-0">
                      <h2
                        class="line-clamp-2 font-display text-lg font-semibold leading-6 text-[var(--color-on-surface)] group-hover:text-[var(--color-brand-600)]"
                      >
                        {{ card.name }}
                      </h2>
                      <p
                        class="mt-1 line-clamp-2 min-h-10 text-sm leading-5 text-[var(--color-on-surface-muted)]"
                      >
                        {{ visibleDescription(card) || t('recommendations.vocabFallback') }}
                      </p>
                    </div>
                  </div>
                  <p class="mt-4 tabular-nums text-xs text-[var(--color-on-surface-muted)]">
                    {{ t('vocabNext.hub.unitCount', { count: card.wordSetCount }) }}
                    <span class="mx-1.5" aria-hidden="true">•</span>
                    {{ t('vocabNext.hub.wordCount', { count: card.totalWords }) }}
                  </p>
                  <span
                    class="mt-4 inline-flex min-h-10 items-center text-sm font-semibold text-[var(--color-brand-600)]"
                  >
                    {{ t('vocabNext.gameHub.play') }}
                  </span>
                </div>
              </a>
            </li>
          }
        </ul>
        @if (totalPages() > 1) {
          <nav
            class="mt-6 flex items-center justify-center gap-3"
            [attr.aria-label]="t('vocabNext.gameHub.pagination')"
          >
            <button
              type="button"
              class="relative h-8 rounded-lg border border-[var(--color-outline)]/25 px-3 text-sm before:absolute before:-inset-2 before:content-['']"
              [disabled]="!hasPrevious()"
              (click)="setPage(page() - 1)"
            >
              {{ t('vocabNext.common.prev') }}
            </button>
            <span class="tabular-nums text-sm text-[var(--color-on-surface-muted)]"
              >{{ page() + 1 }} / {{ totalPages() }}</span
            >
            <button
              type="button"
              class="relative h-8 rounded-lg border border-[var(--color-outline)]/25 px-3 text-sm before:absolute before:-inset-2 before:content-['']"
              [disabled]="!hasNext()"
              (click)="setPage(page() + 1)"
            >
              {{ t('vocabNext.common.next') }}
            </button>
          </nav>
        }
      }
    </section>
  `,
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
  readonly totalPages = signal(1);
  readonly hasNext = signal(false);
  readonly hasPrevious = signal(false);
  readonly loading = signal(true);
  readonly error = signal<VocabularyApiError | null>(null);
  private readonly refresh$ = new Subject<void>();

  constructor() {
    this.route.queryParamMap.pipe(takeUntilDestroyed()).subscribe((params) => {
      this.keyword.setValue(params.get('keyword') ?? '', { emitEvent: false });
      this.category.set(params.get('category'));
      this.page.set(Number(params.get('page') ?? 0) || 0);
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
        switchMap((params) =>
          this.api
            .collections(
              params.get('keyword') ?? '',
              params.get('category'),
              Number(params.get('page') ?? 0) || 0,
              12,
            )
            .pipe(catchError((error: VocabularyApiError) => of(error))),
        ),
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
