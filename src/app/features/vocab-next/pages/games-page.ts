import { ChangeDetectionStrategy, Component, DestroyRef, OnDestroy, OnInit, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { switchMap } from 'rxjs';
import { VocabularyNextApi } from '../api/vocabulary-next.api';
import { VocabularyApiError, WordDto } from '../api/vocabulary-next.models';

export type GameKind = 'MENU' | 'QUIZ' | 'MATCHING' | 'DRAG_DROP' | 'SHOOTER' | 'SUMMARY';
export type Direction = 'RANDOM' | 'EN_VI' | 'VI_EN';

interface QuizQuestion {
  prompt: string;
  correctAnswer: string;
  choices: string[];
  word: WordDto;
}

interface MatchCard {
  id: string;
  text: string;
  pairId: number;
  type: 'word' | 'meaning';
  matched: boolean;
  selected: boolean;
  error: boolean;
}

interface DragSlot {
  pairId: number;
  label: string;
  placedWordId: number | null;
  placedText: string | null;
  correct: boolean | null;
}

interface DragChip {
  pairId: number;
  text: string;
  used: boolean;
  selected: boolean;
}

@Component({
  selector: 'app-vocab-games',
  standalone: true,
  imports: [RouterLink, FormsModule, TranslocoDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="mx-auto max-w-5xl px-4 py-8" *transloco="let t">
      @if (gameKind() === 'MENU') {
        <header class="mb-6">
          <a class="text-sm text-[var(--color-brand-600)]" [routerLink]="backUrl()">{{
            t('vocabNext.common.back')
          }}</a>
          <h1 class="mt-3 font-display text-3xl font-bold">{{ t('vocabNext.games.title') }}</h1>
          <p class="mt-1 text-sm text-[var(--color-on-surface-muted)]">
            {{ t('vocabNext.games.subtitle') }}
          </p>
        </header>

        <div class="mb-6 flex flex-wrap items-center gap-4 rounded-[12px] border border-[var(--color-outline)] bg-[var(--color-surface-bright)] p-4">
          <div class="flex items-center gap-2">
            <label class="text-sm font-medium" for="word-count">{{ t('vocabNext.games.wordCount') }}:</label>
            <select
              id="word-count"
              class="field-control w-auto px-3 text-sm"
              [(ngModel)]="wordsPerGame"
            >
              <option [ngValue]="10">10</option>
              <option [ngValue]="20">20</option>
              <option [ngValue]="30">30</option>
            </select>
          </div>

          <div class="flex items-center gap-2">
            <label class="text-sm font-medium" for="direction">{{ t('vocabNext.games.direction') }}:</label>
            <select
              id="direction"
              class="field-control w-auto px-3 text-sm"
              [(ngModel)]="direction"
            >
              <option value="RANDOM">{{ t('vocabNext.games.directionRandom') }}</option>
              <option value="EN_VI">{{ t('vocabNext.games.directionEnVi') }}</option>
              <option value="VI_EN">{{ t('vocabNext.games.directionViEn') }}</option>
            </select>
          </div>
        </div>

        @if (loading()) {
          <p>{{ t('vocabNext.common.loading') }}...</p>
        } @else if (error(); as apiError) {
          <div class="banner-error" role="alert">
            <p>{{ t(errorMessageKey(apiError)) }}</p>
            <button type="button" class="btn-primary mt-3 min-h-11" (click)="loadPool()">
              {{ t('vocabNext.player.retry') }}
            </button>
          </div>
        } @else if (pool().length < 4) {
          <p class="banner-error" role="alert">{{ t('vocabNext.games.notEnoughWords') }}</p>
        } @else {
          <div class="grid gap-4 sm:grid-cols-2">
            <!-- Game 1: Bắn từ -->
            <button
              type="button"
              class="app-card flex flex-col items-start rounded-[12px] p-5 text-left transition hover:shadow-md"
              (click)="startShooter()"
            >
              <div class="mb-3 rounded-lg bg-[var(--color-brand-50)] p-2.5 text-[var(--color-brand-600)]">
                <span class="text-xl">🚀</span>
              </div>
              <h2 class="font-display text-xl font-bold">{{ t('vocabNext.games.shooter.title') }}</h2>
              <p class="mt-1 text-sm text-[var(--color-on-surface-muted)]">
                {{ t('vocabNext.games.shooter.desc') }}
              </p>
            </button>

            <!-- Game 2: Trắc nghiệm -->
            <button
              type="button"
              class="app-card flex flex-col items-start rounded-[12px] p-5 text-left transition hover:shadow-md"
              (click)="startQuiz()"
            >
              <div class="mb-3 rounded-lg bg-[var(--color-brand-50)] p-2.5 text-[var(--color-brand-600)]">
                <span class="text-xl">📝</span>
              </div>
              <h2 class="font-display text-xl font-bold">{{ t('vocabNext.games.quiz.title') }}</h2>
              <p class="mt-1 text-sm text-[var(--color-on-surface-muted)]">
                {{ t('vocabNext.games.quiz.desc') }}
              </p>
            </button>

            <!-- Game 3: Nối từ -->
            <button
              type="button"
              class="app-card flex flex-col items-start rounded-[12px] p-5 text-left transition hover:shadow-md"
              (click)="startMatching()"
            >
              <div class="mb-3 rounded-lg bg-[var(--color-brand-50)] p-2.5 text-[var(--color-brand-600)]">
                <span class="text-xl">🧩</span>
              </div>
              <h2 class="font-display text-xl font-bold">{{ t('vocabNext.games.matching.title') }}</h2>
              <p class="mt-1 text-sm text-[var(--color-on-surface-muted)]">
                {{ t('vocabNext.games.matching.desc') }}
              </p>
            </button>

            <!-- Game 4: Kéo & Thả -->
            <button
              type="button"
              class="app-card flex flex-col items-start rounded-[12px] p-5 text-left transition hover:shadow-md"
              (click)="startDragDrop()"
            >
              <div class="mb-3 rounded-lg bg-[var(--color-brand-50)] p-2.5 text-[var(--color-brand-600)]">
                <span class="text-xl">🎯</span>
              </div>
              <h2 class="font-display text-xl font-bold">{{ t('vocabNext.games.dragDrop.title') }}</h2>
              <p class="mt-1 text-sm text-[var(--color-on-surface-muted)]">
                {{ t('vocabNext.games.dragDrop.desc') }}
              </p>
            </button>
          </div>
        }
      }

      @if (gameKind() === 'QUIZ') {
        <!-- QUIZ INTERFACE -->
        <header class="mb-6 flex items-center justify-between">
          <button type="button" class="text-sm text-[var(--color-brand-600)]" (click)="exitGame()">
            ← {{ t('vocabNext.games.exit') }}
          </button>
          <div class="flex items-center gap-4 text-sm font-semibold tabular-nums">
            <span class="rounded-full bg-[var(--color-brand-50)] px-3 py-1 text-[var(--color-brand-600)]">
              {{ t('vocabNext.games.score') }}: {{ score() }}
            </span>
            <span class="rounded-full bg-[color-mix(in_srgb,var(--color-gold-500)_12%,transparent)] px-3 py-1 text-[var(--color-gold-600)]">
              {{ t('vocabNext.games.combo') }}: x{{ combo() }}
            </span>
            <span>{{ quizIndex() + 1 }} / {{ quizQuestions().length }}</span>
          </div>
        </header>

        @if (currentQuizQuestion(); as q) {
          <article class="app-card rounded-[12px] p-6 text-center">
            <p class="text-xs uppercase text-[var(--color-on-surface-muted)]">{{ t('vocabNext.games.quiz.title') }}</p>
            <h2 class="my-6 font-display text-3xl font-bold">{{ q.prompt }}</h2>

            <div class="grid gap-3 sm:grid-cols-2">
              @for (choice of q.choices; track choice) {
                <button
                  type="button"
                  class="flex min-h-12 items-center justify-center rounded-[10px] border border-[var(--color-outline)] p-3 text-base font-medium transition active:scale-98"
                  [class.bg-emerald-500]="quizSelectedChoice() && choice === q.correctAnswer"
                  [class.text-white]="quizSelectedChoice() && choice === q.correctAnswer"
                  [class.bg-rose-500]="quizSelectedChoice() === choice && choice !== q.correctAnswer"
                  [class.text-white]="quizSelectedChoice() === choice && choice !== q.correctAnswer"
                  [disabled]="quizSelectedChoice() !== null"
                  (click)="answerQuiz(choice, q.correctAnswer)"
                >
                  {{ choice }}
                </button>
              }
            </div>
          </article>
        }
      }

      @if (gameKind() === 'MATCHING') {
        <!-- MATCHING PAIRS INTERFACE -->
        <header class="mb-6 flex items-center justify-between">
          <button type="button" class="text-sm text-[var(--color-brand-600)]" (click)="exitGame()">
            ← {{ t('vocabNext.games.exit') }}
          </button>
          <div class="flex items-center gap-4 text-sm font-semibold tabular-nums">
            <span class="rounded-full bg-[var(--color-brand-50)] px-3 py-1 text-[var(--color-brand-600)]">
              {{ t('vocabNext.games.score') }}: {{ score() }}
            </span>
            <span>{{ t('vocabNext.games.time') }}: {{ elapsedSeconds() }} {{ t('vocabNext.common.secondsShort') }}</span>
          </div>
        </header>

        <div class="grid grid-cols-2 gap-4">
          @for (card of matchCards(); track card.id) {
            <button
              type="button"
              class="flex min-h-14 items-center justify-center rounded-[10px] border p-3 text-center text-sm font-medium transition"
              [class.invisible]="card.matched"
              [class.border-[var(--color-brand-500)]]="card.selected"
              [class.bg-[var(--color-brand-50)]]="card.selected"
              [class.border-rose-500]="card.error"
              [class.bg-rose-500/10]="card.error"
              (click)="clickMatchCard(card)"
            >
              {{ card.text }}
            </button>
          }
        </div>
      }

      @if (gameKind() === 'DRAG_DROP') {
        <!-- DRAG & DROP INTERFACE -->
        <header class="mb-6 flex items-center justify-between">
          <button type="button" class="text-sm text-[var(--color-brand-600)]" (click)="exitGame()">
            ← {{ t('vocabNext.games.exit') }}
          </button>
          <div class="flex items-center gap-4 text-sm font-semibold tabular-nums">
            <span class="rounded-full bg-[var(--color-brand-50)] px-3 py-1 text-[var(--color-brand-600)]">
              {{ t('vocabNext.games.score') }}: {{ score() }}
            </span>
          </div>
        </header>

        <div class="space-y-3">
          @for (slot of dragSlots(); track slot.pairId) {
            <div
              class="flex items-center justify-between gap-4 rounded-[10px] border p-3"
              [class.border-emerald-500]="slot.correct === true"
              [class.bg-emerald-500/5]="slot.correct === true"
              [class.border-rose-500]="slot.correct === false"
            >
              <span class="text-sm font-medium">{{ slot.label }}</span>
              <button
                type="button"
                class="relative min-h-11 min-w-32 rounded-[12px] border border-dashed border-[var(--color-outline)] px-3 py-1 text-sm font-semibold before:absolute before:-inset-2 before:content-['']"
                [class.border-solid]="slot.placedText"
                [class.bg-[var(--color-brand-50)]]="slot.placedText"
                (click)="placeChipInSlot(slot)"
              >
                {{ slot.placedText ?? t('vocabNext.common.emptySlot') }}
              </button>
            </div>
          }
        </div>

        <div class="mt-6 flex flex-wrap gap-2 rounded-[12px] bg-[var(--color-surface-bright)] p-4">
          @for (chip of dragChips(); track chip.pairId) {
            <button
              type="button"
              class="relative h-8 rounded-full border px-4 text-sm font-semibold transition before:absolute before:-inset-2 before:content-['']"
              [class.opacity-40]="chip.used"
              [class.border-[var(--color-brand-500)]]="chip.selected"
              [class.bg-[var(--color-brand-100)]]="chip.selected"
              [disabled]="chip.used"
              (click)="selectChip(chip)"
            >
              {{ chip.text }}
            </button>
          }
        </div>
      }

      @if (gameKind() === 'SHOOTER') {
        <!-- WORD SHOOTER INTERFACE -->
        <header class="mb-6 flex items-center justify-between">
          <button type="button" class="text-sm text-[var(--color-brand-600)]" (click)="exitGame()">
            ← {{ t('vocabNext.games.exit') }}
          </button>
          <div class="flex items-center gap-4 text-sm font-semibold tabular-nums">
            <span class="rounded-full bg-[var(--color-brand-50)] px-3 py-1 text-[var(--color-brand-600)]">
              {{ t('vocabNext.games.score') }}: {{ score() }}
            </span>
            <span class="text-rose-500">
              {{ t('vocabNext.games.lives') }}: {{ '❤️'.repeat(lives()) }}
            </span>
          </div>
        </header>

        @if (currentShooterQuestion(); as target) {
          <article class="app-card rounded-[12px] p-6 text-center">
            <p class="text-xs uppercase text-[var(--color-on-surface-muted)]">{{ t('vocabNext.games.shooter.title') }}</p>
            <h2 class="my-6 font-display text-3xl font-bold">{{ target.prompt }}</h2>

            <div class="grid gap-3 sm:grid-cols-2">
              @for (choice of target.choices; track choice) {
                <button
                  type="button"
                  class="flex min-h-14 items-center justify-center rounded-[10px] border border-[var(--color-outline)] p-4 text-base font-semibold shadow-sm transition hover:scale-102 hover:border-[var(--color-brand-500)] active:scale-98"
                  (click)="shootAsteroid(choice, target.correctAnswer)"
                >
                  🚀 {{ choice }}
                </button>
              }
            </div>
          </article>
        }
      }

      @if (gameKind() === 'SUMMARY') {
        <!-- GAME SUMMARY -->
        <article class="app-card mx-auto max-w-lg rounded-[12px] p-8 text-center">
          <span class="text-5xl">🏆</span>
          <h2 class="mt-4 font-display text-2xl font-bold">{{ t('vocabNext.games.gameComplete') }}</h2>
          <div class="my-6 space-y-2 text-sm tabular-nums text-[var(--color-on-surface-muted)]">
            <p>{{ t('vocabNext.games.yourScore') }} <strong class="text-lg text-[var(--color-on-surface)]">{{ score() }}</strong></p>
            <p>{{ t('vocabNext.games.accuracy') }} <strong class="text-lg text-[var(--color-on-surface)]">{{ accuracy() }}%</strong></p>
            <p>{{ t('vocabNext.games.time') }}: {{ elapsedSeconds() }} {{ t('vocabNext.common.secondsShort') }}</p>
          </div>

          <div class="flex justify-center gap-3">
            <button type="button" class="btn-primary min-h-11" (click)="restartCurrentGame()">
              {{ t('vocabNext.games.playAgain') }}
            </button>
            <button type="button" class="h-11 rounded-md border border-[var(--color-outline)] bg-[var(--color-surface-bright)] px-4 text-sm font-medium" (click)="exitGame()">
              {{ t('vocabNext.games.changeGame') }}
            </button>
          </div>
        </article>
      }
    </section>
  `,
})
export class GamesPage implements OnInit, OnDestroy {
  private readonly api = inject(VocabularyNextApi);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly transloco = inject(TranslocoService);

  readonly gameKind = signal<GameKind>('MENU');
  readonly loading = signal(true);
  readonly pool = signal<WordDto[]>([]);
  readonly error = signal<VocabularyApiError | null>(null);
  wordsPerGame = 20;
  direction: Direction = 'RANDOM';

  // Game stats
  readonly score = signal(0);
  readonly combo = signal(1);
  readonly lives = signal(3);
  readonly elapsedSeconds = signal(0);
  readonly accuracy = signal(100);
  private correctAnswersCount = 0;
  private totalQuestionsAttempted = 0;
  private timerInterval: ReturnType<typeof setInterval> | null = null;
  private lastActiveGame: 'QUIZ' | 'MATCHING' | 'DRAG_DROP' | 'SHOOTER' = 'QUIZ';

  // Quiz state
  readonly quizQuestions = signal<QuizQuestion[]>([]);
  readonly quizIndex = signal(0);
  readonly quizSelectedChoice = signal<string | null>(null);

  // Matching state
  readonly matchCards = signal<MatchCard[]>([]);
  private selectedFirstCard: MatchCard | null = null;

  // Drag & Drop state
  readonly dragSlots = signal<DragSlot[]>([]);
  readonly dragChips = signal<DragChip[]>([]);
  private selectedChipItem: DragChip | null = null;

  // Shooter state
  readonly shooterQuestions = signal<QuizQuestion[]>([]);
  readonly shooterIndex = signal(0);

  currentQuizQuestion() {
    const questions = this.quizQuestions();
    const idx = this.quizIndex();
    return idx < questions.length ? questions[idx] : null;
  }

  currentShooterQuestion() {
    const questions = this.shooterQuestions();
    const idx = this.shooterIndex();
    return idx < questions.length ? questions[idx] : null;
  }

  ngOnInit(): void {
    this.loadPool();
  }

  loadPool(): void {
    const slug = this.route.snapshot.paramMap.get('slug');
    const wordSetId = Number(this.route.snapshot.paramMap.get('wordSetId'));
    this.loading.set(true);
    this.error.set(null);
    this.pool.set([]);

    if (Number.isFinite(wordSetId) && wordSetId > 0) {
      this.api
        .wordSetGamePool(wordSetId, 50)
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe({
          next: (page) => {
            this.pool.set(page.items);
            this.loading.set(false);
          },
          error: (error: VocabularyApiError) => {
            this.error.set(error);
            this.loading.set(false);
          },
        });
      return;
    }

    if (!slug) {
      this.loading.set(false);
      return;
    }

    this.api
      .collectionBySlug(slug)
      .pipe(
        switchMap((collection) => this.api.collectionGamePool(collection.id, 50)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (page) => {
          this.pool.set(page.items);
          this.loading.set(false);
        },
        error: (error: VocabularyApiError) => {
          this.error.set(error);
          this.loading.set(false);
        },
      });
  }

  errorMessageKey(error: VocabularyApiError): string {
    if (error.status === 401) return 'vocabNext.errors.login';
    if (error.status === 403) return 'vocabNext.errors.premium';
    if (error.status === 404) return 'vocabNext.errors.notFound';
    if (error.status === 429) return 'vocabNext.errors.rateLimit';
    if (error.status === 503) return 'vocabNext.errors.dependency';
    return 'vocabNext.errors.generic';
  }

  ngOnDestroy(): void {
    this.stopTimer();
  }

  backUrl(): string[] {
    const slug = this.route.snapshot.paramMap.get('slug');
    const wordSetId = this.route.snapshot.paramMap.get('wordSetId');
    if (slug && wordSetId) return ['/vocab', slug, wordSetId];
    if (slug) return ['/vocab', slug];
    return ['/vocab'];
  }

  exitGame(): void {
    this.stopTimer();
    this.gameKind.set('MENU');
  }

  private resetCommonStats(): void {
    this.score.set(0);
    this.combo.set(1);
    this.lives.set(3);
    this.elapsedSeconds.set(0);
    this.correctAnswersCount = 0;
    this.totalQuestionsAttempted = 0;
    this.startTimer();
  }

  private startTimer(): void {
    this.stopTimer();
    this.timerInterval = setInterval(() => {
      this.elapsedSeconds.update((s) => s + 1);
    }, 1000);
  }

  private stopTimer(): void {
    if (this.timerInterval) {
      clearInterval(this.timerInterval);
      this.timerInterval = null;
    }
  }

  private finishGame(): void {
    this.stopTimer();
    const acc = this.totalQuestionsAttempted > 0
      ? Math.round((this.correctAnswersCount / this.totalQuestionsAttempted) * 100)
      : 100;
    this.accuracy.set(acc);
    this.gameKind.set('SUMMARY');
  }

  restartCurrentGame(): void {
    if (this.lastActiveGame === 'QUIZ') this.startQuiz();
    else if (this.lastActiveGame === 'MATCHING') this.startMatching();
    else if (this.lastActiveGame === 'DRAG_DROP') this.startDragDrop();
    else if (this.lastActiveGame === 'SHOOTER') this.startShooter();
  }

  // ================= QUIZ =================
  startQuiz(): void {
    this.lastActiveGame = 'QUIZ';
    this.resetCommonStats();
    const pool = this.slicePool();
    const questions = pool.map((word) => this.buildQuestion(word, pool));
    this.quizQuestions.set(questions);
    this.quizIndex.set(0);
    this.quizSelectedChoice.set(null);
    this.gameKind.set('QUIZ');
  }

  answerQuiz(choice: string, correct: string): void {
    if (this.quizSelectedChoice() !== null) return;
    this.quizSelectedChoice.set(choice);
    this.totalQuestionsAttempted += 1;

    if (choice === correct) {
      this.correctAnswersCount += 1;
      const pts = 100 * this.combo();
      this.score.update((s) => s + pts);
      this.combo.update((c) => Math.min(c + 1, 5));
    } else {
      this.combo.set(1);
    }

    setTimeout(() => {
      const nextIdx = this.quizIndex() + 1;
      if (nextIdx >= this.quizQuestions().length) {
        this.finishGame();
      } else {
        this.quizIndex.set(nextIdx);
        this.quizSelectedChoice.set(null);
      }
    }, 700);
  }

  // ================= MATCHING =================
  startMatching(): void {
    this.lastActiveGame = 'MATCHING';
    this.resetCommonStats();
    const pool = this.slicePool().slice(0, 8); // 8 pairs
    const cards: MatchCard[] = [];
    pool.forEach((w) => {
      cards.push({ id: `w-${w.id}`, text: w.word, pairId: w.id, type: 'word', matched: false, selected: false, error: false });
      cards.push({ id: `m-${w.id}`, text: w.meaning, pairId: w.id, type: 'meaning', matched: false, selected: false, error: false });
    });
    this.shuffle(cards);
    this.matchCards.set(cards);
    this.selectedFirstCard = null;
    this.totalQuestionsAttempted = pool.length;
    this.gameKind.set('MATCHING');
  }

  clickMatchCard(card: MatchCard): void {
    if (card.matched) return;
    const cards = this.matchCards();

    if (!this.selectedFirstCard) {
      this.selectedFirstCard = card;
      this.matchCards.set(cards.map((c) => (c.id === card.id ? { ...c, selected: true } : c)));
      return;
    }

    const first = this.selectedFirstCard;
    if (first.id === card.id) {
      this.selectedFirstCard = null;
      this.matchCards.set(cards.map((c) => (c.id === card.id ? { ...c, selected: false } : c)));
      return;
    }

    if (first.pairId === card.pairId && first.type !== card.type) {
      // MATCH!
      this.correctAnswersCount += 1;
      this.score.update((s) => s + 100);
      this.matchCards.set(
        cards.map((c) => (c.pairId === card.pairId ? { ...c, matched: true, selected: false } : c)),
      );
      this.selectedFirstCard = null;
      if (this.matchCards().every((c) => c.matched)) {
        this.finishGame();
      }
    } else {
      // MISMATCH
      this.score.update((s) => Math.max(0, s - 20));
      this.elapsedSeconds.update((s) => s + 2); // 2s penalty
      this.matchCards.set(
        cards.map((c) => (c.id === first.id || c.id === card.id ? { ...c, error: true } : c)),
      );
      setTimeout(() => {
        this.matchCards.set(
          this.matchCards().map((c) => (c.id === first.id || c.id === card.id ? { ...c, selected: false, error: false } : c)),
        );
        this.selectedFirstCard = null;
      }, 500);
    }
  }

  // ================= DRAG & DROP =================
  startDragDrop(): void {
    this.lastActiveGame = 'DRAG_DROP';
    this.resetCommonStats();
    const pool = this.slicePool().slice(0, 6);
    const slots: DragSlot[] = pool.map((w) => ({
      pairId: w.id,
      label: w.meaning,
      placedWordId: null,
      placedText: null,
      correct: null,
    }));
    const chips: DragChip[] = pool.map((w) => ({
      pairId: w.id,
      text: w.word,
      used: false,
      selected: false,
    }));
    this.shuffle(chips);
    this.dragSlots.set(slots);
    this.dragChips.set(chips);
    this.selectedChipItem = null;
    this.totalQuestionsAttempted = pool.length;
    this.gameKind.set('DRAG_DROP');
  }

  selectChip(chip: DragChip): void {
    if (chip.used) return;
    this.selectedChipItem = chip;
    this.dragChips.set(
      this.dragChips().map((c) => ({ ...c, selected: c.pairId === chip.pairId })),
    );
  }

  placeChipInSlot(slot: DragSlot): void {
    if (!this.selectedChipItem) return;
    const chip = this.selectedChipItem;
    const isCorrect = chip.pairId === slot.pairId;

    if (isCorrect) {
      this.correctAnswersCount += 1;
      this.score.update((s) => s + 100);
    }

    const updatedSlots = this.dragSlots().map((s) =>
      s.pairId === slot.pairId
        ? { ...s, placedWordId: chip.pairId, placedText: chip.text, correct: isCorrect }
        : s,
    );
    const updatedChips = this.dragChips().map((c) =>
      c.pairId === chip.pairId ? { ...c, used: true, selected: false } : c,
    );
    this.selectedChipItem = null;
    this.dragSlots.set(updatedSlots);
    this.dragChips.set(updatedChips);

    if (updatedChips.every((c) => c.used)) {
      setTimeout(() => this.finishGame(), 600);
    }
  }

  // ================= SHOOTER =================
  startShooter(): void {
    this.lastActiveGame = 'SHOOTER';
    this.resetCommonStats();
    const pool = this.slicePool();
    const questions = pool.map((word) => this.buildQuestion(word, pool));
    this.shooterQuestions.set(questions);
    this.shooterIndex.set(0);
    this.gameKind.set('SHOOTER');
  }

  shootAsteroid(choice: string, correct: string): void {
    this.totalQuestionsAttempted += 1;
    if (choice === correct) {
      this.correctAnswersCount += 1;
      this.score.update((s) => s + 100);
    } else {
      this.lives.update((l) => l - 1);
      if (this.lives() <= 0) {
        this.finishGame();
        return;
      }
    }

    const next = this.shooterIndex() + 1;
    if (next >= this.shooterQuestions().length) {
      this.finishGame();
    } else {
      this.shooterIndex.set(next);
    }
  }

  // ================= HELPERS =================
  private slicePool(): WordDto[] {
    const list = [...this.pool()];
    this.shuffle(list);
    return list.slice(0, Math.min(this.wordsPerGame, list.length));
  }

  private buildQuestion(target: WordDto, all: WordDto[]): QuizQuestion {
    const isEnVi = this.direction === 'EN_VI' || (this.direction === 'RANDOM' && Math.random() > 0.5);
    const prompt = isEnVi ? target.word : target.meaning;
    const correct = isEnVi ? target.meaning : target.word;

    const distractors = all
      .filter((w) => w.id !== target.id)
      .map((w) => (isEnVi ? w.meaning : w.word))
      .filter((text) => text !== correct);
    this.shuffle(distractors);

    const choices = [correct, ...distractors.slice(0, 3)];
    this.shuffle(choices);

    return { prompt, correctAnswer: correct, choices, word: target };
  }

  private shuffle<T>(arr: T[]): void {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const temp = arr[i];
      arr[i] = arr[j];
      arr[j] = temp;
    }
  }
}
