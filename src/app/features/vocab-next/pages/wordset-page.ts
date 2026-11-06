import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  OnDestroy,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { TranslocoDirective } from '@jsverse/transloco';
import { toObservable } from '@angular/core/rxjs-interop';
import { Subject, catchError, combineLatest, forkJoin, map, merge, of, switchMap, tap } from 'rxjs';
import { StudyIdentity } from '../auth/study-identity';
import { VocabularyNextApi } from '../api/vocabulary-next.api';
import { VocabularyApiError, WordDto, WordSetDto } from '../api/vocabulary-next.models';
import { StudyAudio } from '../audio/study-audio';
import { safeMediaUrl } from '../audio/media-url';

@Component({
  selector: 'app-vocab-wordset',
  standalone: true,
  imports: [RouterLink, TranslocoDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="mx-auto max-w-6xl px-4 py-8" *transloco="let t">
      <a
        class="inline-flex min-h-8 items-center gap-2 text-sm text-[var(--color-on-surface-muted)] hover:text-[var(--color-brand-600)]"
        [routerLink]="['/vocab', slug()]"
      >
        <span aria-hidden="true">←</span>{{ t('vocabNext.wordset.backToCollection') }}
      </a>
      @if (loading()) {
        <p class="mt-4">{{ t('vocabNext.common.loading') }}</p>
      } @else if (error()) {
        <div class="banner-error mt-4" role="alert">
          <p>
            {{
              t(
                error()?.status === 404
                  ? 'vocabNext.errors.notFound'
                  : error()?.status === 401
                    ? 'vocabNext.errors.login'
                    : 'vocabNext.errors.generic'
              )
            }}
          </p>
          <button type="button" class="btn-primary mt-3 min-h-11" (click)="reload()">
            {{ t('vocabNext.player.retry') }}
          </button>
        </div>
      } @else {
        @if (set(); as current) {
          <header class="mt-5 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div class="flex gap-3">
              <span
                class="grid h-12 w-12 shrink-0 place-items-center rounded-[12px] bg-[var(--color-brand-100)] text-xl text-[var(--color-brand-600)]"
                aria-hidden="true"
                >▣</span
              >
              <div>
                <h1
                  class="font-display text-3xl font-bold tracking-tight text-[var(--color-on-surface)]"
                >
                  {{ current.name }}
                </h1>
                <p class="mt-1 tabular-nums text-sm text-[var(--color-on-surface-muted)]">
                  {{ t('vocabNext.hub.wordCount', { count: current.wordCount }) }}
                </p>
              </div>
            </div>
            <a
              class="btn-primary inline-flex min-h-11 items-center justify-center gap-2"
              [routerLink]="['/vocab', slug(), current.id, 'setup']"
              ><span aria-hidden="true">▷</span>{{ t('vocabNext.wordset.startPractice') }}</a
            >
          </header>
          <article class="app-card mt-5 rounded-[12px] p-4">
            <div class="grid gap-3 sm:grid-cols-3">
              <div>
                <p class="tabular-nums font-display text-xl font-bold text-emerald-700">0</p>
                <p class="text-xs text-[var(--color-on-surface-muted)]">
                  {{ t('vocabNext.collection.mastered') }}
                </p>
              </div>
              <div>
                <p class="tabular-nums font-display text-xl font-bold text-blue-700">0</p>
                <p class="text-xs text-[var(--color-on-surface-muted)]">
                  {{ t('vocabNext.collection.learning') }}
                </p>
              </div>
              <div>
                <p
                  class="tabular-nums font-display text-xl font-bold text-[var(--color-brand-600)]"
                >
                  {{ current.wordCount }}
                </p>
                <p class="text-xs text-[var(--color-on-surface-muted)]">
                  {{ t('vocabNext.collection.newWords') }}
                </p>
              </div>
            </div>
            <div
              class="mt-3 h-1.5 overflow-hidden rounded-full bg-[var(--color-surface-container)]"
            >
              <span class="block h-full w-0 bg-[var(--color-brand-500)]"></span>
            </div>
          </article>
          <div class="mt-4 flex flex-wrap gap-2">
            <a
              class="inline-flex min-h-10 items-center rounded-[12px] border border-[var(--color-outline)]/25 px-4 text-sm font-semibold hover:border-[var(--color-brand-300)] hover:text-[var(--color-brand-600)]"
              [routerLink]="['/vocab', slug(), current.id, 'games']"
              >🎮 {{ t('vocabNext.games.title') }}</a
            >
            <a
              class="inline-flex min-h-10 items-center rounded-[12px] border border-[var(--color-outline)]/25 px-4 text-sm font-semibold hover:border-[var(--color-brand-300)] hover:text-[var(--color-brand-600)]"
              [routerLink]="['/vocab', slug(), current.id, 'reading']"
              >📖 {{ t('vocabNext.reading.title') }}</a
            >
          </div>
        }
        <div
          class="mt-4 flex gap-2"
          role="tablist"
          [attr.aria-label]="t('vocabNext.wordset.viewLabel')"
          (keydown)="onViewKeydown($event)"
        >
          <button
            id="wordset-view-card-tab"
            type="button"
            role="tab"
            class="relative h-8 px-3 before:absolute before:-inset-2 before:content-['']"
            [class.bg-[var(--color-brand-500)]]="view() === 'card'"
            [class.text-white]="view() === 'card'"
            [attr.aria-selected]="view() === 'card'"
            aria-controls="wordset-view-card-panel"
            [attr.tabindex]="view() === 'card' ? 0 : -1"
            (click)="setView('card')"
          >
            {{ t('vocabNext.wordset.cards') }}
          </button>
          <button
            id="wordset-view-table-tab"
            type="button"
            role="tab"
            class="relative h-8 px-3 before:absolute before:-inset-2 before:content-['']"
            [class.bg-[var(--color-brand-500)]]="view() === 'table'"
            [class.text-white]="view() === 'table'"
            [attr.aria-selected]="view() === 'table'"
            aria-controls="wordset-view-table-panel"
            [attr.tabindex]="view() === 'table' ? 0 : -1"
            (click)="setView('table')"
          >
            {{ t('vocabNext.wordset.table') }}
          </button>
        </div>
        @if (view() === 'card') {
          <div
            id="wordset-view-card-panel"
            class="mt-4 grid gap-3 md:grid-cols-2"
            role="tabpanel"
            aria-labelledby="wordset-view-card-tab"
            tabindex="0"
          >
            @for (word of words(); track word.id) {
              <article class="app-card overflow-hidden rounded-[12px]">
                @if (word.imageUrl) {
                  <div
                    class="flex h-40 w-full items-center justify-center overflow-hidden bg-[var(--color-surface-container)]"
                  >
                    <img
                      [src]="word.imageUrl"
                      [alt]="word.word"
                      class="max-h-36 max-w-full object-contain"
                      loading="lazy"
                    />
                  </div>
                }
                <div class="p-4">
                  <div class="flex items-start justify-between gap-3">
                    <div>
                      <h2 class="font-display text-xl font-semibold text-[var(--color-on-surface)]">
                        {{ word.word }}
                      </h2>
                      <p class="font-ipa text-sm text-[var(--color-brand-600)]">
                        {{ word.pronunciation }}
                      </p>
                    </div>
                    @if (word.partOfSpeech) {
                      <span
                        class="rounded-full bg-[var(--color-surface-container)] px-2.5 py-1 text-[11px] font-semibold text-[var(--color-on-surface-muted)]"
                        >{{ word.partOfSpeech }}</span
                      >
                    }
                  </div>
                  <p class="mt-3 font-medium text-[var(--color-on-surface)]">{{ word.meaning }}</p>
                  @if (word.definitionEn) {
                    <p class="mt-1 text-sm text-[var(--color-on-surface-muted)]">
                      {{ word.definitionEn }}
                    </p>
                  }
                  @if (word.exampleSentence) {
                    <p
                      class="mt-3 border-l-2 border-[var(--color-brand-200)] pl-3 text-sm italic text-[var(--color-on-surface-muted)]"
                    >
                      {{ word.exampleSentence }}
                    </p>
                  }
                  <div class="mt-3 flex gap-2">
                    @if (accent(word, 'us')) {
                      <button
                        type="button"
                        class="relative h-8 rounded-lg bg-[var(--color-surface-container)] px-3 text-sm before:absolute before:-inset-2 before:content-['']"
                        (click)="play(word, 'us')"
                      >
                        US
                      </button>
                    }
                    @if (accent(word, 'uk')) {
                      <button
                        type="button"
                        class="relative h-8 rounded-lg bg-[var(--color-surface-container)] px-3 text-sm before:absolute before:-inset-2 before:content-['']"
                        (click)="play(word, 'uk')"
                      >
                        UK
                      </button>
                    }
                    @if (!accent(word, 'us') && !accent(word, 'uk') && safe(word.audioUrl)) {
                      <button
                        type="button"
                        class="relative h-8 rounded-lg bg-[var(--color-surface-container)] px-3 text-sm before:absolute before:-inset-2 before:content-['']"
                        (click)="play(word, 'main')"
                      >
                        {{ t('vocabNext.player.play') }}
                      </button>
                    }
                  </div>
                </div>
              </article>
            }
          </div>
        } @else {
          <div
            id="wordset-view-table-panel"
            class="mt-4 overflow-x-auto"
            role="tabpanel"
            aria-labelledby="wordset-view-table-tab"
            tabindex="0"
          >
            <table class="min-w-full text-sm">
              <thead>
                <tr>
                  <th>{{ t('vocabNext.wordset.word') }}</th>
                  <th>{{ t('vocabNext.wordset.ipa') }}</th>
                  <th>{{ t('vocabNext.wordset.meaning') }}</th>
                </tr>
              </thead>
              <tbody>
                @for (word of words(); track word.id) {
                  <tr>
                    <td>{{ word.word }}</td>
                    <td class="font-ipa">{{ word.pronunciation }}</td>
                    <td>{{ word.meaning }}</td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        }
        @if (words().length === 0) {
          <p class="mt-4">{{ t('vocabNext.wordset.empty') }}</p>
        }
        <div class="mt-4 flex gap-2">
          <button
            type="button"
            class="relative h-8 px-3 before:absolute before:-inset-2 before:content-['']"
            [disabled]="!hasPrevious()"
            (click)="setPage(page() - 1)"
          >
            {{ t('vocabNext.common.prev') }}
          </button>
          <button
            type="button"
            class="relative h-8 px-3 before:absolute before:-inset-2 before:content-['']"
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
export class WordsetPage implements OnDestroy {
  private readonly api = inject(VocabularyNextApi);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly audio = inject(StudyAudio);
  readonly slug = signal('');
  readonly set = signal<WordSetDto | null>(null);
  readonly words = signal<WordDto[]>([]);
  readonly view = signal<'card' | 'table'>('card');
  readonly page = signal(0);
  readonly hasNext = signal(false);
  readonly hasPrevious = signal(false);
  readonly loading = signal(true);
  readonly error = signal<VocabularyApiError | null>(null);
  private readonly identity = inject(StudyIdentity);
  private readonly refresh$ = new Subject<void>();

  constructor() {
    merge(
      combineLatest([
        this.route.paramMap,
        this.route.queryParamMap,
        toObservable(this.identity.userId),
      ]),
      this.refresh$.pipe(
        map(
          () =>
            [
              this.route.snapshot.paramMap,
              this.route.snapshot.queryParamMap,
              this.identity.userId(),
            ] as const,
        ),
      ),
    )
      .pipe(
        tap(() => {
          this.loading.set(true);
          this.error.set(null);
          this.words.set([]);
          this.audio.stop();
        }),
        switchMap(([params, query, userId]) => {
          this.slug.set(params.get('slug') ?? '');
          if (!userId) {
            this.set.set(null);
            return of({
              ok: false as const,
              error: { status: 401, domainCode: 'AUTH_REQUIRED', message: '' },
            });
          }
          const id = Number(params.get('wordSetId'));
          this.view.set(query.get('view') === 'table' ? 'table' : 'card');
          return forkJoin({
            set: this.api.wordSet(id),
            words: this.api.words(id, Number(query.get('page') ?? 0), 20),
          }).pipe(
            map((data) => ({ ok: true as const, data })),
            catchError((error: VocabularyApiError) => of({ ok: false as const, error })),
          );
        }),
        takeUntilDestroyed(inject(DestroyRef)),
      )
      .subscribe((result) => {
        if (!result.ok) {
          this.set.set(null);
          this.words.set([]);
          this.error.set(result.error);
          this.loading.set(false);
          return;
        }
        this.set.set(result.data.set);
        this.words.set(result.data.words.items);
        this.page.set(result.data.words.page);
        this.hasNext.set(result.data.words.hasNext);
        this.hasPrevious.set(result.data.words.hasPrevious);
        this.loading.set(false);
        this.error.set(null);
      });
  }

  ngOnDestroy(): void {
    this.audio.stop();
    this.words.set([]);
  }

  reload(): void {
    this.refresh$.next();
  }

  setPage(page: number): void {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { page },
      queryParamsHandling: 'merge',
    });
  }

  onViewKeydown(event: KeyboardEvent): void {
    if (
      event.key !== 'ArrowLeft' &&
      event.key !== 'ArrowRight' &&
      event.key !== 'Home' &&
      event.key !== 'End'
    ) {
      return;
    }
    event.preventDefault();
    const nextView = event.key === 'ArrowLeft' || event.key === 'Home' ? 'card' : 'table';
    this.setView(nextView);
    document.getElementById(`wordset-view-${nextView}-tab`)?.focus();
  }

  setView(view: 'card' | 'table'): void {
    this.view.set(view);
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { view },
      queryParamsHandling: 'merge',
    });
  }

  accent(word: WordDto, kind: 'us' | 'uk'): string | null {
    return safeMediaUrl(kind === 'us' ? word.audioUsUrl : word.audioUkUrl);
  }

  safe(value: string | null): string | null {
    return safeMediaUrl(value);
  }

  play(word: WordDto, kind: 'us' | 'uk' | 'main'): void {
    const url = kind === 'main' ? this.safe(word.audioUrl) : this.accent(word, kind);
    this.audio.play(url);
  }
}
