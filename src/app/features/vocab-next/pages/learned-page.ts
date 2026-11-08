import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  OnInit,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { StrokeIcon } from '../../../shared/components/stroke-icon/stroke-icon';
import { TranslocoDirective } from '@jsverse/transloco';
import { VocabularyNextApi } from '../api/vocabulary-next.api';
import { LearnedWordDto, PageDto, VocabularyApiError } from '../api/vocabulary-next.models';
import { StudyAudio } from '../audio/study-audio';
import { safeMediaUrl } from '../audio/media-url';

export type LearnedFilter = 'ALL' | 'LEARNING' | 'REVIEWING' | 'MASTERED';
export type LearnedSort = 'RECENT' | 'ALPHABETICAL';

@Component({
  selector: 'app-vocab-learned',
  standalone: true,
  imports: [RouterLink, FormsModule, StrokeIcon, TranslocoDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="mx-auto max-w-5xl px-4 py-8" *transloco="let t">
      <header class="mb-6">
        <a class="text-sm text-[var(--color-brand-600)]" routerLink="/vocab">{{
          t('vocabNext.common.back')
        }}</a>
        <h1 class="mt-3 font-display text-3xl font-bold">{{ t('vocabNext.learned.title') }}</h1>
        <p class="mt-1 text-sm text-[var(--color-on-surface-muted)]">
          {{ t('vocabNext.learned.subtitle', { count: totalWords() }) }}
        </p>
      </header>

      <!-- FILTER TABS & SORT DROPDOWN -->
      <div class="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div
          class="flex flex-wrap gap-2"
          role="group"
          [attr.aria-label]="t('vocabNext.learned.statusLabel')"
        >
          @for (tab of filterTabs; track tab.key) {
            <button
              type="button"
              class="relative h-8 rounded-full px-4 text-xs font-semibold transition before:absolute before:-inset-2 before:content-['']"
              [class.bg-[var(--color-brand-500)]]="filter() === tab.key"
              [class.text-white]="filter() === tab.key"
              [class.border]="filter() !== tab.key"
              [class.border-[var(--color-outline)]]="filter() !== tab.key"
              [attr.aria-pressed]="filter() === tab.key"
              (click)="setFilter(tab.key)"
            >
              {{ t('vocabNext.learned.status.' + tab.key) }}
            </button>
          }
        </div>

        <div class="flex items-center gap-2">
          <label
            class="text-xs font-medium text-[var(--color-on-surface-muted)]"
            for="learned-sort"
          >
            {{ t('vocabNext.learned.sort.label') }}:
          </label>
          <select
            id="learned-sort"
            class="field-control w-auto px-2 text-xs font-medium"
            [ngModel]="sort()"
            (ngModelChange)="setSort($event)"
          >
            <option value="RECENT">{{ t('vocabNext.learned.sort.recent') }}</option>
            <option value="ALPHABETICAL">{{ t('vocabNext.learned.sort.alphabetical') }}</option>
          </select>
        </div>
      </div>

      <!-- WORD LIST / EMPTY STATE -->
      @if (loading()) {
        <p>{{ t('vocabNext.common.loading') }}...</p>
      } @else if (error()) {
        <div class="banner-error" role="alert">
          <p>{{ t('vocabNext.errors.generic') }}</p>
          <button type="button" class="btn-primary mt-3 min-h-11" (click)="load()">
            {{ t('vocabNext.player.retry') }}
          </button>
        </div>
      } @else if (words().length === 0) {
        <article class="app-card mx-auto max-w-md rounded-[12px] p-8 text-center">
          <app-stroke-icon name="book" iconClass="h-10 w-10 text-[var(--color-brand-600)]" />
          <h2 class="mt-4 font-display text-xl font-bold">
            {{ t('vocabNext.learned.empty.title') }}
          </h2>
          <p class="mt-2 text-sm text-[var(--color-on-surface-muted)]">
            {{ t('vocabNext.learned.empty.description') }}
          </p>
          <a class="btn-primary mt-6 inline-flex min-h-11 items-center" routerLink="/vocab">
            {{ t('vocabNext.learned.empty.cta') }}
          </a>
        </article>
      } @else {
        <div class="space-y-3">
          @for (item of words(); track item.progressId) {
            <article
              class="app-card flex flex-wrap items-center justify-between gap-4 rounded-[12px] p-4 transition hover:shadow-sm"
            >
              <div class="min-w-0 flex-1">
                <div class="flex items-center gap-3">
                  <h2 class="font-display text-lg font-bold">{{ item.word }}</h2>
                  @if (item.pronunciation) {
                    <span class="font-ipa text-sm text-[var(--color-on-surface-muted)]">{{
                      item.pronunciation
                    }}</span>
                  }
                  @if (item.partOfSpeech) {
                    <span
                      class="rounded bg-[var(--color-surface-container)] px-2 py-0.5 text-xs font-semibold lowercase text-[var(--color-on-surface-muted)]"
                    >
                      {{ item.partOfSpeech }}
                    </span>
                  }
                  <span
                    class="rounded-full px-2.5 py-0.5 text-xs font-semibold"
                    [class.bg-emerald-500/15]="item.status === 'MASTERED'"
                    [class.text-emerald-700]="item.status === 'MASTERED'"
                    [class.bg-blue-500/15]="item.status === 'REVIEWING'"
                    [class.text-blue-700]="item.status === 'REVIEWING'"
                    [class.bg-amber-500/15]="item.status === 'LEARNING'"
                    [class.text-amber-700]="item.status === 'LEARNING'"
                  >
                    {{ t('vocabNext.learned.status.' + item.status) }}
                  </span>
                </div>
                <p class="mt-1 text-sm font-medium">{{ item.meaning }}</p>
                <p class="mt-1 text-xs text-[var(--color-on-surface-muted)]">
                  {{ item.collectionName }} › {{ item.wordSetName }}
                </p>
              </div>

              <div class="flex items-center gap-3">
                @if (item.audioUrl) {
                  <button
                    type="button"
                    class="relative h-8 rounded-full border px-3 text-xs font-semibold before:absolute before:-inset-2 before:content-['']"
                    (click)="playAudio(item.audioUrl)"
                  >
                    🔊 {{ t('vocabNext.player.play') }}
                  </button>
                }
              </div>
            </article>
          }
        </div>

        <!-- PAGINATION -->
        <div class="mt-6 flex items-center justify-center gap-3">
          <button
            type="button"
            class="relative h-8 rounded border px-3 text-sm before:absolute before:-inset-2 before:content-['']"
            [disabled]="!hasPrevious()"
            (click)="setPage(page() - 1)"
          >
            {{ t('vocabNext.common.prev') }}
          </button>
          <span class="tabular-nums text-sm">{{ page() + 1 }} / {{ totalPages() }}</span>
          <button
            type="button"
            class="relative h-8 rounded border px-3 text-sm before:absolute before:-inset-2 before:content-['']"
            [disabled]="!hasNext()"
            (click)="setPage(page() + 1)"
          >
            {{ t('vocabNext.common.next') }}
          </button>
        </div>
      }
    </section>
  `,
})
export class LearnedPage implements OnInit {
  private readonly api = inject(VocabularyNextApi);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly audio = inject(StudyAudio);
  private readonly destroyRef = inject(DestroyRef);

  readonly filterTabs = [
    { key: 'ALL' },
    { key: 'LEARNING' },
    { key: 'REVIEWING' },
    { key: 'MASTERED' },
  ] as const;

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

  ngOnInit(): void {
    this.route.queryParamMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((params) => {
      const f = (params.get('status') as LearnedFilter) || 'ALL';
      const s = (params.get('sort') as LearnedSort) || 'RECENT';
      const p = Number(params.get('page') ?? 0);
      this.filter.set(f);
      this.sort.set(s);
      this.page.set(p);
      this.load();
    });
  }

  load(): void {
    this.loading.set(true);
    this.error.set(null);
    this.api
      .learnedWords(this.filter(), this.sort(), this.page(), 20)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (res: PageDto<LearnedWordDto>) => {
          this.words.set(res.items);
          this.totalWords.set(res.totalElements);
          this.totalPages.set(Math.max(res.totalPages, 1));
          this.hasNext.set(res.hasNext);
          this.hasPrevious.set(res.hasPrevious);
          this.loading.set(false);
        },
        error: (err: VocabularyApiError) => {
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
}
