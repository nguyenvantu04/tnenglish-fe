import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  HostListener,
  OnDestroy,
  OnInit,
  computed,
  effect,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { LearnerHeader } from '../../../shared/components/learner-header/learner-header';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink, convertToParamMap } from '@angular/router';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { NgSelectComponent } from '@ng-select/ng-select';
import { CardModule } from 'primeng/card';
import { ButtonModule } from 'primeng/button';
import { TooltipModule } from 'primeng/tooltip';
import { DropdownDefaultsDirective } from '../../../shared/directives/dropdown-defaults';
import { of, switchMap } from 'rxjs';
import { MascotComponent } from '../../../shared/components/mascot/mascot';
import { StrokeIcon } from '../../../shared/components/stroke-icon/stroke-icon';
import { VocabularyNextApi } from '../api/vocabulary-next.api';
import { VocabularyApiError, WordDto } from '../api/vocabulary-next.models';
import { ArcadeAudio } from '../audio/arcade-audio';
import { safeMediaUrl } from '../audio/media-url';
import { StudyAudio } from '../audio/study-audio';
import { ActiveGameKind, BestScoreKey, GAME_CATALOG } from '../games/game-catalog';
import { TypingDefenseGame } from '../games/typing-defense/typing-defense-game';
import { ArcadeMeteor } from '../games/space-assets/arcade-meteor';
import { ArcadeShip } from '../games/space-assets/arcade-ship';
import {
  MeaningBlastConfig,
  MeaningChoice,
  ShooterConfig,
  ShooterMode,
  ShooterPhase,
  ShooterRun,
  TypingDefenseConfig,
  accuracyOf,
  advanceMeaningClock,
  advancePhysics,
  applyTypingChar,
  beginNextMeaningLevel,
  beginPlaying,
  cancelExit,
  cancelTypingProgress,
  createMeaningBlastRun,
  createShooterRun,
  defaultMeaningBlastConfig,
  defaultTypingDefenseConfig,
  distinctMeaningCount,
  lockTypingTarget,
  meaningPoolReady,
  pauseRun,
  releaseMeaningFeedback,
  removeLastTypedCharacter,
  requestExit,
  resolveAsteroid,
  resumeRun,
  reviewWords,
  selectMeaningChoice,
} from '../games/shooter-state';

export type GameKind =
  | 'MENU'
  | 'QUIZ'
  | 'MATCHING'
  | 'DRAG_DROP'
  | 'SHOOTER'
  | 'TYPING'
  | 'SUMMARY';
export type Direction = 'RANDOM' | 'EN_VI' | 'VI_EN';

export interface QuizQuestion {
  prompt: string;
  correctAnswer: string;
  choices: string[];
  word: WordDto;
  isEnVi?: boolean;
  clozeBefore?: string;
  clozeAfter?: string;
  hasCloze?: boolean;
}

export interface MatchCard {
  id: string;
  text: string;
  pairId: number;
  type: 'word' | 'meaning';
  matched: boolean;
  selected: boolean;
  error: boolean;
  ipa?: string | null;
  partOfSpeech?: string | null;
  wordObj?: WordDto;
  justMatched?: boolean;
}

export interface DragSlot {
  pairId: number;
  label: string;
  placedWordId: number | null;
  placedText: string | null;
  correct: boolean | null;
  sentenceBefore?: string;
  sentenceAfter?: string;
  hasContextSentence?: boolean;
  ipa?: string | null;
  partOfSpeech?: string | null;
  wordObj?: WordDto;
}

export interface DragChip {
  pairId: number;
  text: string;
  used: boolean;
  selected: boolean;
}

export interface ScrambleTile {
  index: number;
  char: string;
  used: boolean;
}

export interface FallingAsteroid {
  id: string;
  questionId: string;
  wordObj: WordDto;
  targetText: string;
  clueText: string;
  x: number;
  y: number;
  baseX: number;
  rotation: number;
  rotationSpeed: number;
  oscOffset: number;
  oscSpeed: number;
  oscAmp: number;
  speed: number;
  typedProgress: number;
  variant: 0 | 1 | 2;
  isDestroying: boolean;
}

export interface SpaceLaser {
  id: string;
  startX: number;
  startY: number;
  endX: number;
  endY: number;
}

export interface SpaceParticle {
  id: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  life: number;
  tone: 'gold' | 'brand' | 'white';
}

export interface SpaceScorePopup {
  id: string;
  x: number;
  y: number;
  points: number;
  word: string;
}

interface MeaningMeteorMotion {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  rotation: number;
  rotationSpeed: number;
}

export interface RoundWordResult {
  word: WordDto;
  correct: boolean;
}

const BEST_SCORE_STORAGE_KEY = 'tn_vocab_games_best_scores_v1';
/** Correct answers stay long enough to read the word, then the next prompt starts. */
const FEEDBACK_CORRECT_MS = 1100;
/** Wrong answers stay longer so the learner can read the correct answer. */
const FEEDBACK_WRONG_MS = 1800;
/** Match-board mismatch flash. Long enough to see both cards, short enough to retry. */
const MATCH_MISMATCH_MS = 900;
const QUIZ_TICK_MS = 100;
/** Default challenge length. Practice mode uses 0 (no countdown). */
const QUIZ_TIME_LIMIT_SECONDS = 8;
export type QuizPace = 'practice' | 'challenge8' | 'challenge12';

