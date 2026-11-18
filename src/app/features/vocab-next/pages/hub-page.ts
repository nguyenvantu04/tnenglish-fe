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
  ProgressStatsDto,
  VocabularyApiError,
} from '../api/vocabulary-next.models';

@Component({
  selector: 'app-vocab-hub',
  standalone: true,
  imports: [RouterLink, ReactiveFormsModule, StrokeIcon, TranslocoDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="mx-auto max-w-6xl px-4 py-7 sm:px-6 lg:px-8" *transloco="let t">
      <header class="mb-7 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div class="max-w-2xl">
          <p class="text-sm font-bold uppercase tracking-[0.14em] text-[var(--color-brand-600)]">
            {{ t('vocabNext.hub.eyebrow') }}
          </p>
          <h1
            class="mt-1 font-display text-3xl font-bold tracking-tight text-[var(--color-on-surface)] sm:text-4xl"
          >
            {{ t('vocabNext.hub.title') }}
          </h1>
          <p class="mt-2 text-sm leading-6 text-[var(--color-on-surface-muted)] sm:text-base">
            {{ t('vocabNext.hub.subtitle') }}
          </p>
        </div>

      </header>

      @if (statsLoading()) {
        <p class="mb-6 text-sm text-[var(--color-on-surface-muted)]" role="status">{{ t('vocabNext.common.loading') }}</p>
      }
      @if (statsError(); as failure) {
        <div class="mb-6 rounded-xl border border-[var(--hairline)] bg-[var(--color-surface-bright)] p-4" role="status">
          @if (failure.status === 401) {
            <a class="inline-flex min-h-11 items-center text-sm font-semibold text-[var(--color-brand-600)]" routerLink="/auth" [queryParams]="{ next: '/vocab' }">{{ t('vocabNext.errors.login') }}</a>
          } @else {
            <p class="text-sm text-[var(--color-on-surface-muted)]">{{ t('vocabNext.hub.statsUnavailable') }}</p>
            <button type="button" class="mt-2 min-h-11 text-sm font-semibold text-[var(--color-brand-600)]" (click)="loadStats()">{{ t('vocabNext.player.retry') }}</button>
          }
        </div>
      }
      @if (stats(); as st) {
        @if (st.wordsLearned === 0 && st.dueToday === 0) {
          <article data-new-learner class="mb-6 rounded-xl border border-[var(--color-brand-200)] bg-[var(--color-brand-50)] p-5">
            <h2 class="font-display text-lg font-semibold text-[var(--color-on-surface)]">{{ t('vocabNext.hub.welcomeTitle') }}</h2>
            <p class="mt-2 text-sm leading-6 text-[var(--color-on-surface-muted)]">{{ t('vocabNext.hub.welcomeNote') }}</p>
          </article>
        } @else {
        <article
          class="mb-6 flex flex-col gap-4 rounded-xl border p-4 sm:flex-row sm:items-center sm:justify-between"
          [class.border-[var(--color-warning-200)]]="st.dueToday > 0"
          [class.bg-[var(--color-warning-50)]]="st.dueToday > 0"
          [class.border-[var(--color-success-200)]]="st.dueToday === 0"
          [class.bg-[var(--color-success-50)]]="st.dueToday === 0"
        >
          <div class="flex items-center gap-3">
            <span
              class="grid h-10 w-10 shrink-0 place-items-center rounded-full"
              [class.bg-[var(--color-warning-50)]]="st.dueToday > 0"
              [class.text-[var(--color-warning-700)]]="st.dueToday > 0"
              [class.bg-[var(--color-success-50)]]="st.dueToday === 0"
              [class.text-[var(--color-success-700)]]="st.dueToday === 0"
              aria-hidden="true"
              ><app-stroke-icon [name]="st.dueToday > 0 ? 'clock' : 'check'" iconClass="h-5 w-5"
            /></span>
            <div>
              <p class="font-semibold text-[var(--color-on-surface)]">
                {{
                  st.dueToday > 0
                    ? t('vocabNext.review.dueCount', { count: st.dueToday })
                    : t('vocabNext.review.allCaughtUp')
                }}
              </p>
              <p class="mt-0.5 text-sm text-[var(--color-on-surface-muted)]">
                {{
                  st.dueToday > 0
                    ? t('vocabNext.review.subtitle')
                    : t('vocabNext.review.allCaughtUpSubtitle')
                }}
              </p>
            </div>
          </div>
          @if (st.dueToday > 0) {
            <a
              class="btn-primary inline-flex min-h-10 items-center justify-center px-4 text-sm"
              routerLink="/vocab/review"
            >
              {{ t('vocabNext.review.startBtn') }}
            </a>
          }
        </article>

        }
        <div class="mb-7 grid gap-3 sm:grid-cols-3">
          <a
            class="app-card flex items-center gap-3 rounded-xl p-4"
            routerLink="/vocab/learned"
          >
            <span
              class="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[var(--color-brand-100)] text-[var(--color-brand-600)]"
              aria-hidden="true"
              ><app-stroke-icon name="book" iconClass="h-5 w-5"
            /></span>
            <div class="min-w-0">
              <p
                class="tabular-nums font-display text-2xl font-bold text-[var(--color-on-surface)]"
              >
                {{ st.wordsLearned }}
              </p>
              <p class="text-xs text-[var(--color-on-surface-muted)]">
                {{ t('vocabNext.hub.learned') }}
              </p>
            </div>
            <span class="ml-auto text-xs font-semibold text-[var(--color-brand-600)]">{{
              t('vocabNext.hub.viewAll')
            }}</span>
          </a>
          <article class="app-card flex items-center gap-3 rounded-xl p-4">
            <span
              class="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[var(--color-warning-50)] text-[var(--color-warning-700)]"
              aria-hidden="true"
              ><app-stroke-icon name="clock" iconClass="h-5 w-5"
            /></span>
            <div>
              <p
                class="tabular-nums font-display text-2xl font-bold text-[var(--color-on-surface)]"
              >
                {{ st.dueToday }}
              </p>
              <p class="text-xs text-[var(--color-on-surface-muted)]">
                {{ t('vocabNext.review.title') }}
              </p>
            </div>
          </article>
          <article class="app-card flex items-center gap-3 rounded-xl p-4">
            <span
              class="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[var(--color-success-50)] text-[var(--color-success-700)]"
              aria-hidden="true"
              ><app-stroke-icon name="award" iconClass="h-5 w-5"
            /></span>
            <div>
              <p
                class="tabular-nums font-display text-2xl font-bold text-[var(--color-on-surface)]"
              >
                {{ st.mastered }}
              </p>
              <p class="text-xs text-[var(--color-on-surface-muted)]">
                {{ t('vocabNext.learned.status.MASTERED') }}
              </p>
            </div>
          </article>
        </div>
      }

      <div class="mb-6 flex flex-col gap-4">
        <form (submit)="$event.preventDefault()" class="max-w-lg">
          <label
            class="mb-1.5 block text-sm font-medium text-[var(--color-on-surface)]"
            for="vocab-search"
          >
            {{ t('vocabNext.hub.search') }}
          </label>
          <div class="field flex min-h-11 items-center gap-2 px-4">
            <app-stroke-icon
              name="search"
              iconClass="h-4 w-4 text-[var(--color-on-surface-muted)]"
            />
            <input
              id="vocab-search"
              class="w-full border-none bg-transparent text-sm shadow-none outline-none"
              [formControl]="keyword"
              [placeholder]="t('vocabNext.hub.searchPlaceholder')"
            />
          </div>
        </form>

        <div
          class="scrollbar-none flex gap-1 overflow-x-auto overflow-y-hidden overscroll-x-contain rounded-xl bg-[var(--color-surface-container)]/70 p-1"
          role="tablist"
          [attr.aria-label]="t('vocabNext.hub.categoryLabel')"
        >
          <button
            type="button"
            role="tab"
            class="relative h-8 shrink-0 rounded-xl px-4 text-sm font-semibold transition-colors before:absolute before:-inset-2 before:content-['']"
            [class.bg-[var(--color-brand-500)]]="!category()"
            [class.text-white]="!category()"
            [class.text-[var(--color-on-surface-muted)]]="category()"
            [attr.aria-selected]="!category()"
            (click)="setCategory(null)"
          >
            {{ t('vocabNext.hub.all') }}
          </button>
          @for (item of categories(); track item.id) {
            <button
              type="button"
              role="tab"
              class="relative h-8 shrink-0 rounded-xl px-4 text-sm font-semibold transition-colors before:absolute before:-inset-2 before:content-['']"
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
        <div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" aria-label="Loading">
          @for (item of [1, 2, 3, 4, 5, 6]; track item) {
            <div
              class="overflow-hidden rounded-xl border border-[var(--color-outline)]/15 bg-[var(--color-surface-bright)]"
            >
              <div class="skeleton aspect-[16/8]"></div>
              <div class="space-y-3 p-5">
                <div class="skeleton h-5 w-2/3 rounded"></div>
                <div class="skeleton h-3 w-full rounded"></div>
                <div class="skeleton h-2 w-full rounded"></div>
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
        <div class="app-card flex flex-col items-center rounded-xl p-10 text-center">
          <app-stroke-icon name="book" iconClass="h-10 w-10 text-[var(--color-brand-600)]" />
          <h2 class="mt-3 font-display text-xl text-[var(--color-on-surface)]">
            {{ t('vocabNext.hub.emptyTitle') }}
          </h2>
          <p class="mt-1 text-sm text-[var(--color-on-surface-muted)]">
            {{ t('vocabNext.hub.empty') }}
          </p>
        </div>
      } @else {
        <ul class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          @for (card of collections(); track card.id) {
            <li
              class="group overflow-hidden rounded-xl border border-[var(--color-outline)]/15 bg-[var(--color-surface-bright)] shadow-sm transition hover:-translate-y-0.5 hover:shadow-[var(--shadow-card-hover)]"
            >
              <a [routerLink]="['/vocab', card.slug]" class="block h-full">
                <div
                  class="relative aspect-[16/8] overflow-hidden bg-[var(--color-surface-container)]"
                >
                  @if (card.thumbnailUrl) {
                    <img
                      [src]="card.thumbnailUrl"
                      [alt]="card.name"
                      class="h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.02]"
                    />
                  } @else {
                    <div
                      class="absolute inset-0 bg-gradient-to-br from-[var(--color-brand-100)] via-[var(--color-surface-container)] to-[var(--color-surface-bright)]"
                    ></div>
                    <div class="absolute inset-0 flex items-center justify-center">
                      <span
                        class="grid h-16 min-w-16 place-items-center rounded-2xl bg-[var(--color-surface-bright)]/80 px-3 font-display text-2xl font-bold text-[var(--color-brand-600)] shadow-sm"
                        aria-hidden="true"
                        >{{ card.level || 'Aa' }}</span
                      >
                    </div>
                  }
                  <span
                    class="absolute right-3 top-3 rounded-full px-2.5 py-1 text-2xs font-bold"
                    [class.bg-[var(--color-premium-dark)]]="card.plan === 'PREMIUM'"
                    [class.text-[var(--color-gold-400)]]="card.plan === 'PREMIUM'"
                    [class.bg-[var(--color-surface-bright)]]="card.plan !== 'PREMIUM'"
                    [class.text-[var(--color-brand-600)]]="card.plan !== 'PREMIUM'"
                  >
                    {{
                      card.plan === 'PREMIUM' ? t('vocabNext.collection.premium') : t('home.free')
                    }}
                  </span>
                </div>
                <div class="p-5">
                  <div class="flex items-start gap-3">
                    <span
                      class="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-[var(--color-brand-100)] text-[var(--color-brand-600)]"
                      aria-hidden="true"
                      ><app-stroke-icon name="book" iconClass="h-5 w-5"
                    /></span>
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
                    <span class="mx-1.5">•</span>
                    {{ t('vocabNext.hub.wordCount', { count: card.totalWords }) }}
                  </p>
                  <p class="mt-4 text-sm font-semibold text-[var(--color-brand-600)]">{{ t('vocabNext.hub.exploreCollection') }} <span aria-hidden="true">→</span></p>
                </div>
              </a>
            </li>
          }
        </ul>
        @if (totalPages() > 1) {
          <nav
            class="mt-6 flex items-center justify-center gap-3"
            [attr.aria-label]="t('vocabNext.hub.pagination')"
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
export class HubPage {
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
  readonly stats = signal<ProgressStatsDto | null>(null);
  readonly statsLoading = signal(false);
  readonly statsError = signal<VocabularyApiError | null>(null);
  private readonly refresh$ = new Subject<void>();

  constructor() {
    this.route.queryParamMap.pipe(takeUntilDestroyed()).subscribe((params) => {
      this.keyword.setValue(params.get('keyword') ?? '', { emitEvent: false });
      this.category.set(params.get('category'));
      this.page.set(Number(params.get('page') ?? 0));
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
          this.collections.set([]);
        }),
        switchMap((params) =>
          this.api
            .collections(
              params.get('keyword') ?? '',
              params.get('category'),
              Number(params.get('page') ?? 0),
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
    this.loadStats();
  }

  loadStats(): void {
    if (this.statsLoading()) return;
    this.statsLoading.set(true);
    this.statsError.set(null);
    this.api.progressStats().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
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