@Component({
  selector: 'app-vocab-games',
  standalone: true,
  imports: [
    LearnerHeader,
    RouterLink,
    FormsModule,
    TranslocoDirective,
    MascotComponent,
    StrokeIcon,
    NgSelectComponent,
    CardModule,
    ButtonModule,
    TooltipModule,
    DropdownDefaultsDirective,
    TypingDefenseGame,
    ArcadeMeteor,
    ArcadeShip,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './games-page.html',
})
export class GamesPage implements OnInit, OnDestroy {
  private readonly api = inject(VocabularyNextApi);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly transloco = inject(TranslocoService);
  private readonly studyAudio = inject(StudyAudio);

  readonly gameKind = signal<GameKind>('MENU');
  readonly loading = signal(true);
  readonly pool = signal<WordDto[]>([]);
  readonly error = signal<VocabularyApiError | null>(null);
  wordsPerGame = 20;
  direction: Direction = 'RANDOM';
  /** Challenge 8s is the default so existing quiz behavior stays unchanged. */
  quizPace: QuizPace = 'challenge8';
  readonly gameCatalog = GAME_CATALOG;
  readonly spaceGames = GAME_CATALOG.filter((game) => game.tier === 'space');
  readonly drillGames = GAME_CATALOG.filter((game) => game.tier === 'drill');
  readonly guideGame = signal<(typeof GAME_CATALOG)[number] | null>(null);
  private readonly howToDialog = viewChild<ElementRef<HTMLDialogElement>>('howToDialog');
  readonly shooterHowToOpen = signal(false);
  readonly shooterSettingsOpen = signal(false);
  private howToReturnFocus: HTMLElement | null = null;

  constructor() {
    effect(() => {
      const dialog = this.howToDialog()?.nativeElement;
      if (!dialog) return;
      if (!dialog.open && typeof dialog.showModal === 'function') {
        dialog.showModal();
      }
    });
  }

  readonly wordCountOptions = [
    { value: 10, label: '10' },
    { value: 20, label: '20' },
    { value: 30, label: '30' },
  ];

  readonly meaningAnswerCountOptions = [3, 4, 5, 6, 7].map((value) => ({
    value,
    label: String(value),
  }));

  readonly meaningDurationOptions = [
    { value: 30 as const, label: '30s' },
    { value: 60 as const, label: '60s' },
    { value: 90 as const, label: '90s' },
  ];

  readonly activeLang = toSignal(this.transloco.langChanges$, {
    initialValue: this.transloco.getActiveLang(),
  });

  readonly meaningSpeedOptions = computed(() => {
    this.activeLang();
    return [
      {
        value: 'SLOW' as const,
        label: this.transloco.translate('vocabNext.games.shooter.meaning.slow'),
      },
      {
        value: 'MEDIUM' as const,
        label: this.transloco.translate('vocabNext.games.shooter.meaning.medium'),
      },
      {
        value: 'FAST' as const,
        label: this.transloco.translate('vocabNext.games.shooter.meaning.fast'),
      },
    ];
  });

  readonly directionOptions = computed(() => {
    this.activeLang();
    return [
      {
        value: 'RANDOM' as Direction,
        label: this.transloco.translate('vocabNext.games.directionRandom'),
      },
      {
        value: 'EN_VI' as Direction,
        label: this.transloco.translate('vocabNext.games.directionEnVi'),
      },
      {
        value: 'VI_EN' as Direction,
        label: this.transloco.translate('vocabNext.games.directionViEn'),
      },
    ];
  });

  readonly quizPaceOptions = computed(() => {
    this.activeLang();
    return [
      {
        value: 'practice' as QuizPace,
        label: this.transloco.translate('vocabNext.games.quiz.pacePractice'),
      },
      {
        value: 'challenge8' as QuizPace,
        label: this.transloco.translate('vocabNext.games.quiz.paceChallenge8'),
      },
      {
        value: 'challenge12' as QuizPace,
        label: this.transloco.translate('vocabNext.games.quiz.paceChallenge12'),
      },
    ];
  });

  // Audio & Preferences
  readonly soundEnabled = signal(true);
  readonly autoSpeak = signal(true);
  readonly bestScores = signal<Record<BestScoreKey, number>>({
    SHOOTER: 0,
    SHOOTER_MEANING_BLAST: 0,
    SHOOTER_TYPING_DEFENSE: 0,
    TYPING: 0,
    QUIZ: 0,
    MATCHING: 0,
    DRAG_DROP: 0,
  });
  readonly isNewRecord = signal(false);

  // Game stats
  readonly score = signal(0);
  readonly combo = signal(1);
  readonly maxCombo = signal(1);
  readonly lives = signal(3);
  readonly elapsedSeconds = signal(0);
  readonly accuracy = signal(100);
  readonly typingCharacterAccuracy = signal(100);
  readonly typingWpm = signal(0);
  readonly typingPerfectWords = signal(0);
  readonly typingCharacterCorrect = signal(0);
  readonly typingCharacterMistakes = signal(0);
  readonly roundHistory = signal<RoundWordResult[]>([]);
  /** Misses first so the review list is scannable without hiding correct words. */
  readonly summaryReviewItems = computed(() =>
    [...this.roundHistory()].sort((a, b) => Number(a.correct) - Number(b.correct)),
  );
  readonly missedWordCount = computed(
    () => this.roundHistory().filter((item) => !item.correct).length,
  );
  private correctAnswersCount = 0;
  private totalQuestionsAttempted = 0;
  private timerInterval: ReturnType<typeof setInterval> | null = null;
  private subTimerInterval: ReturnType<typeof setInterval> | null = null;
  private spaceLoopInterval: ReturnType<typeof setInterval> | null = null;
  lastActiveGame: ActiveGameKind = 'QUIZ';
  private uidCounter = 0;

  // Starfield static coordinates for Space Defense
  readonly starfield = Array.from({ length: 48 }, (_, i) => ({
    id: i,
    x: ((i * 37) % 96) + 2,
    y: ((i * 53) % 92) + 3,
    size: (i % 3) + 1.5,
    opacity: 0.25 + (i % 4) * 0.18,
  }));

  // ================= QUIZ (CONTEXT CLOZE BLITZ) STATE =================
  readonly quizQuestions = signal<QuizQuestion[]>([]);
  readonly quizIndex = signal(0);
  readonly quizSelectedChoice = signal<string | null>(null);
  readonly quizTimePercent = signal(100);
  readonly quizSecondsLeft = signal(QUIZ_TIME_LIMIT_SECONDS);
  readonly quizPointsAwarded = signal(0);
  readonly quizFeedbackText = signal('');
  readonly quizFeedbackKind = signal<'correct' | 'wrong' | 'timeout' | null>(null);
  readonly quizTimeLimitSeconds = signal(QUIZ_TIME_LIMIT_SECONDS);
  readonly quizUnlimited = signal(false);
  private quizTimeRemainingMs = QUIZ_TIME_LIMIT_SECONDS * 1000;
  /** When set, the next quiz uses this pool instead of a fresh slice (review missed words). */
  private quizWordOverride: WordDto[] | null = null;

  // ================= MATCHING (DUOLINGO MATCH MADNESS) STATE =================
  readonly matchCards = signal<MatchCard[]>([]);
  private matchRefillQueue: WordDto[] = [];
  readonly totalMatchPairsCount = signal(0);
  readonly matchedPairsCount = signal(0);
  readonly matchFeedbackText = signal('');
  readonly matchFeedbackKind = signal<'correct' | 'wrong' | null>(null);
  private selectedFirstCard: MatchCard | null = null;
  private matchFeedbackTimer: ReturnType<typeof setTimeout> | null = null;
  readonly visibleWordCards = computed(() =>
    this.matchCards()
      .filter((c) => c.type === 'word')
      .slice(0, 5),
  );
  readonly visibleMeaningCards = computed(() =>
    this.matchCards()
      .filter((c) => c.type === 'meaning')
      .slice(0, 5),
  );
  readonly matchProgressPercent = computed(() => {
    const total = this.totalMatchPairsCount();
    if (total === 0) return 0;
    return Math.min(100, Math.round((this.matchedPairsCount() / total) * 100));
  });

  // ================= DRAG_DROP (WORD SCRAMBLE / ANAGRAM) STATE =================
  readonly dragSlots = signal<DragSlot[]>([]);
  readonly dragChips = signal<DragChip[]>([]);
  private selectedChipItem: DragChip | null = null;
  readonly scrambleIndex = signal(0);
  readonly scrambleTiles = signal<ScrambleTile[]>([]);
  readonly scrambleSelectedIndices = signal<number[]>([]);
  readonly scrambleStatus = signal<'IDLE' | 'CORRECT' | 'WRONG'>('IDLE');
  readonly scrambleFeedbackText = signal('');

  readonly currentScrambleSlot = computed(() => {
    const slots = this.dragSlots();
    const idx = this.scrambleIndex();
    return idx < slots.length ? slots[idx] : null;
  });

  readonly scrambleAnswerBoxes = computed(() => {
    const slot = this.currentScrambleSlot();
    const targetWord = slot?.wordObj?.word ?? '';
    const selected = this.scrambleSelectedIndices();
    const tiles = this.scrambleTiles();
    return Array.from({ length: targetWord.length }, (_, pos) => {
      const tileIdx = pos < selected.length ? selected[pos] : null;
      const tile = tileIdx !== null ? tiles.find((t) => t.index === tileIdx) : null;
      return {
        pos,
        tileIndex: tileIdx,
        char: tile?.char ?? '',
      };
    });
  });

  // ================= SHOOTER (SPACE ASTEROID DEFENSE) STATE =================
  readonly shooterQuestions = signal<QuizQuestion[]>([]);
  readonly shooterIndex = signal(0);
  readonly shooterClearedCount = signal(0);
  readonly shooterAltitude = signal(10);
  readonly shooterShotState = signal<'IDLE' | 'HIT' | 'MISS'>('IDLE');
  readonly shooterFeedbackText = signal<string>('');
  readonly shooterTypedInput = signal<string>('');
  readonly fallingAsteroids = signal<FallingAsteroid[]>([]);
  readonly activeAsteroidId = signal<string | null>(null);
  readonly shipAngle = signal<number>(0);
  readonly activeLasers = signal<SpaceLaser[]>([]);
  readonly spaceParticles = signal<SpaceParticle[]>([]);
  readonly scorePopups = signal<SpaceScorePopup[]>([]);
  readonly shooterPhase = signal<ShooterPhase>('CONFIG');
  readonly shooterCountdown = signal(3);
  readonly shooterPauseReason = signal<'USER' | 'BACKGROUND' | 'EXIT' | null>(null);
  readonly shooterMode = signal<ShooterMode>('TYPING_DEFENSE');
  meaningAnswerCount: MeaningBlastConfig['answerCount'] = 4;
  meaningSpeed: MeaningBlastConfig['initialSpeed'] = 'MEDIUM';
  meaningDuration: MeaningBlastConfig['levelDurationSeconds'] = 60;
  readonly meaningLevel = signal(1);
  readonly meaningLevelScore = signal(0);
  readonly meaningLevelTarget = signal(0);
  readonly meaningStreak = signal(0);
  readonly meaningMaxStreak = signal(0);
  readonly meaningRemainingMs = signal(0);
  readonly meaningTargetRemainingMs = signal(0);
  readonly meaningTargetPrompt = signal('');
  readonly meaningChoices = signal<MeaningChoice[]>([]);
  readonly meaningMeteorMotions = signal<Record<string, MeaningMeteorMotion>>({});
  readonly meaningShipAngle = signal(0);
  readonly meaningShot = signal<{
    id: number;
    choiceId: string;
    x: number;
    y: number;
    kind: 'correct' | 'wrong';
    points: number;
  } | null>(null);
  readonly meaningFeedbackKind = signal<'correct' | 'wrong' | 'timeout' | null>(null);
  readonly meaningResolving = signal(false);
  readonly meaningLevelResult = signal<'PASSED' | 'FAILED' | null>(null);
  private meaningMotionFrame: number | null = null;
  private meaningMotionLastAt = 0;
  private meaningMotionTargetId: string | null = null;
  private typingDraft: TypingDefenseConfig = defaultTypingDefenseConfig();
  private meaningDraft: MeaningBlastConfig = defaultMeaningBlastConfig();
  private shooterRun: ShooterRun | null = null;
  private shooterRunId = 0;
  private shooterEpoch = 0;
  private physicsTick = 0;
  private lastShooterConfig: ShooterConfig | null = null;
  private shooterWordOverride: WordDto[] | null = null;
  private requestedGame: string | null = null;
  private readonly arcadeAudio = new ArcadeAudio();
  private readonly shooterConfigHeading =
    viewChild<ElementRef<HTMLElement>>('shooterConfigHeading');
  private readonly shooterTurret = viewChild<ElementRef<HTMLInputElement>>('shooterTurret');
  private readonly meaningArena = viewChild<ElementRef<HTMLElement>>('meaningArena');
  private readonly shooterExitHeading = viewChild<ElementRef<HTMLElement>>('shooterExitHeading');
  private readonly shooterPauseHeading = viewChild<ElementRef<HTMLElement>>('shooterPauseHeading');
  private shooterFinished = false;
  private readonly summaryHeading = viewChild<ElementRef<HTMLElement>>('summaryHeading');
  private readonly exitReturnFocus = signal<HTMLElement | null>(null);
  private pendingTimeouts: ReturnType<typeof setTimeout>[] = [];

  currentQuizQuestion(): QuizQuestion | null {
    const questions = this.quizQuestions();
    const idx = this.quizIndex();
    return idx < questions.length ? questions[idx] : null;
  }

  currentShooterQuestion(): QuizQuestion | null {
    return this.shooterQuickTarget()?.question ?? null;
  }

  shooterQuickTarget(): { asteroidId: string; question: QuizQuestion } | null {
    const activeId = this.activeAsteroidId();
    const asteroids = this.fallingAsteroids();
    const asteroid =
      asteroids.find((item) => item.id === activeId) ?? [...asteroids].sort((a, b) => b.y - a.y)[0];
    if (!asteroid) return null;
    const question = this.questionForAsteroid(asteroid);
    if (!question) return null;
    return { asteroidId: asteroid.id, question };
  }

  private questionForAsteroid(asteroid: FallingAsteroid): QuizQuestion | null {
    const run = this.shooterRun;
    if (run?.mode === 'TYPING_DEFENSE') {
      return run.questions.find((item) => item.id === asteroid.questionId)?.question ?? null;
    }
    return this.shooterQuestions().find((item) => item.word.id === asteroid.wordObj.id) ?? null;
  }

  meaningStartBlocked(): boolean {
    return !meaningPoolReady(this.pool(), this.meaningAnswerCount);
  }

  meaningDistinctCount(): number {
    return distinctMeaningCount(this.pool());
  }

  setShooterMode(mode: ShooterMode): void {
    this.captureModeDraft(this.shooterMode());
    this.shooterMode.set(mode);
    this.restoreShooterConfig(mode === 'MEANING_BLAST' ? this.meaningDraft : this.typingDraft);
  }

  openShooterHowTo(): void {
    this.shooterSettingsOpen.set(false);
    this.shooterHowToOpen.set(true);
  }

  closeShooterHowTo(): void {
    this.shooterHowToOpen.set(false);
  }

  openShooterSettings(): void {
    this.shooterHowToOpen.set(false);
    this.shooterSettingsOpen.set(true);
  }

  closeShooterSettings(): void {
    this.captureModeDraft(this.shooterMode());
    this.shooterSettingsOpen.set(false);
  }

  shooterConfigChip(): string {
    if (this.shooterMode() === 'MEANING_BLAST') {
      const speedKey =
        this.meaningSpeed === 'SLOW'
          ? 'vocabNext.games.shooter.meaning.slow'
          : this.meaningSpeed === 'FAST'
            ? 'vocabNext.games.shooter.meaning.fast'
            : 'vocabNext.games.shooter.meaning.medium';
      return `${this.meaningAnswerCount} · ${this.transloco.translate(speedKey)} · ${this.meaningDuration}s`;
    }
    return `${this.wordsPerGame} · ${this.transloco.translate('vocabNext.games.typingDefense.desktopLabel')}`;
  }

  private captureModeDraft(mode: ShooterMode): void {
    if (mode === 'MEANING_BLAST') this.meaningDraft = this.meaningConfigSnapshot();
    else this.typingDraft = this.typingConfigSnapshot();
  }

  private shooterConfigSnapshot(): ShooterConfig {
    return this.shooterMode() === 'MEANING_BLAST'
      ? this.meaningConfigSnapshot()
      : this.typingConfigSnapshot();
  }

  private meaningConfigSnapshot(): MeaningBlastConfig {
    return defaultMeaningBlastConfig({
      answerCount: this.meaningAnswerCount,
      initialSpeed: this.meaningSpeed,
      levelDurationSeconds: this.meaningDuration,
      soundEnabled: this.soundEnabled(),
      autoSpeak: this.autoSpeak(),
    });
  }

  private typingConfigSnapshot(): TypingDefenseConfig {
    return defaultTypingDefenseConfig({
      wordCount: this.wordsPerGame,
      direction: this.direction,
      soundEnabled: this.soundEnabled(),
      autoSpeak: this.autoSpeak(),
    });
  }

  private restoreShooterConfig(config: ShooterConfig | null): void {
    if (!config) return;
    this.shooterMode.set(config.mode);
    if (config.mode === 'MEANING_BLAST') {
      this.meaningDraft = { ...config };
      this.meaningAnswerCount = config.answerCount;
      this.meaningSpeed = config.initialSpeed;
      this.meaningDuration = config.levelDurationSeconds;
      return;
    }
    this.typingDraft = { ...config };
    this.wordsPerGame = config.wordCount;
    this.direction = config.direction;
  }

  summaryStars(): number {
    const acc = this.accuracy();
    if (acc >= 90) return 3;
    if (acc >= 70) return 2;
    return 1;
  }

  summaryRankKey(): string {
    const stars = this.summaryStars();
    if (stars === 3) return 'vocabNext.games.summary.rank3';
    if (stars === 2) return 'vocabNext.games.summary.rank2';
    return 'vocabNext.games.summary.rank1';
  }

  isPositive(value: number): boolean {
    return value > 0;
  }

  isNegative(value: number): boolean {
    return value < 0;
  }

  isAtLeast(value: number, minimum: number): boolean {
    return value >= minimum;
  }

  isAtMost(value: number, maximum: number): boolean {
    return value <= maximum;
  }

  comboHint(): string {
    return this.transloco.translate('vocabNext.games.comboHint');
  }

  comboAriaLabel(): string {
    return `${this.transloco.translate('vocabNext.games.combo')}: x${this.combo()}. ${this.comboHint()}`;
  }

  playAgainLabel(): string {
    const gameKey =
      this.lastActiveGame === 'SHOOTER'
        ? 'vocabNext.games.shooter.title'
        : this.lastActiveGame === 'TYPING'
          ? 'vocabNext.games.typingDefense.title'
          : this.lastActiveGame === 'MATCHING'
            ? 'vocabNext.games.matching.title'
            : this.lastActiveGame === 'DRAG_DROP'
              ? 'vocabNext.games.dragDrop.title'
              : 'vocabNext.games.quiz.title';
    return this.transloco.translate('vocabNext.games.playAgainNamed', {
      game: this.transloco.translate(gameKey),
    });
  }

  ngOnInit(): void {
    this.loadBestScores();
    this.loadPool();
    this.listenToQueryParams();
  }

  private listenToQueryParams(): void {
    const queryParams$ = this.route.queryParamMap ?? of(convertToParamMap({}));
    queryParams$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((params) => {
      this.requestedGame = params.get('game');
      this.tryHonorRequestedGame();
    });
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this.onVisibilityChange);
      this.destroyRef.onDestroy(() => {
        document.removeEventListener('visibilitychange', this.onVisibilityChange);
      });
    }
  }

  private readonly onVisibilityChange = (): void => {
    if (typeof document === 'undefined') return;
    if (
      document.hidden &&
      (this.gameKind() === 'SHOOTER' || this.gameKind() === 'TYPING') &&
      (this.shooterPhase() === 'PLAYING' || this.shooterPhase() === 'LEVEL_TRANSITION')
    ) {
      this.pauseShooter('BACKGROUND');
    }
  };

  private tryHonorRequestedGame(): void {
    const gameParam = this.requestedGame?.toUpperCase() ?? '';
    if (!gameParam) {
      if (this.gameKind() !== 'MENU') {
        this.stopTimer();
        this.studyAudio.stop();
        this.clearShooterRun();
        this.gameKind.set('MENU');
      }
      return;
    }
    if (
      gameParam !== 'SHOOTER' &&
      gameParam !== 'TYPING' &&
      gameParam !== 'QUIZ' &&
      gameParam !== 'MATCHING' &&
      gameParam !== 'DRAG_DROP'
    ) {
      return;
    }
    if (this.pool().length < 4 || this.loading()) return;
    if (this.gameKind() === gameParam) return;
    if (this.gameKind() === 'SUMMARY' && this.lastActiveGame === gameParam) return;
    this.launchGame(gameParam);
  }

  launchGame(game: ActiveGameKind): void {
    this.guideGame.set(null);
    if (game === 'SHOOTER') this.startShooter('MEANING_BLAST');
    else if (game === 'TYPING') {
      this.lastActiveGame = 'TYPING';
      this.clearShooterRun();
      this.gameKind.set('TYPING');
      this.syncGameQueryParam('typing');
    } else if (game === 'QUIZ') this.startQuiz();
    else if (game === 'MATCHING') this.startMatching();
    else if (game === 'DRAG_DROP') this.startDragDrop();
  }

  openHowTo(kind: ActiveGameKind): void {
    const entry = this.gameCatalog.find((game) => game.kind === kind) ?? null;
    if (!entry) return;
    if (kind === 'SHOOTER') this.setShooterMode('MEANING_BLAST');
    this.howToReturnFocus =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    this.guideGame.set(entry);
    const dialog = this.howToDialog()?.nativeElement;
    if (dialog && !dialog.open && typeof dialog.showModal === 'function') {
      dialog.showModal();
    }
  }

  closeHowTo(): void {
    const dialog = this.howToDialog()?.nativeElement;
    if (dialog?.open && typeof dialog.close === 'function') dialog.close();
    this.onHowToClosed();
  }

  onHowToClosed(): void {
    if (!this.guideGame()) return;
    this.guideGame.set(null);
    const returnFocus = this.howToReturnFocus;
    this.howToReturnFocus = null;
    returnFocus?.focus();
  }

  onHowToBackdrop(event: MouseEvent): void {
    if (event.target === this.howToDialog()?.nativeElement) this.closeHowTo();
  }

  playFromGuide(): void {
    const kind = this.guideGame()?.kind;
    if (!kind) return;
    this.howToReturnFocus = null;
    const dialog = this.howToDialog()?.nativeElement;
    if (dialog?.open && typeof dialog.close === 'function') dialog.close();
    this.launchGame(kind);
  }

  private syncGameQueryParam(game: string | null): void {
    const current = this.requestedGame ?? this.route.snapshot.queryParamMap?.get('game');
    const target = game ? game.toLowerCase() : null;
    if ((current?.toLowerCase() ?? null) !== target) {
      this.router.navigate([], {
        relativeTo: this.route,
        queryParams: { game: target },
        queryParamsHandling: 'merge',
      });
    }
  }

  @HostListener('window:keydown', ['$event'])
  onKeyDown(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      if (this.guideGame()) {
        event.preventDefault();
        this.closeHowTo();
        return;
      }
      if (this.gameKind() === 'TYPING' && this.shooterRun && this.activeAsteroidId()) {
        event.preventDefault();
        const cancelled = cancelTypingProgress(this.shooterRun, this.activeAsteroidId());
        this.shooterRun = cancelled.run;
        this.activeAsteroidId.set(null);
        this.shooterTypedInput.set('');
        this.projectShooter(cancelled.run);
        return;
      }
      if (this.gameKind() === 'SHOOTER' || this.gameKind() === 'TYPING') {
        event.preventDefault();
        this.handleShooterEscape();
        return;
      }
      if (this.gameKind() !== 'MENU' && this.gameKind() !== 'SUMMARY') {
        event.preventDefault();
        this.exitGame();
        return;
      }
    }

    const targetTag = (event.target as HTMLElement | null)?.tagName;
    if (targetTag === 'INPUT' || targetTag === 'SELECT' || targetTag === 'TEXTAREA') {
      return;
    }

    if (event.key === 'Backspace') {
      if (this.gameKind() === 'DRAG_DROP') {
        event.preventDefault();
        this.popScrambleLetter();
        return;
      }
      if (this.gameKind() === 'TYPING' && this.shooterRun) {
        event.preventDefault();
        const updated = removeLastTypedCharacter(this.shooterRun, this.activeAsteroidId());
        if (updated) {
          this.shooterRun = updated;
          this.projectShooter(updated);
        }
        return;
      }
      if (this.gameKind() !== 'MENU') {
        event.preventDefault();
        return;
      }
    }

    if (this.gameKind() === 'QUIZ') {
      const keyNum = Number(event.key);
      if (keyNum >= 1 && keyNum <= 4) {
        const q = this.currentQuizQuestion();
        if (q && this.quizSelectedChoice() === null && q.choices[keyNum - 1]) {
          event.preventDefault();
          this.answerQuiz(q.choices[keyNum - 1], q.correctAnswer);
        }
      }
      return;
    }

    if (this.gameKind() === 'MATCHING') {
      const keyNum = Number(event.key);
      if (keyNum >= 1 && keyNum <= 5) {
        const card = this.visibleWordCards()[keyNum - 1];
        if (card && !card.matched) {
          event.preventDefault();
          this.clickMatchCard(card);
        }
      } else if (event.key >= '6' && event.key <= '9') {
        const card = this.visibleMeaningCards()[Number(event.key) - 6];
        if (card && !card.matched) {
          event.preventDefault();
          this.clickMatchCard(card);
        }
      } else if (event.key === '0') {
        const card = this.visibleMeaningCards()[4];
        if (card && !card.matched) {
          event.preventDefault();
          this.clickMatchCard(card);
        }
      }
      return;
    }

    if (this.gameKind() === 'DRAG_DROP') {
      if (event.key === 'Backspace') {
        event.preventDefault();
        this.popScrambleLetter();
        return;
      }
      if (event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
        const ch = event.key.toLowerCase();
        const availableTile = this.scrambleTiles().find(
          (t) => !t.used && t.char.toLowerCase() === ch,
        );
        if (availableTile) {
          event.preventDefault();
          this.tapScrambleTile(availableTile.index);
        }
      }
      return;
    }

    if (this.gameKind() === 'SHOOTER' || this.gameKind() === 'TYPING') {
      if (this.shooterPhase() !== 'PLAYING' || event.repeat) return;
      const keyNum = Number(event.key);
      if (this.shooterMode() === 'MEANING_BLAST') {
        if (keyNum >= 1 && keyNum <= this.meaningChoices().length) {
          const choice = this.meaningChoices()[keyNum - 1];
          if (choice) {
            event.preventDefault();
            this.selectMeaningOption(choice.id);
          }
        }
        return;
      }
      if (event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
        event.preventDefault();
        this.processSpaceTypingChar(event.key);
      }
    }
  }

  toggleSound(): void {
    this.soundEnabled.update((v) => !v);
    if (this.soundEnabled()) {
      this.playArcadeTone('select');
    }
  }

  toggleAutoSpeak(): void {
    this.autoSpeak.update((v) => !v);
  }

  speakWord(word: WordDto): void {
    const audioUrl = safeMediaUrl(word.audioUrl || word.audioUsUrl || word.audioUkUrl);
    if (audioUrl) {
      this.studyAudio.play(audioUrl);
    } else {
      this.studyAudio.speak(word.word, 'en-US');
    }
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
            this.tryHonorRequestedGame();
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
          this.tryHonorRequestedGame();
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
    this.studyAudio.stop();
    void this.arcadeAudio.close();
  }

  backUrl(): string[] {
    const slug = this.route.snapshot.paramMap.get('slug');
    const wordSetId = this.route.snapshot.paramMap.get('wordSetId');
    if (slug && wordSetId) return ['/vocab', slug, wordSetId];
    if (slug) return ['/vocab', slug];
    return ['/vocab'];
  }

  exitGame(): void {
    if (this.gameKind() === 'TYPING') {
      this.leaveToMenu();
      return;
    }
    if (this.gameKind() === 'SHOOTER' && this.shooterPhase() !== 'CONFIG') {
      this.requestShooterExit();
      return;
    }
    this.leaveToMenu();
  }

  private leaveToMenu(): void {
    this.stopTimer();
    this.studyAudio.stop();
    this.clearShooterRun();
    this.gameKind.set('MENU');
    this.syncGameQueryParam(null);
  }

  private resetCommonStats(): void {
    this.score.set(0);
    this.combo.set(1);
    this.maxCombo.set(1);
    this.lives.set(3);
    this.elapsedSeconds.set(0);
    this.isNewRecord.set(false);
    this.roundHistory.set([]);
    this.correctAnswersCount = 0;
    this.totalQuestionsAttempted = 0;
    this.startTimer();
  }

  private startTimer(): void {
    this.stopElapsedOnly();
    this.timerInterval = setInterval(() => {
      if (
        (this.gameKind() === 'SHOOTER' || this.gameKind() === 'TYPING') &&
        this.shooterPhase() !== 'PLAYING'
      )
        return;
      this.elapsedSeconds.update((s) => s + 1);
    }, 1000);
  }

  private stopTimer(): void {
    this.stopElapsedOnly();
    if (this.subTimerInterval) {
      clearInterval(this.subTimerInterval);
      this.subTimerInterval = null;
    }
    this.stopSpaceLoop();
    if (this.matchFeedbackTimer) {
      clearTimeout(this.matchFeedbackTimer);
      this.matchFeedbackTimer = null;
    }
    this.pendingTimeouts.forEach((handle) => clearTimeout(handle));
    this.pendingTimeouts = [];
  }

  private finishGame(tone: 'victory' | 'wrong' | 'none' = 'victory'): void {
    if (this.gameKind() === 'SUMMARY') return;
    this.stopTimer();
    const acc =
      this.totalQuestionsAttempted > 0
        ? Math.round((this.correctAnswersCount / this.totalQuestionsAttempted) * 100)
        : 100;
    this.accuracy.set(acc);
    this.saveBestScoreIfHigher(this.lastActiveGame, this.score());
    if (tone !== 'none') this.playArcadeTone(tone);
    this.gameKind.set('SUMMARY');
  }

  restartCurrentGame(): void {
    if (this.lastActiveGame === 'QUIZ') this.startQuiz();
    else if (this.lastActiveGame === 'MATCHING') this.startMatching();
    else if (this.lastActiveGame === 'DRAG_DROP') this.startDragDrop();
    else if (this.lastActiveGame === 'SHOOTER' || this.lastActiveGame === 'TYPING')
      this.replayShooter();
  }

  // =========================================================================
  // GAME 2: CONTEXT CLOZE BLITZ (CLOZEMASTER / KURDLINGO FILLBLANK)
  // =========================================================================
  startQuiz(): void {
    this.lastActiveGame = 'QUIZ';
    const override = this.quizWordOverride;
    this.quizWordOverride = null;
    this.resetCommonStats();
    const source = override && override.length > 0 ? [...override] : this.slicePool();
    if (override) {
      this.shuffle(source);
    }
    const questions = source.map((word) => this.buildQuestion(word, this.pool(), true));
    this.quizQuestions.set(questions);
    this.quizIndex.set(0);
    this.quizSelectedChoice.set(null);
    this.quizFeedbackText.set('');
    this.quizPointsAwarded.set(0);
    this.quizFeedbackKind.set(null);
    this.applyQuizPace();
    this.gameKind.set('QUIZ');
    this.syncGameQueryParam('quiz');
    this.startQuizQuestionCountdown();
  }

  /** Restart quiz or shooter using only words marked incorrect in the current round. */
  reviewMissedWords(): void {
    const missed = this.uniqueMissedWords();
    if (missed.length === 0) return;
    if (this.lastActiveGame === 'QUIZ') {
      this.quizWordOverride = missed;
      this.startQuiz();
      return;
    }
    if (this.lastActiveGame === 'SHOOTER' || this.lastActiveGame === 'TYPING') {
      this.shooterWordOverride = missed;
      this.beginShooterCountdown();
    }
  }

  private quizLimitForPace(): number {
    if (this.quizPace === 'practice') return 0;
    if (this.quizPace === 'challenge12') return 12;
    return QUIZ_TIME_LIMIT_SECONDS;
  }

  private applyQuizPace(): void {
    const seconds = this.quizLimitForPace();
    this.quizUnlimited.set(seconds <= 0);
    this.quizTimeLimitSeconds.set(seconds > 0 ? seconds : QUIZ_TIME_LIMIT_SECONDS);
    this.quizTimePercent.set(100);
    this.quizSecondsLeft.set(seconds > 0 ? seconds : 0);
  }

  quizFeedbackIcon(): string {
    const kind = this.quizFeedbackKind();
    if (kind === 'correct') return '\u2713';
    if (kind === 'timeout') return '\u23f1';
    if (kind === 'wrong') return '\u2717';
    return '';
  }

  /** Short sentence or gloss shown under the verdict when the word has one. */
  private quizAnswerDetail(question: QuizQuestion | null): string {
    if (!question) return '';
    const sentence = question.word.exampleSentence?.trim();
    if (sentence) return sentence;
    const meaning = question.word.meaning?.trim();
    if (meaning && meaning !== question.correctAnswer && meaning !== question.prompt) {
      return meaning;
    }
    return '';
  }

  /** Practice leaves the verdict on screen longer; challenge keeps the existing timings. */
  private quizAdvanceMs(isCorrect: boolean): number {
    if (this.quizPace === 'practice') {
      return isCorrect ? 1800 : 2800;
    }
    return isCorrect ? FEEDBACK_CORRECT_MS : FEEDBACK_WRONG_MS;
  }

  private startQuizQuestionCountdown(): void {
    if (this.subTimerInterval) {
      clearInterval(this.subTimerInterval);
      this.subTimerInterval = null;
    }
    const seconds = this.quizLimitForPace();
    this.applyQuizPace();
    if (seconds <= 0) {
      this.quizTimeRemainingMs = 0;
      return;
    }
    this.quizTimeRemainingMs = seconds * 1000;
    this.subTimerInterval = setInterval(() => {
      if (this.gameKind() !== 'QUIZ' || this.quizSelectedChoice() !== null) {
        return;
      }
      this.quizTimeRemainingMs = Math.max(0, this.quizTimeRemainingMs - QUIZ_TICK_MS);
      const totalMs = seconds * 1000;
      this.quizTimePercent.set(Math.round((this.quizTimeRemainingMs / totalMs) * 100));
      this.quizSecondsLeft.set(Math.ceil(this.quizTimeRemainingMs / 1000));
      if (this.quizTimeRemainingMs <= 0) {
        const q = this.currentQuizQuestion();
        if (q) {
          this.answerQuiz('__TIMEOUT__', q.correctAnswer);
        }
      }
    }, QUIZ_TICK_MS);
  }

  answerQuiz(choice: string, correct: string): void {
    if (this.quizSelectedChoice() !== null) return;
    this.quizSelectedChoice.set(choice);
    this.totalQuestionsAttempted += 1;

    const currentQ = this.currentQuizQuestion();
    const isCorrect = choice === correct;
    this.quizPointsAwarded.set(isCorrect ? 100 * this.combo() : 0);

    if (currentQ) {
      this.recordWordOutcome(currentQ.word, isCorrect);
    }

    if (isCorrect) {
      this.correctAnswersCount += 1;
      const pts = 100 * this.combo();
      this.score.update((s) => s + pts);
      this.combo.update((c) => {
        const nextCombo = Math.min(c + 1, 5);
        if (nextCombo > this.maxCombo()) this.maxCombo.set(nextCombo);
        return nextCombo;
      });
      this.quizFeedbackKind.set('correct');
      const detail = this.quizAnswerDetail(currentQ);
      this.quizFeedbackText.set(
        detail
          ? this.transloco.translate('vocabNext.games.feedback.correctDetail', {
              answer: correct,
              points: pts,
              combo: this.combo(),
              detail,
            })
          : this.transloco.translate('vocabNext.games.feedback.correct', {
              answer: correct,
              points: pts,
              combo: this.combo(),
            }),
      );
      this.playArcadeTone('correct');
    } else {
      this.combo.set(1);
      const timedOut = choice === '__TIMEOUT__';
      this.quizFeedbackKind.set(timedOut ? 'timeout' : 'wrong');
      const detail = this.quizAnswerDetail(currentQ);
      const key = timedOut
        ? detail
          ? 'vocabNext.games.feedback.timeoutDetail'
          : 'vocabNext.games.feedback.timeout'
        : detail
          ? 'vocabNext.games.feedback.wrongDetail'
          : 'vocabNext.games.feedback.wrong';
      this.quizFeedbackText.set(
        this.transloco.translate(key, { answer: correct, detail: detail ?? '' }),
      );
      this.playArcadeTone('wrong');
    }

    // Reveal and pronounce the correct word once for every outcome, never before answering.
    if (currentQ && this.autoSpeak()) this.speakWord(currentQ.word);

    const advanceMs = this.quizAdvanceMs(isCorrect);
    const advanceHandle = setTimeout(() => {
      if (this.gameKind() !== 'QUIZ') return;
      const nextIdx = this.quizIndex() + 1;
      if (nextIdx >= this.quizQuestions().length) {
        this.finishGame();
      } else {
        this.quizIndex.set(nextIdx);
        this.quizSelectedChoice.set(null);
        this.quizFeedbackText.set('');
        this.quizFeedbackKind.set(null);
        this.startQuizQuestionCountdown();
      }
    }, advanceMs);
    this.pendingTimeouts.push(advanceHandle);
  }

  // =========================================================================
  // GAME 3: DUOLINGO MATCH MADNESS (5-ROW CONTINUOUS REFILL)
  // =========================================================================
  startMatching(): void {
    this.lastActiveGame = 'MATCHING';
    this.resetCommonStats();
    const fullPool = this.slicePool();
    const initialBoard = fullPool.slice(0, Math.min(5, fullPool.length));
    this.matchRefillQueue = fullPool.slice(initialBoard.length);
    this.totalMatchPairsCount.set(fullPool.length);
    this.matchedPairsCount.set(0);

    const wordCards: MatchCard[] = [];
    const meaningCards: MatchCard[] = [];

    initialBoard.forEach((w) => {
      wordCards.push({
        id: `w-${w.id}`,
        text: w.word,
        pairId: w.id,
        type: 'word',
        matched: false,
        selected: false,
        error: false,
        ipa: w.pronunciation,
        partOfSpeech: w.partOfSpeech,
        wordObj: w,
      });
      meaningCards.push({
        id: `m-${w.id}`,
        text: w.meaning,
        pairId: w.id,
        type: 'meaning',
        matched: false,
        selected: false,
        error: false,
        wordObj: w,
      });
    });

    this.shuffle(wordCards);
    this.shuffle(meaningCards);
    this.matchCards.set([...wordCards, ...meaningCards]);
    this.selectedFirstCard = null;
    this.matchFeedbackText.set('');
    this.matchFeedbackKind.set(null);
    this.totalQuestionsAttempted = fullPool.length;
    this.gameKind.set('MATCHING');
    this.syncGameQueryParam('matching');
  }

  clickMatchCard(card: MatchCard): void {
    if (card.matched) return;
    const cards = this.matchCards();

    if (!this.selectedFirstCard) {
      this.selectedFirstCard = card;
      this.playArcadeTone('select');
      if (card.type === 'word' && card.wordObj && this.autoSpeak()) {
        this.speakWord(card.wordObj);
      }
      this.matchCards.set(cards.map((c) => (c.id === card.id ? { ...c, selected: true } : c)));
      return;
    }

    const first = this.selectedFirstCard;
    if (first.id === card.id) {
      this.selectedFirstCard = null;
      this.matchCards.set(cards.map((c) => (c.id === card.id ? { ...c, selected: false } : c)));
      return;
    }

    if (first.type === card.type) {
      this.selectedFirstCard = card;
      this.playArcadeTone('select');
      this.matchCards.set(cards.map((c) => ({ ...c, selected: c.id === card.id })));
      return;
    }

    if (first.pairId === card.pairId && first.type !== card.type) {
      // MATCH!
      const matchedPairId = card.pairId;
      this.correctAnswersCount += 1;
      this.matchedPairsCount.update((n) => n + 1);
      this.score.update((s) => s + 100);
      this.combo.update((c) => {
        const nextCombo = Math.min(c + 1, 5);
        if (nextCombo > this.maxCombo()) this.maxCombo.set(nextCombo);
        return nextCombo;
      });
      this.playArcadeTone('correct');
      this.matchFeedbackKind.set('correct');
      this.matchFeedbackText.set(
        this.transloco.translate('vocabNext.games.feedback.match', {
          word: first.type === 'word' ? first.text : card.text,
          meaning: first.type === 'meaning' ? first.text : card.text,
          combo: this.combo(),
        }),
      );
      this.clearMatchFeedbackLater(FEEDBACK_CORRECT_MS);
      if (card.wordObj) {
        this.recordWordOutcome(card.wordObj, true);
      }

      this.matchCards.set(
        cards.map((c) =>
          c.pairId === matchedPairId
            ? { ...c, matched: true, selected: false, justMatched: true }
            : c,
        ),
      );
      this.selectedFirstCard = null;

      // Duolingo Match Madness Continuous Slot Refill (from CodeWithOz/pair-master)
      if (this.matchRefillQueue.length > 0) {
        const nextWord = this.matchRefillQueue.shift()!;
        setTimeout(() => {
          if (this.gameKind() !== 'MATCHING') return;
          this.matchCards.set(
            this.matchCards().map((c) => {
              if (c.pairId !== matchedPairId) return c;
              if (c.type === 'word') {
                return {
                  id: `w-${nextWord.id}`,
                  text: nextWord.word,
                  pairId: nextWord.id,
                  type: 'word',
                  matched: false,
                  selected: false,
                  error: false,
                  ipa: nextWord.pronunciation,
                  partOfSpeech: nextWord.partOfSpeech,
                  wordObj: nextWord,
                };
              }
              return {
                id: `m-${nextWord.id}`,
                text: nextWord.meaning,
                pairId: nextWord.id,
                type: 'meaning',
                matched: false,
                selected: false,
                error: false,
                wordObj: nextWord,
              };
            }),
          );
        }, 420);
      } else if (this.matchCards().every((c) => c.matched)) {
        this.finishGame();
      }
    } else {
      // MISMATCH
      this.combo.set(1);
      this.score.update((s) => Math.max(0, s - 20));
      this.elapsedSeconds.update((s) => s + 2);
      this.playArcadeTone('wrong');
      this.matchFeedbackKind.set('wrong');
      this.matchFeedbackText.set(
        this.transloco.translate('vocabNext.games.feedback.mismatch', {
          word: first.type === 'word' ? first.text : card.text,
          meaning: first.type === 'meaning' ? first.text : card.text,
        }),
      );
      this.clearMatchFeedbackLater(MATCH_MISMATCH_MS);
      if (first.wordObj) {
        this.recordWordOutcome(first.wordObj, false);
      }
      this.matchCards.set(
        cards.map((c) => (c.id === first.id || c.id === card.id ? { ...c, error: true } : c)),
      );
      setTimeout(() => {
        this.matchCards.set(
          this.matchCards().map((c) =>
            c.id === first.id || c.id === card.id ? { ...c, selected: false, error: false } : c,
          ),
        );
        this.selectedFirstCard = null;
      }, MATCH_MISMATCH_MS);
    }
  }

  private clearMatchFeedbackLater(delayMs: number): void {
    if (this.matchFeedbackTimer) {
      clearTimeout(this.matchFeedbackTimer);
    }
    this.matchFeedbackTimer = setTimeout(() => {
      if (this.gameKind() !== 'MATCHING') return;
      this.matchFeedbackText.set('');
      this.matchFeedbackKind.set(null);
    }, delayMs);
  }

  // =========================================================================
  // GAME 4: WORD SCRAMBLE / ANAGRAM BUILDER (WITH 3D GHOST SLOTS)
  // =========================================================================
  startDragDrop(): void {
    this.lastActiveGame = 'DRAG_DROP';
    this.resetCommonStats();
    const pool = this.slicePool().slice(0, 8);
    const slots: DragSlot[] = pool.map((w) => {
      const cloze = this.extractSentenceCloze(w.exampleSentence, w.word);
      return {
        pairId: w.id,
        label: w.meaning,
        placedWordId: null,
        placedText: null,
        correct: null,
        sentenceBefore: cloze.before,
        sentenceAfter: cloze.after,
        hasContextSentence: cloze.found,
        ipa: w.pronunciation,
        partOfSpeech: w.partOfSpeech,
        wordObj: w,
      };
    });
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
    this.scrambleIndex.set(0);
    this.initScrambleWord(0);
    this.gameKind.set('DRAG_DROP');
    this.syncGameQueryParam('drag_drop');
  }

  private initScrambleWord(idx: number): void {
    const slots = this.dragSlots();
    if (idx >= slots.length) {
      this.finishGame();
      return;
    }
    const wordStr = slots[idx].wordObj?.word ?? '';
    const chars = wordStr.split('');
    const tiles: ScrambleTile[] = chars.map((char, index) => ({
      index,
      char,
      used: false,
    }));
    this.shuffle(tiles);
    // Avoid identical order for words longer than 1 char
    if (tiles.length > 1 && tiles.map((t) => t.char).join('') === wordStr) {
      const first = tiles[0];
      tiles[0] = tiles[tiles.length - 1];
      tiles[tiles.length - 1] = first;
    }
    this.scrambleTiles.set(tiles);
    this.scrambleSelectedIndices.set([]);
    this.scrambleStatus.set('IDLE');
    this.scrambleFeedbackText.set('');
  }

  tapScrambleTile(tileIndex: number): void {
    if (this.scrambleStatus() !== 'IDLE') return;
    const tiles = this.scrambleTiles();
    const tile = tiles.find((t) => t.index === tileIndex);
    if (!tile || tile.used) return;

    this.playArcadeTone('select');
    const updatedTiles = tiles.map((t) => (t.index === tileIndex ? { ...t, used: true } : t));
    const nextSelected = [...this.scrambleSelectedIndices(), tileIndex];
    this.scrambleTiles.set(updatedTiles);
    this.scrambleSelectedIndices.set(nextSelected);

    const slot = this.currentScrambleSlot();
    const targetWord = slot?.wordObj?.word ?? '';
    if (nextSelected.length === targetWord.length) {
      this.evaluateScrambleWord(nextSelected, updatedTiles, slot!);
    }
  }

  removeScrambleLetterAt(pos: number): void {
    if (this.scrambleStatus() !== 'IDLE') return;
    const selected = this.scrambleSelectedIndices();
    if (pos < 0 || pos >= selected.length) return;
    const tileIdx = selected[pos];
    this.playArcadeTone('select');
    this.scrambleSelectedIndices.set(selected.filter((_, i) => i !== pos));
    this.scrambleTiles.set(
      this.scrambleTiles().map((t) => (t.index === tileIdx ? { ...t, used: false } : t)),
    );
  }

  popScrambleLetter(): void {
    const selected = this.scrambleSelectedIndices();
    if (selected.length > 0) {
      this.removeScrambleLetterAt(selected.length - 1);
    }
  }

  shuffleScrambleTiles(): void {
    if (this.scrambleStatus() !== 'IDLE') return;
    const copy = [...this.scrambleTiles()];
    this.shuffle(copy);
    this.scrambleTiles.set(copy);
    this.playArcadeTone('select');
  }

  giveScrambleHint(): void {
    if (this.scrambleStatus() !== 'IDLE') return;
    const slot = this.currentScrambleSlot();
    const targetWord = slot?.wordObj?.word ?? '';
    const nextPos = this.scrambleSelectedIndices().length;
    if (nextPos >= targetWord.length) return;

    const neededChar = targetWord[nextPos].toLowerCase();
    const matchingTile = this.scrambleTiles().find(
      (t) => !t.used && t.char.toLowerCase() === neededChar,
    );
    if (matchingTile) {
      this.tapScrambleTile(matchingTile.index);
    }
  }

  private evaluateScrambleWord(
    selectedIndices: number[],
    tiles: ScrambleTile[],
    slot: DragSlot,
  ): void {
    const targetWord = slot.wordObj?.word ?? '';
    const builtWord = selectedIndices
      .map((idx) => tiles.find((t) => t.index === idx)?.char ?? '')
      .join('');

    const isCorrect = builtWord.toLowerCase() === targetWord.toLowerCase();
    if (isCorrect) {
      this.scrambleStatus.set('CORRECT');
      this.correctAnswersCount += 1;
      this.score.update((s) => s + 100 * this.combo());
      this.combo.update((c) => {
        const nextCombo = Math.min(c + 1, 5);
        if (nextCombo > this.maxCombo()) this.maxCombo.set(nextCombo);
        return nextCombo;
      });
      this.scrambleFeedbackText.set(
        this.transloco.translate('vocabNext.games.feedback.correct', {
          answer: targetWord,
          points: 100 * this.combo(),
          combo: this.combo(),
        }),
      );
      this.playArcadeTone('correct');
      if (slot.wordObj) {
        this.recordWordOutcome(slot.wordObj, true);
        if (this.autoSpeak()) {
          this.speakWord(slot.wordObj);
        }
      }
      setTimeout(() => {
        if (this.gameKind() !== 'DRAG_DROP') return;
        const next = this.scrambleIndex() + 1;
        this.scrambleIndex.set(next);
        this.initScrambleWord(next);
      }, FEEDBACK_CORRECT_MS);
    } else {
      this.scrambleStatus.set('WRONG');
      this.combo.set(1);
      this.scrambleFeedbackText.set(
        this.transloco.translate('vocabNext.games.feedback.scrambleWrong', { answer: targetWord }),
      );
      this.playArcadeTone('wrong');
      if (slot.wordObj) {
        this.recordWordOutcome(slot.wordObj, false);
      }
      setTimeout(() => {
        if (this.gameKind() !== 'DRAG_DROP') return;
        this.scrambleStatus.set('IDLE');
        this.scrambleFeedbackText.set('');
        this.scrambleSelectedIndices.set([]);
        this.scrambleTiles.set(this.scrambleTiles().map((t) => ({ ...t, used: false })));
      }, FEEDBACK_WRONG_MS);
    }
  }

  // Legacy compatibility helpers for Drag & Drop programmatic tests
  selectChip(chip: DragChip): void {
    if (chip.used) return;
    this.selectedChipItem = chip;
    this.dragChips.set(this.dragChips().map((c) => ({ ...c, selected: c.pairId === chip.pairId })));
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

  // =========================================================================
  // GAME 1: SPACE ASTEROID DEFENSE
  // =========================================================================
  startShooter(mode: ShooterMode = 'MEANING_BLAST'): void {
    this.lastActiveGame = mode === 'MEANING_BLAST' ? 'SHOOTER' : 'TYPING';
    this.setShooterMode(mode);
    this.lastShooterConfig = null;
    this.invalidateShooterEpoch();
    this.stopSpaceLoop();
    this.shooterWordOverride = null;
    this.shooterPhase.set('CONFIG');
    this.shooterFinished = false;
    this.shooterCountdown.set(3);
    this.shooterPauseReason.set(null);
    this.shooterRun = null;
    this.fallingAsteroids.set([]);
    this.shooterQuestions.set([]);
    this.shooterFeedbackText.set('');
    this.shooterShotState.set('IDLE');
    this.gameKind.set(mode === 'MEANING_BLAST' ? 'SHOOTER' : 'TYPING');
    this.syncGameQueryParam(mode === 'MEANING_BLAST' ? 'shooter' : 'typing');
    queueMicrotask(() => this.shooterConfigHeading()?.nativeElement.focus());
  }

  directionLabel(): string {
    const key =
      this.direction === 'EN_VI'
        ? 'vocabNext.games.directionEnVi'
        : this.direction === 'VI_EN'
          ? 'vocabNext.games.directionViEn'
          : 'vocabNext.games.directionRandom';
    return this.transloco.translate(key);
  }

  shooterCountdownLabel(): string {
    return this.shooterCountdown() > 0
      ? String(this.shooterCountdown())
      : this.transloco.translate('vocabNext.games.shooter.go');
  }

  meaningSecondsLeft(): number {
    return Math.ceil(this.meaningRemainingMs() / 1000);
  }

  meaningTargetPercent(): number {
    const run = this.shooterRun;
    if (run?.mode !== 'MEANING_BLAST' || !run.target) return 0;
    const total = Math.max(1, run.target.endsAtMs - run.target.startedAtMs);
    return Math.max(0, Math.min(100, (this.meaningTargetRemainingMs() / total) * 100));
  }

  meaningMeteorMotion(choiceId: string): MeaningMeteorMotion | null {
    return this.meaningMeteorMotions()[choiceId] ?? null;
  }

  meaningParticleX(angle: number): string {
    return `${Math.cos((angle * Math.PI) / 180) * 46}px`;
  }

  meaningParticleY(angle: number): string {
    return `${Math.sin((angle * Math.PI) / 180) * 46}px`;
  }

  shooterSummaryLine(): string {
    if (this.shooterMode() !== 'MEANING_BLAST') {
      return this.transloco.translate('vocabNext.games.shooter.summary.typing');
    }
    const resultKey =
      this.meaningLevelResult() === 'PASSED'
        ? 'vocabNext.games.shooter.summary.passed'
        : 'vocabNext.games.shooter.summary.failed';
    return this.transloco.translate('vocabNext.games.shooter.summary.meaning', {
      level: this.meaningLevel(),
      result: this.transloco.translate(resultKey),
    });
  }

  recordTypingBest(score: number): void {
    this.saveBestScoreIfHigher('TYPING', score);
  }

  lobbyBest(kind: ActiveGameKind): number {
    if (kind === 'SHOOTER') {
      if (this.shooterMode() === 'TYPING_DEFENSE') {
        return this.bestScores().SHOOTER_TYPING_DEFENSE ?? this.bestScores().SHOOTER ?? 0;
      }
      return this.bestScores().SHOOTER_MEANING_BLAST ?? 0;
    }
    if (kind === 'TYPING') {
      return Math.max(
        this.bestScores().TYPING ?? 0,
        this.bestScores().SHOOTER_TYPING_DEFENSE ?? this.bestScores().SHOOTER ?? 0,
      );
    }
    return this.bestScores()[kind] ?? 0;
  }

  beginShooterCountdown(): void {
    this.lastActiveGame = this.shooterMode() === 'MEANING_BLAST' ? 'SHOOTER' : 'TYPING';
    const epoch = this.invalidateShooterEpoch();
    this.stopSpaceLoop();
    const override = this.shooterWordOverride;
    this.shooterWordOverride = null;
    const config = this.lastShooterConfig
      ? {
          ...this.lastShooterConfig,
          soundEnabled: this.soundEnabled(),
          autoSpeak: this.autoSpeak(),
        }
      : this.shooterConfigSnapshot();
    if (!override) this.lastShooterConfig = this.shooterConfigSnapshot();
    const activeConfig = this.lastShooterConfig ?? config;
    if (
      activeConfig.mode === 'MEANING_BLAST' &&
      !meaningPoolReady(this.pool(), activeConfig.answerCount)
    ) {
      this.shooterMode.set('MEANING_BLAST');
      return;
    }
    const source =
      override && override.length > 0
        ? [...override]
        : activeConfig.mode === 'MEANING_BLAST'
          ? [...this.pool()]
          : this.slicePool();
    if (override || activeConfig.mode === 'MEANING_BLAST') this.shuffle(source);
    this.shooterRunId += 1;
    const run =
      activeConfig.mode === 'MEANING_BLAST'
        ? createMeaningBlastRun(source, activeConfig, this.shooterRunId)
        : createShooterRun(
            source.map((word) =>
              this.buildQuestion(word, this.pool().length ? this.pool() : source),
            ),
            activeConfig,
            this.shooterRunId,
          );
    this.shooterRun = run;
    this.projectShooter(run);
    this.score.set(0);
    this.combo.set(run.mode === 'TYPING_DEFENSE' ? 1 : 0);
    this.maxCombo.set(run.mode === 'TYPING_DEFENSE' ? 1 : 0);
    this.elapsedSeconds.set(0);
    this.isNewRecord.set(false);
    this.roundHistory.set([]);
    this.correctAnswersCount = 0;
    this.totalQuestionsAttempted = 0;
    this.meaningResolving.set(false);
    this.meaningLevelResult.set(null);
    this.stopTimer();
    this.lives.set(run.mode === 'TYPING_DEFENSE' ? run.lives : 0);
    this.gameKind.set(run.mode === 'MEANING_BLAST' ? 'SHOOTER' : 'TYPING');
    this.syncGameQueryParam(run.mode === 'MEANING_BLAST' ? 'shooter' : 'typing');
    this.shooterPhase.set('COUNTDOWN');
    this.shooterCountdown.set(activeConfig.countdownSeconds);
    this.armCountdown(epoch, activeConfig.countdownSeconds);
  }

  replayShooter(): void {
    this.shooterWordOverride = null;
    this.restoreShooterConfig(this.lastShooterConfig);
    this.beginShooterCountdown();
  }

  private armCountdown(epoch: number, seconds: number): void {
    for (let step = 1; step <= seconds; step += 1) {
      this.scheduleForEpoch(epoch, step * 1000, () => {
        if (this.shooterPhase() !== 'COUNTDOWN' || !this.shooterRun) return;
        const next = seconds - step;
        this.shooterCountdown.set(next);
        if (next > 0) return;
        const playing = beginPlaying(this.shooterRun, Date.now());
        this.shooterRun = playing;
        this.shooterPhase.set('PLAYING');
        this.projectShooter(playing);
        if (playing.mode === 'MEANING_BLAST') {
          this.speakMeaningPrompt(playing);
          this.startMeaningMotion(playing);
          this.startMeaningClock(epoch);
        } else {
          this.startElapsedTimer();
          this.scheduleForEpoch(epoch, 80, () => {
            if (this.shooterPhase() !== 'PLAYING') return;
            this.startSpacePhysicsLoop(epoch);
          });
          queueMicrotask(() => this.shooterTurret()?.nativeElement.focus());
        }
      });
    }
  }

  pauseShooter(reason: 'USER' | 'BACKGROUND' | 'EXIT'): void {
    if (!this.shooterRun) return;
    if (this.shooterPhase() !== 'PLAYING' && this.shooterPhase() !== 'LEVEL_TRANSITION') return;
    this.studyAudio.stop();
    this.stopSpaceLoop();
    this.stopElapsedOnly();
    const prior = this.shooterPhase();
    const now = Date.now();
    const paused =
      reason === 'EXIT'
        ? requestExit(this.shooterRun, now)
        : pauseRun(this.shooterRun, reason, now);
    this.shooterRun = {
      ...paused,
      resumePhase: prior,
      phase: reason === 'EXIT' ? 'EXIT_CONFIRM' : 'PAUSED',
    };
    this.shooterPhase.set(this.shooterRun.phase);
    this.shooterPauseReason.set(reason === 'EXIT' ? 'EXIT' : reason);
    this.clearPendingTimeouts();
    queueMicrotask(() => this.shooterPauseHeading()?.nativeElement.focus());
  }

  resumeShooter(): void {
    if (!this.shooterRun || this.shooterPhase() !== 'PAUSED') return;
    const epoch = this.shooterEpoch;
    const resumed = resumeRun(this.shooterRun, Date.now());
    this.shooterRun = resumed;
    this.shooterPhase.set(resumed.phase);
    this.shooterPauseReason.set(null);
    if (resumed.phase === 'COUNTDOWN') return;
    if (resumed.phase === 'LEVEL_TRANSITION' && resumed.mode === 'MEANING_BLAST') {
      this.scheduleForEpoch(epoch, 1400, () => this.continueMeaningLevel(epoch));
      return;
    }
    if (resumed.mode === 'MEANING_BLAST') {
      this.presentMeaningFeedback(resumed);
      this.startMeaningMotion(resumed);
      this.startMeaningClock(epoch);
      return;
    }
    this.startElapsedTimer();
    this.startSpacePhysicsLoop(epoch);
    queueMicrotask(() => this.shooterTurret()?.nativeElement.focus());
  }

  requestShooterExit(): void {
    if (!this.shooterRun) {
      this.leaveToMenu();
      return;
    }
    if (this.shooterPhase() === 'CONFIG') {
      this.leaveToMenu();
      return;
    }
    this.exitReturnFocus.set(
      document.activeElement instanceof HTMLElement ? document.activeElement : null,
    );
    this.studyAudio.stop();
    this.stopSpaceLoop();
    this.stopElapsedOnly();
    this.clearPendingTimeouts();
    const prior = this.shooterPhase();
    this.shooterRun = {
      ...requestExit(this.shooterRun, Date.now()),
      resumePhase: prior,
      phase: 'EXIT_CONFIRM',
    };
    this.shooterPhase.set('EXIT_CONFIRM');
    this.shooterPauseReason.set('EXIT');
    queueMicrotask(() => this.shooterExitHeading()?.nativeElement.focus());
  }

  cancelShooterExit(): void {
    if (!this.shooterRun || this.shooterPhase() !== 'EXIT_CONFIRM') return;
    const cancelled = cancelExit(this.shooterRun, Date.now());
    this.shooterRun = cancelled;
    this.shooterPhase.set(cancelled.phase);
    this.shooterPauseReason.set(null);
    if (cancelled.phase === 'PLAYING') {
      if (cancelled.mode === 'MEANING_BLAST') {
        this.presentMeaningFeedback(cancelled);
        this.startMeaningClock(this.shooterEpoch);
      } else {
        this.startElapsedTimer();
        this.startSpacePhysicsLoop(this.shooterEpoch);
      }
    }
    if (cancelled.phase === 'LEVEL_TRANSITION') {
      this.scheduleForEpoch(this.shooterEpoch, 1400, () =>
        this.continueMeaningLevel(this.shooterEpoch),
      );
    }
    if (cancelled.phase === 'COUNTDOWN') {
      this.armCountdown(this.shooterEpoch, Math.max(1, this.shooterCountdown()));
    }
    const back = this.exitReturnFocus();
    this.exitReturnFocus.set(null);
    queueMicrotask(() => back?.focus());
  }

  confirmShooterExit(): void {
    this.invalidateShooterEpoch();
    this.leaveToMenu();
  }

  private handleShooterEscape(): void {
    const phase = this.shooterPhase();
    if (phase === 'EXIT_CONFIRM') {
      this.cancelShooterExit();
      return;
    }
    if (phase === 'COUNTDOWN') {
      this.requestShooterExit();
      return;
    }
    if (phase === 'PLAYING') {
      this.pauseShooter('USER');
      return;
    }
    if (phase === 'PAUSED' || phase === 'LEVEL_TRANSITION') {
      this.requestShooterExit();
      return;
    }
    if (phase === 'CONFIG') this.confirmShooterExit();
  }

  private clearShooterRun(): void {
    this.invalidateShooterEpoch();
    this.stopSpaceLoop();
    this.shooterRun = null;
    this.fallingAsteroids.set([]);
    this.activeLasers.set([]);
    this.spaceParticles.set([]);
    this.scorePopups.set([]);
    this.meaningChoices.set([]);
    this.meaningMeteorMotions.set({});
    this.meaningMotionTargetId = null;
    this.meaningShot.set(null);
    this.meaningTargetPrompt.set('');
    this.meaningResolving.set(false);
    this.shooterPhase.set('CONFIG');
  }

  private invalidateShooterEpoch(): number {
    this.shooterEpoch += 1;
    this.clearPendingTimeouts();
    return this.shooterEpoch;
  }

  private clearPendingTimeouts(): void {
    this.pendingTimeouts.forEach((handle) => clearTimeout(handle));
    this.pendingTimeouts = [];
  }

  private scheduleForEpoch(epoch: number, ms: number, fn: () => void): void {
    const handle = setTimeout(() => {
      this.pendingTimeouts = this.pendingTimeouts.filter((item) => item !== handle);
      if (epoch !== this.shooterEpoch) return;
      fn();
    }, ms);
    this.pendingTimeouts.push(handle);
  }

  private projectShooter(run: ShooterRun): void {
    this.score.set(run.score);
    this.combo.set(run.combo);
    this.maxCombo.set(run.maxCombo);
    this.lives.set(run.lives);
    this.accuracy.set(accuracyOf(run));
    this.correctAnswersCount = run.correctCount;
    this.totalQuestionsAttempted = run.attemptCount;
    this.shooterClearedCount.set(run.resolvedCount);
    this.meaningLevel.set(run.level);
    this.meaningLevelScore.set(run.levelScore);
    this.meaningLevelTarget.set(run.levelTarget);
    this.meaningStreak.set(run.mode === 'MEANING_BLAST' ? run.streak : run.combo);
    this.meaningMaxStreak.set(run.maxStreak);
    this.maxCombo.set(run.mode === 'MEANING_BLAST' ? Math.max(1, run.maxStreak) : run.maxCombo);
    if (run.mode === 'TYPING_DEFENSE') {
      const typedCharacters = run.characterCorrect + run.characterMistakes;
      this.typingCharacterAccuracy.set(
        typedCharacters > 0 ? Math.round((run.characterCorrect / typedCharacters) * 100) : 100,
      );
      const minutes = Math.max(1 / 60, this.elapsedSeconds() / 60);
      this.typingWpm.set(Math.round(run.characterCorrect / 5 / minutes));
      this.typingPerfectWords.set(run.perfectWords);
      this.typingCharacterCorrect.set(run.characterCorrect);
      this.typingCharacterMistakes.set(run.characterMistakes);
    }
    if (run.mode === 'MEANING_BLAST') {
      const now = Date.now();
      this.meaningLevelScore.set(run.levelScore);
      this.meaningLevelTarget.set(run.levelTarget);
      this.meaningRemainingMs.set(
        run.levelRemainingMs ??
          (run.levelEndsAtMs == null ? 0 : Math.max(0, run.levelEndsAtMs - now)),
      );
      this.meaningTargetRemainingMs.set(
        run.targetRemainingMs ??
          (run.targetEndsAtMs == null ? 0 : Math.max(0, run.targetEndsAtMs - now)),
      );
      this.elapsedSeconds.set(Math.floor(run.activeElapsedMs / 1000));
      const showingFeedback = run.feedbackUntilMs != null;
      this.meaningResolving.set(showingFeedback);
      this.meaningChoices.set(
        !showingFeedback && run.target?.status === 'ACTIVE' ? run.target.choices : [],
      );
      if (!showingFeedback) {
        this.meaningTargetPrompt.set(run.target?.prompt ?? '');
      }
      if (!showingFeedback && run.target?.status === 'ACTIVE') {
        queueMicrotask(() => {
          if (this.shooterRun === run) this.startMeaningMotion(run);
        });
      }
    }
    this.shooterQuestions.set(run.questions.map((item) => item.question));
    this.shooterIndex.set(
      Math.max(
        0,
        run.questions.findIndex((item) => !item.resolved),
      ),
    );
    const questionsById = new Map(run.questions.map((item) => [item.id, item.question]));
    this.fallingAsteroids.set(
      run.asteroids
        .filter((item) => item.status === 'ACTIVE' && questionsById.has(item.questionId))
        .map((item) => ({
          id: item.id,
          questionId: item.questionId,
          wordObj: questionsById.get(item.questionId)!.word,
          targetText: item.targetText,
          clueText: item.clueText,
          x: item.x,
          y: item.y,
          baseX: item.baseX,
          rotation: item.rotation,
          rotationSpeed: item.rotationSpeed,
          oscOffset: item.oscOffset,
          oscSpeed: item.oscSpeed,
          oscAmp: item.oscAmp,
          speed: item.speed,
          typedProgress: item.typedProgress,
          variant: item.variant,
          isDestroying: false,
        })),
    );
    const reviewed = new Map<string, { word: WordDto; correct: boolean }>();
    for (const item of run.questions) {
      if (!item.resolved && !item.needsReview) continue;
      const key = `${item.question.word.wordSetId}:${item.question.word.id}`;
      const correct = item.resolved && !item.needsReview;
      const existing = reviewed.get(key);
      reviewed.set(key, {
        word: item.question.word,
        correct: existing ? existing.correct && correct : correct,
      });
    }
    this.roundHistory.set([...reviewed.values()]);
  }

  private startSpacePhysicsLoop(epoch: number): void {
    this.stopSpaceLoop();
    this.spaceLoopInterval = setInterval(() => {
      if (epoch !== this.shooterEpoch || !this.shooterRun || this.shooterPhase() !== 'PLAYING')
        return;
      this.physicsTick += 1;
      const reduced = this.prefersReducedMotion();
      const stepped = advancePhysics(this.shooterRun, this.physicsTick, { reducedMotion: reduced });
      this.shooterRun = stepped.run;
      this.projectShooter(stepped.run);
      if (stepped.impacted.length > 0) {
        this.shooterShotState.set('MISS');
        const last = stepped.impacted[stepped.impacted.length - 1];
        this.shooterFeedbackText.set(
          this.transloco.translate('vocabNext.games.shooter.missFeedback', {
            answer: last.targetText,
          }),
        );
        this.playArcadeTone('wrong');
      }
      if (stepped.run.finished) this.finishShooterRun();
    }, 80);
  }

  private stopSpaceLoop(): void {
    if (this.spaceLoopInterval) {
      clearInterval(this.spaceLoopInterval);
      this.spaceLoopInterval = null;
    }
    this.stopMeaningMotion();
  }

  private startMeaningClock(epoch: number): void {
    if (this.spaceLoopInterval) clearInterval(this.spaceLoopInterval);
    this.spaceLoopInterval = setInterval(() => {
      this.tickMeaning(epoch, Date.now());
    }, 100);
  }

  private startMeaningMotion(run: ShooterRun): void {
    if (run.mode !== 'MEANING_BLAST' || !run.target) return;
    this.stopMeaningMotion();
    this.syncMeaningMotions(run);
    if (this.prefersReducedMotion() || typeof window === 'undefined') return;

    this.meaningMotionLastAt = performance.now();
    const move = (now: number) => {
      if (
        this.shooterRun?.mode !== 'MEANING_BLAST' ||
        this.shooterPhase() !== 'PLAYING' ||
        this.meaningMotionTargetId !== this.shooterRun.target?.id
      ) {
        this.meaningMotionFrame = null;
        return;
      }
      const arena = this.meaningArena()?.nativeElement;
      if (!arena) {
        this.meaningMotionFrame = window.requestAnimationFrame(move);
        return;
      }

      const deltaSeconds = Math.min(0.05, Math.max(0, (now - this.meaningMotionLastAt) / 1000));
      this.meaningMotionLastAt = now;
      const width = arena.clientWidth;
      const height = arena.clientHeight;
      this.meaningMeteorMotions.update((current) => {
        const next: Record<string, MeaningMeteorMotion> = {};
        for (const choice of this.shooterRun!.target!.choices) {
          const motion = current[choice.id];
          if (!motion) continue;
          const half = motion.size / 2;
          const minX = half + 12;
          const maxX = Math.max(minX, width - half - 12);
          const minY = half + 74;
          const maxY = Math.max(minY, height - half - 84);
          let x = motion.x + motion.vx * deltaSeconds;
          let y = motion.y + motion.vy * deltaSeconds;
          let vx = motion.vx;
          let vy = motion.vy;
          if (x <= minX || x >= maxX) {
            x = Math.min(maxX, Math.max(minX, x));
            vx = x <= minX ? Math.abs(vx) : -Math.abs(vx);
          }
          if (y <= minY || y >= maxY) {
            y = Math.min(maxY, Math.max(minY, y));
            vy = y <= minY ? Math.abs(vy) : -Math.abs(vy);
          }
          next[choice.id] = {
            ...motion,
            x,
            y,
            vx,
            vy,
            rotation: (motion.rotation + motion.rotationSpeed * deltaSeconds) % 360,
          };
        }
        return next;
      });
      this.meaningMotionFrame = window.requestAnimationFrame(move);
    };
    this.meaningMotionFrame = window.requestAnimationFrame(move);
  }

  private syncMeaningMotions(run: Extract<ShooterRun, { mode: 'MEANING_BLAST' }>): void {
    const target = run.target;
    const arena = this.meaningArena()?.nativeElement;
    // Countdown can finish before Angular renders the arena. Seed logical targets
    // with safe dimensions so keyboard answers never depend on a paint timing race.
    if (!target) return;
    if (
      this.meaningMotionTargetId === target.id &&
      target.choices.every((choice) => this.meaningMeteorMotions()[choice.id])
    ) {
      return;
    }

    const width = Math.max(320, arena?.clientWidth ?? 320);
    const height = Math.max(360, arena?.clientHeight ?? 360);
    const count = target.choices.length;
    const speedBase =
      run.config.initialSpeed === 'SLOW' ? 44 : run.config.initialSpeed === 'FAST' ? 106 : 72;
    const levelFactor = 1 + 0.1 * Math.max(0, run.level - 1);
    const next: Record<string, MeaningMeteorMotion> = {};
    target.choices.forEach((choice, index) => {
      const size = height <= 440 ? 92 : 104 + ((index * 9 + target.id.length) % 12);
      const lane = width / count;
      const x = Math.min(width - size / 2 - 12, Math.max(size / 2 + 12, lane * (index + 0.5)));
      const playableTop = 76;
      const playableBottom = 86;
      const usableHeight = Math.max(80, height - size - playableTop - playableBottom);
      const y = playableTop + size / 2 + ((index * 83 + target.id.length * 19) % usableHeight);
      const angleDegrees = 20 + (index % 4) * 90 + ((target.id.length + index * 13) % 41);
      const angle = (angleDegrees * Math.PI) / 180;
      const velocity = speedBase * levelFactor * (0.85 + ((index * 11) % 30) / 100);
      next[choice.id] = {
        x,
        y,
        vx: Math.cos(angle) * velocity,
        vy: Math.sin(angle) * velocity,
        size,
        rotation: (index * 47) % 360,
        rotationSpeed: index % 2 === 0 ? 9 : -9,
      };
    });
    this.meaningMotionTargetId = target.id;
    this.meaningMeteorMotions.set(next);
  }

  private stopMeaningMotion(): void {
    if (this.meaningMotionFrame != null && typeof window !== 'undefined') {
      window.cancelAnimationFrame(this.meaningMotionFrame);
    }
    this.meaningMotionFrame = null;
  }

  private tickMeaning(epoch: number, nowMs: number): void {
    if (epoch !== this.shooterEpoch || this.shooterRun?.mode !== 'MEANING_BLAST') return;
    if (this.shooterPhase() !== 'PLAYING') return;
    if (this.shooterRun.feedbackUntilMs != null) {
      if (nowMs < this.shooterRun.feedbackUntilMs) return;
      const released = releaseMeaningFeedback(this.shooterRun, nowMs);
      this.shooterRun = released;
      this.meaningResolving.set(false);
      this.meaningFeedbackKind.set(null);
      this.shooterFeedbackText.set('');
      this.projectShooter(released);
      this.startMeaningMotion(released);
      this.speakMeaningPrompt(released);
      return;
    }
    const stepped = advanceMeaningClock(this.shooterRun, nowMs);
    this.shooterRun = stepped.run;
    this.projectShooter(stepped.run);
    if (!stepped.applied) return;
    this.applyMeaningResult(stepped, epoch);
  }

  private speakMeaningPrompt(run: ShooterRun): void {
    if (run.mode !== 'MEANING_BLAST' || !run.target || !this.autoSpeak()) return;
    const question = run.questions.find((item) => item.id === run.target?.occurrenceId);
    if (question) this.speakWord(question.question.word);
  }

  selectMeaningOption(choiceId: string): void {
    if (this.shooterRun?.mode !== 'MEANING_BLAST' || this.shooterPhase() !== 'PLAYING') return;
    if (this.meaningResolving()) return;
    const target = this.shooterRun.target;
    const choice = target?.choices.find((item) => item.id === choiceId);
    const motion = this.meaningMeteorMotions()[choiceId];
    if (!target || !choice || !motion) return;

    const epoch = this.shooterEpoch;
    const result = selectMeaningChoice(this.shooterRun, choiceId, Date.now());
    if (!result.applied) return;
    const arena = this.meaningArena()?.nativeElement;
    const shipX = (arena?.clientWidth ?? 1) / 2;
    const shipY = Math.max(1, (arena?.clientHeight ?? 1) - 40);
    this.meaningShipAngle.set(
      Math.max(-58, Math.min(58, (Math.atan2(motion.x - shipX, shipY - motion.y) * 180) / Math.PI)),
    );
    this.meaningShot.set({
      id: ++this.uidCounter,
      choiceId,
      x: motion.x,
      y: motion.y,
      kind: result.outcome === 'CORRECT' ? 'correct' : 'wrong',
      points: result.pointsDelta ?? (result.outcome === 'CORRECT' ? 5 : -2),
    });
    this.stopMeaningMotion();
    this.shooterRun = result.run;
    // Project committed score/feedback immediately; the laser animation is presentation only.
    this.projectShooter(result.run);
    this.applyMeaningResult(result, epoch);
    this.scheduleForEpoch(epoch, 900, () => {
      this.meaningShot.set(null);
      this.meaningShipAngle.set(0);
    });
  }

  private applyMeaningResult(result: ReturnType<typeof selectMeaningChoice>, epoch: number): void {
    const word = result.occurrence?.question.word.word ?? '';
    const meaning = result.occurrence?.question.correctAnswer ?? '';
    if (result.outcome === 'CORRECT') {
      this.meaningFeedbackKind.set('correct');
      this.shooterShotState.set('HIT');
      this.shooterFeedbackText.set(
        this.transloco.translate('vocabNext.games.shooter.meaning.correct', {
          word,
          points: result.pointsDelta ?? 0,
        }),
      );
      this.playArcadeTone('correct');
    } else if (result.outcome === 'WRONG_CHOICE' || result.outcome === 'TIMEOUT') {
      this.meaningFeedbackKind.set(result.outcome === 'TIMEOUT' ? 'timeout' : 'wrong');
      this.shooterShotState.set('MISS');
      this.shooterFeedbackText.set(
        this.transloco.translate(
          result.outcome === 'TIMEOUT'
            ? 'vocabNext.games.shooter.meaning.timeout'
            : 'vocabNext.games.shooter.meaning.wrong',
          { answer: meaning, points: 2 },
        ),
      );
      this.playArcadeTone('wrong');
    }
    if (result.levelResult === 'FAILED' || result.run.finished) {
      this.finishShooterRun('wrong');
      return;
    }
    if (result.levelResult === 'PASSED') {
      this.meaningLevelResult.set('PASSED');
      this.shooterPhase.set('LEVEL_TRANSITION');
      this.playArcadeTone('victory');
      this.studyAudio.stop();
      this.scheduleForEpoch(epoch, 1400, () => this.continueMeaningLevel(epoch));
      return;
    }
    this.presentMeaningFeedback(result.run);
  }

  private presentMeaningFeedback(run: ShooterRun): void {
    const locked = run.mode === 'MEANING_BLAST' && run.feedbackUntilMs != null;
    this.meaningResolving.set(locked);
    if (!locked) {
      this.meaningFeedbackKind.set(null);
      this.shooterFeedbackText.set('');
    }
  }

  private continueMeaningLevel(epoch: number): void {
    if (epoch !== this.shooterEpoch || this.shooterRun?.mode !== 'MEANING_BLAST') return;
    if (this.shooterPhase() !== 'LEVEL_TRANSITION') return;
    const next = beginNextMeaningLevel(this.shooterRun, Date.now());
    this.shooterRun = next;
    this.meaningResolving.set(false);
    this.meaningLevelResult.set(null);
    this.shooterFeedbackText.set('');
    this.shooterPhase.set(next.phase);
    this.projectShooter(next);
    this.speakMeaningPrompt(next);
    this.startMeaningClock(epoch);
  }

  private stopElapsedOnly(): void {
    if (this.timerInterval) {
      clearInterval(this.timerInterval);
      this.timerInterval = null;
    }
  }

  private startElapsedTimer(): void {
    this.stopElapsedOnly();
    this.timerInterval = setInterval(() => {
      if (
        this.shooterPhase() === 'PLAYING' ||
        (this.gameKind() !== 'SHOOTER' && this.gameKind() !== 'TYPING')
      ) {
        this.elapsedSeconds.update((value) => value + 1);
      }
    }, 1000);
  }

  private aimShipAtAsteroid(ast: FallingAsteroid): void {
    const dx = ast.x - 50;
    const dy = 88 - ast.y;
    const angle = Math.atan2(dx, Math.max(10, dy)) * (180 / Math.PI);
    this.shipAngle.set(Math.max(-45, Math.min(45, Math.round(angle))));
  }

  private prefersReducedMotion(): boolean {
    return (
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    );
  }

  private scorePopupPoints = 100;

  private emitLaserAndParticles(ast: FallingAsteroid, destroyed: boolean, points = 100): void {
    this.scorePopupPoints = points;
    this.aimShipAtAsteroid(ast);
    const laserId = `laser-${++this.uidCounter}`;
    this.activeLasers.update((list) => [
      ...list,
      { id: laserId, startX: 50, startY: 86, endX: ast.x, endY: ast.y },
    ]);
    const epoch = this.shooterEpoch;
    this.scheduleForEpoch(epoch, 220, () => {
      this.activeLasers.update((list) => list.filter((l) => l.id !== laserId));
    });

    if (destroyed && !this.prefersReducedMotion()) {
      const tones: ('gold' | 'brand' | 'white')[] = ['gold', 'brand', 'white'];
      const newParticles: SpaceParticle[] = Array.from({ length: 14 }, (_, i) => {
        const angle = (Math.PI * 2 * i) / 14;
        const speed = 0.8 + (i % 3) * 0.5;
        return {
          id: `pt-${++this.uidCounter}-${i}`,
          x: ast.x,
          y: ast.y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          size: 5 + (i % 4) * 2,
          life: 1,
          tone: tones[i % tones.length],
        };
      });
      this.spaceParticles.update((list) => [...list, ...newParticles]);

      const popId = `pop-${++this.uidCounter}`;
      this.scorePopups.update((list) => [
        ...list,
        {
          id: popId,
          x: ast.x,
          y: Math.max(12, ast.y - 6),
          points: this.scorePopupPoints,
          word: ast.targetText,
        },
      ]);
      this.scheduleForEpoch(epoch, 900, () => {
        this.scorePopups.update((list) => list.filter((p) => p.id !== popId));
      });
    }
  }

  private processSpaceTypingChar(char: string): void {
    if (!this.shooterRun || this.shooterPhase() !== 'PLAYING') return;
    const beforeMistakes =
      this.shooterRun.mode === 'TYPING_DEFENSE' ? this.shooterRun.characterMistakes : 0;
    const typed = applyTypingChar(this.shooterRun, char, this.activeAsteroidId());
    this.activeAsteroidId.set(typed.activeId);
    if (typed.locked) {
      const asteroid = this.viewAsteroid(typed.locked.id);
      this.emitLaserAndParticles(asteroid, false);
      if (typed.run.mode === 'TYPING_DEFENSE' && typed.run.characterMistakes > beforeMistakes) {
        this.shooterShotState.set('MISS');
        this.shooterFeedbackText.set(
          this.transloco.translate('vocabNext.games.typingDefense.softMiss'),
        );
        this.playArcadeTone('wrong');
      } else {
        this.shooterShotState.set('HIT');
        this.shooterFeedbackText.set('');
        this.playArcadeTone('laser');
      }
    }
    if (!typed.completed?.applied) {
      this.shooterRun = typed.run;
      this.shooterTypedInput.set(
        typed.locked
          ? typed.locked.targetText.slice(0, this.viewAsteroid(typed.locked.id).typedProgress + 1)
          : '',
      );
      this.projectShooter(typed.run);
      return;
    }
    this.shooterTypedInput.set('');
    this.commitResolution(typed.completed);
  }

  lockAndDestroyAsteroid(ast: FallingAsteroid): void {
    if (!this.shooterRun || this.shooterPhase() !== 'PLAYING') return;
    if (this.shooterRun.mode === 'TYPING_DEFENSE') {
      const locked = lockTypingTarget(this.shooterRun, ast.id);
      if (!locked) return;
      this.activeAsteroidId.set(locked.id);
      this.shooterTypedInput.set(locked.targetText.slice(0, locked.typedProgress));
      this.playArcadeTone('select');
      queueMicrotask(() => this.shooterTurret()?.nativeElement.focus());
      return;
    }
  }

  onShooterInputChange(value: string): void {
    const previous = this.shooterTypedInput();
    this.shooterTypedInput.set(value);
    if (value.length === previous.length + 1 && value.startsWith(previous)) {
      this.processSpaceTypingChar(value[value.length - 1]);
    }
  }

  private viewAsteroid(id: string): FallingAsteroid {
    return (
      this.fallingAsteroids().find((item) => item.id === id) ?? {
        id,
        questionId: '',
        wordObj: this.pool()[0],
        targetText: '',
        clueText: '',
        x: 50,
        y: 40,
        baseX: 50,
        rotation: 0,
        rotationSpeed: 0,
        oscOffset: 0,
        oscSpeed: 0,
        oscAmp: 0,
        speed: 0,
        typedProgress: 0,
        variant: 0,
        isDestroying: false,
      }
    );
  }

  private commitResolution(result: ReturnType<typeof resolveAsteroid>): void {
    if (!result.applied) return;
    this.shooterRun = result.run;
    this.projectShooter(result.run);
    const word = result.question?.question.word.word ?? '';
    if (result.correct) {
      this.shooterShotState.set('HIT');
      this.shooterFeedbackText.set(
        this.transloco.translate('vocabNext.games.shooter.hitFeedback', {
          word,
          points: result.points ?? 100,
          combo: result.run.combo,
        }),
      );
      this.playArcadeTone('laser');
      if (this.autoSpeak() && result.question) this.speakWord(result.question.question.word);
    } else {
      this.shooterShotState.set('MISS');
      this.shooterFeedbackText.set(
        this.transloco.translate('vocabNext.games.shooter.missFeedback', {
          answer: result.question?.question.correctAnswer ?? word,
        }),
      );
      this.playArcadeTone('wrong');
    }
    if (result.finished) this.finishShooterRun();
  }

  private finishShooterRun(tone: 'victory' | 'wrong' | 'none' = 'victory'): void {
    if (this.shooterFinished || this.gameKind() === 'SUMMARY') return;
    this.shooterFinished = true;
    this.studyAudio.stop();
    this.stopSpaceLoop();
    this.stopElapsedOnly();
    this.clearPendingTimeouts();
    this.shooterPhase.set('FINISHED');
    const failedMeaning =
      this.shooterRun?.mode === 'MEANING_BLAST' && this.shooterRun.levelResult === 'FAILED';
    this.finishGame(failedMeaning && tone === 'victory' ? 'wrong' : tone);
    queueMicrotask(() => this.summaryHeading()?.nativeElement.focus());
  }

  trapShooterDialog(event: KeyboardEvent): void {
    if (event.key !== 'Tab') return;
    const dialog = event.currentTarget;
    if (!(dialog instanceof HTMLElement)) return;
    const controls = [
      ...dialog.querySelectorAll<HTMLElement>(
        'button, [href], input, [tabindex]:not([tabindex="-1"])',
      ),
    ].filter((item) => !item.hasAttribute('disabled'));
    if (controls.length === 0) return;
    const first = controls[0];
    const last = controls[controls.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  // ================= HELPERS & SOUND SYNTHESIZER =================
  private slicePool(): WordDto[] {
    const list = [...this.pool()];
    this.shuffle(list);
    return list.slice(0, Math.min(this.wordsPerGame, list.length));
  }

  private buildQuestion(target: WordDto, all: WordDto[], clozeOnly = false): QuizQuestion {
    const isEnVi =
      !clozeOnly &&
      (this.direction === 'EN_VI' || (this.direction === 'RANDOM' && Math.random() > 0.5));
    const prompt = isEnVi ? target.word : target.meaning;
    const correct = isEnVi ? target.meaning : target.word;

    const distractors = all
      .filter((w) => w.id !== target.id)
      .map((w) => (isEnVi ? w.meaning : w.word))
      .filter((text) => text !== correct);
    this.shuffle(distractors);

    const choices = [correct, ...distractors.slice(0, 3)];
    this.shuffle(choices);

    const cloze = this.extractSentenceCloze(target.exampleSentence, target.word);

    return {
      prompt,
      correctAnswer: correct,
      choices,
      word: target,
      isEnVi,
      clozeBefore: cloze.before,
      clozeAfter: cloze.after,
      hasCloze: cloze.found,
    };
  }

  private extractSentenceCloze(
    sentence: string | null,
    word: string,
  ): { before: string; after: string; found: boolean } {
    if (!sentence || !word) {
      return { before: '', after: '', found: false };
    }
    const lowerSentence = sentence.toLowerCase();
    const lowerWord = word.trim().toLowerCase();
    if (!lowerWord) {
      return { before: '', after: '', found: false };
    }

    let searchFrom = 0;
    while (searchFrom <= lowerSentence.length - lowerWord.length) {
      const idx = lowerSentence.indexOf(lowerWord, searchFrom);
      if (idx === -1) break;

      const beforeChar = idx > 0 ? lowerSentence[idx - 1] : ' ';
      const afterIdx = idx + lowerWord.length;
      const afterChar = afterIdx < lowerSentence.length ? lowerSentence[afterIdx] : ' ';
      const isAlphaNum = (ch: string) => (ch >= 'a' && ch <= 'z') || (ch >= '0' && ch <= '9');

      if (!isAlphaNum(beforeChar) && !isAlphaNum(afterChar)) {
        return {
          before: sentence.slice(0, idx),
          after: sentence.slice(afterIdx),
          found: true,
        };
      }
      searchFrom = idx + 1;
    }

    return { before: sentence, after: '', found: true };
  }

  private uniqueMissedWords(): WordDto[] {
    if (this.shooterRun && (this.lastActiveGame === 'SHOOTER' || this.lastActiveGame === 'TYPING'))
      return reviewWords(this.shooterRun);
    const seen = new Set<string>();
    const words: WordDto[] = [];
    for (const item of this.roundHistory()) {
      if (item.correct) continue;
      const key = `${item.word.wordSetId}:${item.word.id}`;
      if (seen.has(key)) continue;
      seen.add(key);
      words.push(item.word);
    }
    return words;
  }

  private recordWordOutcome(word: WordDto, correct: boolean): void {
    const existing = this.roundHistory();
    const idx = existing.findIndex((item) => item.word.id === word.id);
    if (idx === -1) {
      this.roundHistory.set([...existing, { word, correct }]);
    } else if (!correct) {
      const copy = [...existing];
      copy[idx] = { word, correct: false };
      this.roundHistory.set(copy);
    }
  }

  private loadBestScores(): void {
    if (typeof localStorage === 'undefined') return;
    try {
      const raw = localStorage.getItem(BEST_SCORE_STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as Partial<Record<BestScoreKey, number>>;
      const legacyShooter = Number(parsed.SHOOTER) || 0;
      const typing = Number(parsed.SHOOTER_TYPING_DEFENSE) || legacyShooter;
      this.bestScores.set({
        SHOOTER: legacyShooter,
        SHOOTER_MEANING_BLAST: Number(parsed.SHOOTER_MEANING_BLAST) || 0,
        SHOOTER_TYPING_DEFENSE: typing,
        TYPING: typing,
        QUIZ: Number(parsed.QUIZ) || 0,
        MATCHING: Number(parsed.MATCHING) || 0,
        DRAG_DROP: Number(parsed.DRAG_DROP) || 0,
      });
    } catch {
      // Ignore storage errors
    }
  }

  private saveBestScoreIfHigher(game: ActiveGameKind, currentScore: number): void {
    const key: BestScoreKey =
      game === 'SHOOTER'
        ? 'SHOOTER_MEANING_BLAST'
        : game === 'TYPING'
          ? 'SHOOTER_TYPING_DEFENSE'
          : game;
    const currentBests = this.bestScores();
    if (currentScore > (currentBests[key] ?? 0)) {
      const updated = { ...currentBests, [key]: currentScore };
      this.bestScores.set(updated);
      this.isNewRecord.set(true);
      if (typeof localStorage !== 'undefined') {
        try {
          localStorage.setItem(BEST_SCORE_STORAGE_KEY, JSON.stringify(updated));
        } catch {
          // Ignore storage errors
        }
      }
    }
  }

  private playArcadeTone(kind: 'select' | 'correct' | 'wrong' | 'laser' | 'victory'): void {
    this.arcadeAudio.setEnabled(this.soundEnabled());
    this.arcadeAudio.playTone(kind);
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
