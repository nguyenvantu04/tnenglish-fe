import { WordDto } from '../api/vocabulary-next.models';

export type ShooterDirection = 'RANDOM' | 'EN_VI' | 'VI_EN';
export type ShooterMode = 'MEANING_BLAST' | 'TYPING_DEFENSE';
export type MeaningSpeed = 'SLOW' | 'MEDIUM' | 'FAST';
export type MeaningAnswerCount = 3 | 4 | 5 | 6 | 7;
export type LevelDurationSeconds = 30 | 60 | 90;

export interface ShooterPrompt {
  prompt: string;
  correctAnswer: string;
  choices: string[];
  word: WordDto;
}

export type ShooterPhase =
  | 'CONFIG'
  | 'COUNTDOWN'
  | 'PLAYING'
  | 'PAUSED'
  | 'EXIT_CONFIRM'
  | 'LEVEL_TRANSITION'
  | 'FINISHED'
  | 'REVIEW';

export type ShooterAsteroidStatus = 'ACTIVE' | 'RESOLVING' | 'DESTROYED' | 'IMPACTED';
export type PauseReason = 'USER' | 'BACKGROUND' | 'EXIT';
export type MeaningOutcome = 'CORRECT' | 'WRONG_CHOICE' | 'TIMEOUT';
export type ShooterAttemptOutcome = MeaningOutcome | 'IMPACT';

export interface ShooterSharedConfig {
  mode: ShooterMode;
  countdownSeconds: number;
  soundEnabled: boolean;
  autoSpeak: boolean;
}

export interface MeaningBlastConfig extends ShooterSharedConfig {
  mode: 'MEANING_BLAST';
  answerCount: MeaningAnswerCount;
  initialSpeed: MeaningSpeed;
  levelDurationSeconds: LevelDurationSeconds;
}

export interface TypingDefenseConfig extends ShooterSharedConfig {
  mode: 'TYPING_DEFENSE';
  wordCount: number;
  direction: ShooterDirection;
  lives: number;
  spawnIntervalMs: number;
  asteroidSpeed: number;
  maxConcurrent: number;
}

export type ShooterConfig = MeaningBlastConfig | TypingDefenseConfig;

export interface ShooterQuestionState {
  id: string;
  index: number;
  question: ShooterPrompt;
  resolved: boolean;
  needsReview: boolean;
}

export interface ShooterAsteroid {
  id: string;
  questionId: string;
  wordId: number;
  targetText: string;
  clueText: string;
  status: ShooterAsteroidStatus;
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
}

export interface MeaningChoice {
  id: string;
  sourceWordKey: string;
  text: string;
  correct: boolean;
}

export interface MeaningTarget {
  id: string;
  occurrenceId: string;
  targetWordKey: string;
  prompt: string;
  choices: MeaningChoice[];
  startedAtMs: number;
  endsAtMs: number;
  status: 'ACTIVE' | 'RESOLVING' | 'RESOLVED';
}

export interface ShooterAttempt {
  occurrenceId: string;
  wordKey: string;
  outcome: ShooterAttemptOutcome;
  pointsDelta: number;
  level: number;
  resolvedAtMs: number;
}

interface ShooterRunBase {
  runId: number;
  phase: ShooterPhase;
  resumePhase: ShooterPhase;
  pauseReason: PauseReason | null;
  score: number;
  resolvedCount: number;
  correctCount: number;
  attemptCount: number;
  finished: boolean;
  activeElapsedMs: number;
  pausedAtMs: number | null;
  levelRemainingMs: number | null;
  targetRemainingMs: number | null;
}

export interface TypingDefenseRun extends ShooterRunBase {
  mode: 'TYPING_DEFENSE';
  config: TypingDefenseConfig;
  questions: ShooterQuestionState[];
  nextSpawnIndex: number;
  asteroids: ShooterAsteroid[];
  combo: number;
  maxCombo: number;
  lives: number;
  level: 1;
  levelScore: 0;
  levelTarget: 0;
  streak: number;
  maxStreak: number;
  attempts: ShooterAttempt[];
  target: null;
  levelEndsAtMs: null;
  targetEndsAtMs: null;
  poolCursor: 0;
  cycle: 0;
  lastWordKey: null;
  levelResult: null;
  characterCorrect: number;
  characterMistakes: number;
  perfectWords: number;
  currentWordMistakes: number;
}

export interface MeaningBlastRun extends ShooterRunBase {
  mode: 'MEANING_BLAST';
  config: MeaningBlastConfig;
  questions: ShooterQuestionState[];
  nextSpawnIndex: number;
  asteroids: [];
  combo: number;
  maxCombo: number;
  lives: number;
  level: number;
  levelScore: number;
  levelTarget: number;
  streak: number;
  maxStreak: number;
  attempts: ShooterAttempt[];
  target: MeaningTarget | null;
  levelEndsAtMs: number | null;
  targetEndsAtMs: number | null;
  pool: WordDto[];
  poolCursor: number;
  cycle: number;
  lastWordKey: string | null;
  levelResult: 'PASSED' | 'FAILED' | null;
  order: number[];
  clockAtMs: number | null;
  /** Wall-clock time when answer feedback may reveal the next target. Null while input is open. */
  feedbackUntilMs: number | null;
}

export type ShooterRun = MeaningBlastRun | TypingDefenseRun;

export type ResolveOutcome = 'HIT' | 'WRONG_CHOICE' | 'IMPACT';

export interface ResolveResult {
  run: ShooterRun;
  applied: boolean;
  outcome?: ResolveOutcome;
  correct?: boolean;
  question?: ShooterQuestionState;
  asteroid?: ShooterAsteroid;
  finished?: boolean;
  points?: number;
}

export interface MeaningResolutionResult {
  run: MeaningBlastRun;
  applied: boolean;
  outcome?: MeaningOutcome;
  occurrence?: ShooterQuestionState;
  pointsDelta?: number;
  nextTargetCreated?: boolean;
  levelResult?: 'PASSED' | 'FAILED';
}

export type Rng = () => number;

const LANES = [22, 42, 62, 78];
const MEANING_BASE_MS: Record<MeaningSpeed, number> = { SLOW: 7000, MEDIUM: 5000, FAST: 3500 };
const MIN_TARGET_MS = 1800;
const SPEED_GROWTH = 1.12;

export function wordIdentity(word: Pick<WordDto, 'wordSetId' | 'id'>): string {
  return `${word.wordSetId}:${word.id}`;
}

export function normalizeMeaning(text: string): string {
  return text.trim().toLocaleLowerCase().replace(/\s+/g, ' ');
}

export function defaultTypingDefenseConfig(
  partial?: Partial<Omit<TypingDefenseConfig, 'mode'>>,
): TypingDefenseConfig {
  return {
    mode: 'TYPING_DEFENSE',
    wordCount: partial?.wordCount ?? 10,
    direction: partial?.direction ?? 'VI_EN',
    lives: partial?.lives ?? 3,
    countdownSeconds: partial?.countdownSeconds ?? 3,
    spawnIntervalMs: partial?.spawnIntervalMs ?? 1440,
    asteroidSpeed: partial?.asteroidSpeed ?? 0.42,
    maxConcurrent: partial?.maxConcurrent ?? 3,
    soundEnabled: partial?.soundEnabled ?? true,
    autoSpeak: partial?.autoSpeak ?? true,
  };
}

export function defaultMeaningBlastConfig(
  partial?: Partial<Omit<MeaningBlastConfig, 'mode'>>,
): MeaningBlastConfig {
  const count = partial?.answerCount ?? 4;
  const duration = partial?.levelDurationSeconds ?? 60;
  return {
    mode: 'MEANING_BLAST',
    countdownSeconds: partial?.countdownSeconds ?? 3,
    soundEnabled: partial?.soundEnabled ?? true,
    autoSpeak: partial?.autoSpeak ?? true,
    answerCount: clampAnswerCount(count),
    initialSpeed: partial?.initialSpeed ?? 'MEDIUM',
    levelDurationSeconds: clampDuration(duration),
  };
}

/** @deprecated Prefer defaultTypingDefenseConfig. Kept so existing callers stay typed as typing. */
export function defaultShooterConfig(
  partial?: Partial<Omit<TypingDefenseConfig, 'mode'>>,
): TypingDefenseConfig {
  return defaultTypingDefenseConfig(partial);
}

function clampAnswerCount(value: number): MeaningAnswerCount {
  if (value <= 3) return 3;
  if (value === 4) return 4;
  if (value === 5) return 5;
  if (value === 6) return 6;
  return 7;
}

function clampDuration(value: number): LevelDurationSeconds {
  if (value <= 30) return 30;
  if (value >= 90) return 90;
  return 60;
}

export function levelTargetFor(durationSeconds: number, levelNumber: number): number {
  return (durationSeconds / 30) * (30 + 5 * (levelNumber - 1));
}

export function targetLifetimeMs(speed: MeaningSpeed, levelNumber: number): number {
  const base = MEANING_BASE_MS[speed];
  return Math.max(MIN_TARGET_MS, Math.round(base / Math.pow(SPEED_GROWTH, levelNumber - 1)));
}

export function distinctMeaningCount(words: readonly WordDto[]): number {
  const seen = new Set<string>();
  for (const word of words) {
    const normalized = normalizeMeaning(word.meaning ?? '');
    if (normalized) seen.add(normalized);
  }
  return seen.size;
}

export function meaningPoolReady(words: readonly WordDto[], answerCount: number): boolean {
  return distinctMeaningCount(words) >= answerCount;
}

export function createShooterRun(
  questions: ShooterPrompt[],
  config: TypingDefenseConfig,
  runId: number,
): TypingDefenseRun {
  return {
    mode: 'TYPING_DEFENSE',
    runId,
    config: { ...config, mode: 'TYPING_DEFENSE' },
    questions: questions.map((question, index) => ({
      id: `q-${runId}-${index}-${question.word.id}`,
      index,
      question,
      resolved: false,
      needsReview: false,
    })),
    nextSpawnIndex: 0,
    asteroids: [],
    phase: 'COUNTDOWN',
    resumePhase: 'PLAYING',
    pauseReason: null,
    score: 0,
    combo: 1,
    maxCombo: 1,
    lives: Math.max(1, config.lives),
    resolvedCount: 0,
    correctCount: 0,
    attemptCount: 0,
    finished: false,
    activeElapsedMs: 0,
    pausedAtMs: null,
    levelRemainingMs: null,
    targetRemainingMs: null,
    level: 1,
    levelScore: 0,
    levelTarget: 0,
    streak: 1,
    maxStreak: 1,
    attempts: [],
    target: null,
    levelEndsAtMs: null,
    targetEndsAtMs: null,
    poolCursor: 0,
    cycle: 0,
    lastWordKey: null,
    levelResult: null,
    characterCorrect: 0,
    characterMistakes: 0,
    perfectWords: 0,
    currentWordMistakes: 0,
  };
}

export function createMeaningBlastRun(
  pool: WordDto[],
  config: MeaningBlastConfig,
  runId: number,
  rng: Rng = Math.random,
): MeaningBlastRun {
  const order = shuffleIndices(pool.length, rng);
  return {
    mode: 'MEANING_BLAST',
    runId,
    config: { ...config, mode: 'MEANING_BLAST' },
    questions: [],
    nextSpawnIndex: 0,
    asteroids: [],
    phase: 'COUNTDOWN',
    resumePhase: 'PLAYING',
    pauseReason: null,
    score: 0,
    combo: 1,
    maxCombo: 1,
    lives: 0,
    resolvedCount: 0,
    correctCount: 0,
    attemptCount: 0,
    finished: false,
    activeElapsedMs: 0,
    pausedAtMs: null,
    levelRemainingMs: null,
    targetRemainingMs: null,
    level: 1,
    levelScore: 0,
    levelTarget: levelTargetFor(config.levelDurationSeconds, 1),
    streak: 0,
    maxStreak: 0,
    attempts: [],
    target: null,
    levelEndsAtMs: null,
    targetEndsAtMs: null,
    pool: pool.map((word) => ({ ...word })),
    poolCursor: 0,
    cycle: 0,
    lastWordKey: null,
    levelResult: null,
    order,
    clockAtMs: null,
    feedbackUntilMs: null,
  };
}

function shuffleIndices(length: number, rng: Rng): number[] {
  const order = Array.from({ length }, (_, index) => index);
  for (let i = order.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    const temp = order[i];
    order[i] = order[j];
    order[j] = temp;
  }
  return order;
}

function isTyping(run: ShooterRun): run is TypingDefenseRun {
  return run.mode === 'TYPING_DEFENSE';
}

function isMeaning(run: ShooterRun): run is MeaningBlastRun {
  return run.mode === 'MEANING_BLAST';
}

/** Typing target is always the English word; the clue is the meaning. */
export function asteroidTexts(question: ShooterPrompt): { targetText: string; clueText: string } {
  return {
    targetText: question.word.word,
    clueText: question.word.meaning,
  };
}

export function spawnAsteroid(run: ShooterRun): ShooterRun {
  if (!isTyping(run)) return run;
  if (run.phase !== 'PLAYING' && run.phase !== 'COUNTDOWN') return run;
  const activeAsteroids = run.asteroids.filter((item) => item.status === 'ACTIVE');
  if (activeAsteroids.length >= run.config.maxConcurrent) return run;

  const activeInitials = new Set(
    activeAsteroids.map((item) => item.targetText[0]?.toLowerCase()).filter(Boolean),
  );
  let questionIndex = -1;
  for (let index = run.nextSpawnIndex; index < run.questions.length; index += 1) {
    const candidate = run.questions[index];
    if (candidate.resolved) continue;
    const initial = candidate.question.word.word[0]?.toLowerCase();
    if (!initial || activeInitials.has(initial)) continue;
    questionIndex = index;
    break;
  }
  if (questionIndex < 0) {
    questionIndex = run.questions.findIndex(
      (candidate, index) => index >= run.nextSpawnIndex && !candidate.resolved,
    );
  }
  const question = run.questions[questionIndex];
  if (!question || question.resolved) return run;
  const texts = asteroidTexts(question.question);
  const idx = run.nextSpawnIndex;
  const baseX = LANES[idx % LANES.length];
  const asteroid: ShooterAsteroid = {
    id: `ast-${run.runId}-${idx}`,
    questionId: question.id,
    wordId: question.question.word.id,
    targetText: texts.targetText,
    clueText: texts.clueText,
    status: 'ACTIVE',
    x: baseX,
    y: 8 + (idx % 2) * 8,
    baseX,
    rotation: 0,
    rotationSpeed: idx % 2 === 0 ? 1.8 : -1.8,
    oscOffset: idx * 1.3,
    oscSpeed: 1.1,
    oscAmp: 6,
    speed: run.config.asteroidSpeed,
    typedProgress: 0,
    variant: (idx % 3) as 0 | 1 | 2,
  };
  return {
    ...run,
    questions:
      questionIndex === run.nextSpawnIndex
        ? run.questions
        : [
            ...run.questions.slice(0, run.nextSpawnIndex),
            question,
            ...run.questions.slice(run.nextSpawnIndex, questionIndex),
            ...run.questions.slice(questionIndex + 1),
          ].map((item, index) => ({ ...item, index })),
    nextSpawnIndex: run.nextSpawnIndex + 1,
    asteroids: [...run.asteroids, asteroid],
  };
}

export function beginPlaying(run: ShooterRun, nowMs = 0, rng: Rng = Math.random): ShooterRun {
  if (run.phase !== 'COUNTDOWN') return run;
  if (isMeaning(run)) return beginMeaningLevel({ ...run, phase: 'PLAYING' }, nowMs, rng);
  let next: TypingDefenseRun = { ...run, phase: 'PLAYING' };
  next = spawnAsteroid(next) as TypingDefenseRun;
  next = spawnAsteroid(next) as TypingDefenseRun;
  return next;
}

export function pauseRun(run: ShooterRun, reason: PauseReason, nowMs?: number): ShooterRun {
  if (run.phase !== 'PLAYING' && run.phase !== 'COUNTDOWN' && run.phase !== 'LEVEL_TRANSITION') {
    return run;
  }
  if (isMeaning(run) && run.phase === 'PLAYING' && nowMs != null) {
    return {
      ...freezeMeaning(run, nowMs),
      resumePhase: run.phase,
      phase: reason === 'EXIT' ? 'EXIT_CONFIRM' : 'PAUSED',
      pauseReason: reason,
    };
  }
  return {
    ...run,
    resumePhase: run.phase,
    phase: reason === 'EXIT' ? 'EXIT_CONFIRM' : 'PAUSED',
    pauseReason: reason,
  };
}

export function requestExit(run: ShooterRun, nowMs?: number): ShooterRun {
  if (run.phase === 'EXIT_CONFIRM' || run.phase === 'FINISHED') return run;
  if (
    run.phase === 'PAUSED' ||
    run.phase === 'PLAYING' ||
    run.phase === 'COUNTDOWN' ||
    run.phase === 'LEVEL_TRANSITION'
  ) {
    const frozen =
      isMeaning(run) && run.phase === 'PLAYING' && nowMs != null ? freezeMeaning(run, nowMs) : run;
    return {
      ...frozen,
      resumePhase: run.phase,
      phase: 'EXIT_CONFIRM',
      pauseReason: 'EXIT',
    };
  }
  if (run.phase === 'CONFIG' || run.phase === 'REVIEW') {
    return { ...run, phase: 'EXIT_CONFIRM', resumePhase: run.phase, pauseReason: 'EXIT' };
  }
  return run;
}

export function cancelExit(run: ShooterRun, nowMs?: number): ShooterRun {
  if (run.phase !== 'EXIT_CONFIRM') return run;
  const resume = run.resumePhase === 'EXIT_CONFIRM' ? 'PLAYING' : run.resumePhase;
  const restored = isMeaning(run)
    ? thawMeaning(run, nowMs ?? run.pausedAtMs ?? 0, resume === 'PLAYING')
    : run;
  return { ...restored, phase: resume, pauseReason: null };
}

export function resumeRun(run: ShooterRun, nowMs?: number): ShooterRun {
  if (run.phase !== 'PAUSED') return run;
  if (isMeaning(run)) {
    const phase =
      run.resumePhase === 'COUNTDOWN'
        ? 'COUNTDOWN'
        : run.resumePhase === 'LEVEL_TRANSITION'
          ? 'LEVEL_TRANSITION'
          : 'PLAYING';
    return {
      ...thawMeaning(run, nowMs ?? run.pausedAtMs ?? 0, phase === 'PLAYING'),
      phase,
      pauseReason: null,
    };
  }
  const phase = run.resumePhase === 'COUNTDOWN' ? 'COUNTDOWN' : 'PLAYING';
  return { ...run, phase, pauseReason: null };
}

function syncMeaningElapsed(run: MeaningBlastRun, nowMs: number): MeaningBlastRun {
  if (run.clockAtMs == null) return run;
  const capped = run.levelEndsAtMs == null ? nowMs : Math.min(nowMs, run.levelEndsAtMs);
  return {
    ...run,
    activeElapsedMs: run.activeElapsedMs + Math.max(0, capped - run.clockAtMs),
    clockAtMs: capped,
  };
}

function freezeMeaning(run: MeaningBlastRun, nowMs: number): MeaningBlastRun {
  const synced = syncMeaningElapsed(run, nowMs);
  return {
    ...synced,
    pausedAtMs: nowMs,
    clockAtMs: null,
    levelRemainingMs:
      synced.levelEndsAtMs == null
        ? synced.levelRemainingMs
        : Math.max(0, synced.levelEndsAtMs - nowMs),
    targetRemainingMs:
      synced.targetEndsAtMs == null
        ? synced.targetRemainingMs
        : Math.max(0, synced.targetEndsAtMs - nowMs),
    feedbackUntilMs:
      synced.feedbackUntilMs == null ? null : Math.max(0, synced.feedbackUntilMs - nowMs),
    levelEndsAtMs: null,
    targetEndsAtMs: null,
  };
}

function thawMeaning(run: MeaningBlastRun, nowMs: number, playing: boolean): MeaningBlastRun {
  if (run.levelRemainingMs == null && run.targetRemainingMs == null) {
    return { ...run, pausedAtMs: null, clockAtMs: playing ? nowMs : null };
  }
  return {
    ...run,
    pausedAtMs: null,
    clockAtMs: playing ? nowMs : null,
    levelEndsAtMs: run.levelRemainingMs == null ? null : nowMs + run.levelRemainingMs,
    targetEndsAtMs: run.targetRemainingMs == null ? null : nowMs + run.targetRemainingMs,
    feedbackUntilMs: run.feedbackUntilMs == null ? null : nowMs + run.feedbackUntilMs,
    levelRemainingMs: null,
    targetRemainingMs: null,
  };
}

function markQuestion(
  run: TypingDefenseRun,
  questionId: string,
  correct: boolean,
): { run: TypingDefenseRun; question: ShooterQuestionState | undefined } {
  let found: ShooterQuestionState | undefined;
  const questions = run.questions.map((item) => {
    if (item.id !== questionId || item.resolved) return item;
    found = { ...item, resolved: true, needsReview: item.needsReview || !correct };
    return found;
  });
  return { run: { ...run, questions }, question: found };
}

function applyOutcome(
  run: TypingDefenseRun,
  asteroidId: string,
  outcome: ResolveOutcome,
): ResolveResult {
  if (run.phase !== 'PLAYING' && run.phase !== 'FINISHED') return { run, applied: false };
  const asteroid = run.asteroids.find((item) => item.id === asteroidId);
  if (!asteroid || asteroid.status !== 'ACTIVE') return { run, applied: false };
  const question = run.questions.find((item) => item.id === asteroid.questionId);
  if (!question || question.resolved) return { run, applied: false };

  const correct = outcome === 'HIT';
  const marked = markQuestion(run, question.id, correct);
  if (!marked.question) return { run, applied: false };

  const nextStatus: ShooterAsteroidStatus =
    outcome === 'IMPACT' ? 'IMPACTED' : outcome === 'HIT' ? 'DESTROYED' : 'ACTIVE';
  let next: TypingDefenseRun = {
    ...marked.run,
    asteroids: marked.run.asteroids.map((item) =>
      item.id === asteroidId ? { ...item, status: nextStatus } : item,
    ),
    attemptCount: run.attemptCount + 1,
    resolvedCount: outcome === 'WRONG_CHOICE' ? run.resolvedCount : run.resolvedCount + 1,
  };

  let points = 0;
  if (correct) {
    const wordLength = Math.max(1, asteroid.targetText.trim().length);
    const urgencyBonus = Math.max(0, Math.round((82 - asteroid.y) * 0.4));
    const perfectBonus = run.currentWordMistakes === 0 ? 25 : 0;
    const comboMultiplier = 1 + Math.min(Math.max(run.combo - 1, 0), 10) * 0.1;
    points = Math.round((20 + wordLength * 5 + urgencyBonus + perfectBonus) * comboMultiplier);
    const combo = Math.min(next.combo + 1, 10);
    next = {
      ...next,
      score: next.score + points,
      correctCount: next.correctCount + 1,
      combo,
      maxCombo: Math.max(next.maxCombo, combo),
      streak: combo,
      maxStreak: Math.max(next.maxStreak, combo),
    };
  } else if (outcome === 'WRONG_CHOICE') {
    next = {
      ...marked.run,
      questions: run.questions.map((item) =>
        item.id === question.id ? { ...item, resolved: false, needsReview: true } : item,
      ),
      combo: 1,
      streak: 1,
      lives: Math.max(0, run.lives - 1),
      attemptCount: run.attemptCount + 1,
    };
  } else {
    next = {
      ...next,
      combo: 1,
      streak: 1,
      lives: Math.max(0, next.lives - 1),
    };
  }

  return {
    run: next,
    applied: true,
    outcome,
    correct,
    question: marked.question,
    asteroid,
    finished: false,
    points,
  };
}

function settleRun(run: TypingDefenseRun): TypingDefenseRun {
  const next: TypingDefenseRun = {
    ...run,
    asteroids: run.asteroids.filter((item) => item.status === 'ACTIVE'),
  };
  const unresolvedLeft = next.questions.some((item) => !item.resolved);
  const activeLeft = next.asteroids.some((item) => item.status === 'ACTIVE');
  const queueDone = next.nextSpawnIndex >= next.questions.length;
  if (next.finished || next.lives <= 0 || (!unresolvedLeft && !activeLeft && queueDone)) {
    return { ...next, finished: true, phase: 'FINISHED' };
  }
  return next;
}

export function resolveAsteroid(
  run: ShooterRun,
  asteroidId: string,
  outcome: ResolveOutcome,
): ResolveResult {
  if (!isTyping(run) || run.phase !== 'PLAYING' || run.finished) return { run, applied: false };
  const applied = applyOutcome(run, asteroidId, outcome);
  if (!applied.applied) return applied;
  const settled = settleRun(applied.run as TypingDefenseRun);
  return { ...applied, run: settled, finished: settled.finished };
}

/** Records every impact before dropping non-active entities or finishing once. */
export function resolveImpacts(
  run: ShooterRun,
  asteroidIds: readonly string[],
): { run: ShooterRun; results: ResolveResult[] } {
  if (!isTyping(run) || run.phase !== 'PLAYING' || run.finished) {
    return { run, results: asteroidIds.map(() => ({ run, applied: false })) };
  }
  let current: TypingDefenseRun = run;
  const results: ResolveResult[] = [];
  for (const id of asteroidIds) {
    const applied = applyOutcome(current, id, 'IMPACT');
    results.push(applied);
    if (applied.applied) current = applied.run as TypingDefenseRun;
  }
  const settled = settleRun(current);
  return {
    run: settled,
    results: results.map((item) =>
      item.applied ? { ...item, run: settled, finished: settled.finished } : item,
    ),
  };
}

export function advancePhysics(
  run: ShooterRun,
  tick: number,
  options?: { reducedMotion?: boolean; spawnEvery?: number },
): { run: ShooterRun; impacted: ShooterAsteroid[] } {
  if (!isTyping(run) || run.phase !== 'PLAYING') return { run, impacted: [] };
  const spawnEvery = options?.spawnEvery ?? 18;
  let next: TypingDefenseRun = run;
  if (tick > 0 && tick % spawnEvery === 0) {
    next = spawnAsteroid(next) as TypingDefenseRun;
  }
  const impacted: ShooterAsteroid[] = [];
  const moved: ShooterAsteroid[] = [];
  for (const ast of next.asteroids) {
    if (ast.status !== 'ACTIVE') continue;
    const newY = ast.y + ast.speed;
    if (newY >= 82) {
      impacted.push(ast);
      continue;
    }
    const reduced = options?.reducedMotion === true;
    moved.push({
      ...ast,
      y: newY,
      x: reduced
        ? ast.baseX
        : ast.baseX + Math.sin(tick * 0.08 * ast.oscSpeed + ast.oscOffset) * ast.oscAmp,
      rotation: reduced ? 0 : (ast.rotation + ast.rotationSpeed) % 360,
    });
  }
  const positioned: TypingDefenseRun = { ...next, asteroids: [...moved, ...impacted] };
  const resolved = resolveImpacts(
    positioned,
    impacted.map((item) => item.id),
  );
  return { run: resolved.run, impacted };
}

export function findTypingTarget(
  run: ShooterRun,
  char: string,
  activeId: string | null,
): ShooterAsteroid | null {
  if (!isTyping(run)) return null;
  const ch = char.toLowerCase();
  const active = run.asteroids.find((item) => item.id === activeId && item.status === 'ACTIVE');
  if (active) return active;
  const candidates = run.asteroids
    .filter(
      (item) =>
        item.status === 'ACTIVE' &&
        item.typedProgress === 0 &&
        item.targetText[0]?.toLowerCase() === ch,
    )
    .sort((a, b) => b.y - a.y);
  return candidates[0] ?? null;
}

export function applyTypingChar(
  run: ShooterRun,
  char: string,
  activeId: string | null,
): {
  run: ShooterRun;
  activeId: string | null;
  completed: ResolveResult | null;
  locked: ShooterAsteroid | null;
} {
  if (!isTyping(run) || run.phase !== 'PLAYING')
    return { run, activeId, completed: null, locked: null };
  const target = findTypingTarget(run, char, activeId);
  if (!target) return { run, activeId, completed: null, locked: null };
  const expected = target.targetText[target.typedProgress]?.toLowerCase();
  if (char.toLowerCase() !== expected) {
    return {
      run: {
        ...run,
        characterMistakes: run.characterMistakes + 1,
        currentWordMistakes: run.currentWordMistakes + 1,
        combo: 1,
        streak: 1,
      },
      activeId: target.id,
      completed: null,
      locked: target,
    };
  }
  const nextProgress = target.typedProgress + 1;
  const typedRun: TypingDefenseRun = {
    ...run,
    characterCorrect: run.characterCorrect + 1,
    asteroids: run.asteroids.map((item) =>
      item.id === target.id ? { ...item, typedProgress: nextProgress } : item,
    ),
  };
  if (nextProgress >= target.targetText.length) {
    const resolved = resolveAsteroid(typedRun, target.id, 'HIT');
    if (resolved.run.mode === 'TYPING_DEFENSE') {
      resolved.run = {
        ...resolved.run,
        perfectWords: resolved.run.perfectWords + (run.currentWordMistakes === 0 ? 1 : 0),
        currentWordMistakes: 0,
      };
    }
    return { run: resolved.run, activeId: null, completed: resolved, locked: target };
  }
  return {
    run: typedRun,
    activeId: target.id,
    completed: null,
    locked: target,
  };
}

export function activeQuestionForQuickFire(
  run: ShooterRun,
  activeId: string | null,
): ShooterQuestionState | null {
  if (!isTyping(run) || !activeId) return null;
  const activeAst = run.asteroids.find((item) => item.id === activeId && item.status === 'ACTIVE');
  if (!activeAst) return null;
  return run.questions.find((item) => item.id === activeAst.questionId && !item.resolved) ?? null;
}

export function quickFire(
  run: ShooterRun,
  activeId: string | null,
  choice: string,
): { run: ShooterRun; result: ResolveResult; activeId: string | null } {
  if (!isTyping(run) || !activeId) return { run, result: { run, applied: false }, activeId };
  const asteroid = run.asteroids.find((item) => item.id === activeId && item.status === 'ACTIVE');
  if (!asteroid) return { run, result: { run, applied: false }, activeId };
  const question = run.questions.find((item) => item.id === asteroid.questionId && !item.resolved);
  if (!question) return { run, result: { run, applied: false }, activeId };
  const correct =
    choice.trim().toLowerCase() === question.question.correctAnswer.trim().toLowerCase();
  if (!correct) {
    const alreadyReviewed = run.questions.some(
      (item) => item.id === question.id && item.needsReview,
    );
    if (alreadyReviewed) return { run, result: { run, applied: false }, activeId };
  }
  const result = resolveAsteroid(run, asteroid.id, correct ? 'HIT' : 'WRONG_CHOICE');
  return {
    run: result.run,
    result,
    activeId: result.applied && result.correct ? null : activeId,
  };
}

export function lockTypingTarget(run: ShooterRun, asteroidId: string): ShooterAsteroid | null {
  if (!isTyping(run) || run.phase !== 'PLAYING') return null;
  return run.asteroids.find((item) => item.id === asteroidId && item.status === 'ACTIVE') ?? null;
}

export function cancelTypingProgress(
  run: ShooterRun,
  activeId: string | null,
): { run: ShooterRun; activeId: null } {
  if (!isTyping(run) || !activeId) return { run, activeId: null };
  return {
    run: {
      ...run,
      currentWordMistakes: 0,
      asteroids: run.asteroids.map((item) =>
        item.id === activeId ? { ...item, typedProgress: 0 } : item,
      ),
    },
    activeId: null,
  };
}

export function removeLastTypedCharacter(
  run: ShooterRun,
  activeId: string | null,
): TypingDefenseRun | null {
  if (!isTyping(run) || !activeId) return null;
  const target = run.asteroids.find((item) => item.id === activeId && item.status === 'ACTIVE');
  if (!target || target.typedProgress <= 0) return run;
  return {
    ...run,
    asteroids: run.asteroids.map((item) =>
      item.id === activeId ? { ...item, typedProgress: item.typedProgress - 1 } : item,
    ),
  };
}

export function submitTypedWord(
  run: ShooterRun,
  typed: string,
  activeId: string | null,
): { run: ShooterRun; result: ResolveResult; activeId: string | null } {
  const normalized = typed.trim().toLowerCase();
  if (!isTyping(run) || !normalized || run.phase !== 'PLAYING') {
    return { run, result: { run, applied: false }, activeId };
  }
  const matches = run.asteroids.filter(
    (item) => item.status === 'ACTIVE' && item.targetText.trim().toLowerCase() === normalized,
  );
  const preferred =
    matches.find((item) => item.id === activeId) ?? [...matches].sort((a, b) => b.y - a.y)[0];
  if (!preferred) return { run, result: { run, applied: false }, activeId };
  const result = resolveAsteroid(run, preferred.id, 'HIT');
  return { run: result.run, result, activeId: result.applied ? null : activeId };
}

export function reviewWords(run: ShooterRun): WordDto[] {
  const seen = new Set<string>();
  const words: WordDto[] = [];
  for (const item of run.questions) {
    if (!item.needsReview) continue;
    const key = wordIdentity(item.question.word);
    if (seen.has(key)) continue;
    seen.add(key);
    words.push(item.question.word);
  }
  return words;
}

export function accuracyOf(run: ShooterRun): number {
  if (run.attemptCount <= 0) return 100;
  return Math.round((run.correctCount / run.attemptCount) * 100);
}

function reshuffle(run: MeaningBlastRun, rng: Rng): MeaningBlastRun {
  return {
    ...run,
    order: shuffleIndices(run.pool.length, rng),
    poolCursor: 0,
    cycle: run.cycle + 1,
  };
}

function takeNextWord(
  run: MeaningBlastRun,
  rng: Rng,
): { run: MeaningBlastRun; word: WordDto | null } {
  let current = run;
  if (current.pool.length === 0) return { run: current, word: null };
  if (current.poolCursor >= current.order.length) current = reshuffle(current, rng);
  let guard = 0;
  while (guard < current.pool.length + 1) {
    if (current.poolCursor >= current.order.length) current = reshuffle(current, rng);
    const index = current.order[current.poolCursor];
    current = { ...current, poolCursor: current.poolCursor + 1 };
    const word = current.pool[index];
    const key = word ? wordIdentity(word) : '';
    if (word && key !== current.lastWordKey) return { run: current, word };
    if (word && current.pool.length === 1) return { run: current, word };
    guard += 1;
  }
  return { run: current, word: null };
}

export function createMeaningTarget(
  run: MeaningBlastRun,
  nowMs: number,
  rng: Rng = Math.random,
): MeaningBlastRun {
  if (run.phase !== 'PLAYING') return run;
  const picked = takeNextWord(run, rng);
  if (!picked.word) return picked.run;
  const targetWord = picked.word;
  const correctKey = wordIdentity(targetWord);
  const correctNorm = normalizeMeaning(targetWord.meaning ?? '');
  if (!correctNorm)
    return createMeaningTarget({ ...picked.run, lastWordKey: correctKey }, nowMs, rng);
  const used = new Set<string>([correctNorm]);
  const distractors: MeaningChoice[] = [];
  const candidates = picked.run.pool.filter((word) => wordIdentity(word) !== correctKey);
  const order = shuffleIndices(candidates.length, rng);
  for (const index of order) {
    if (distractors.length >= picked.run.config.answerCount - 1) break;
    const source = candidates[index];
    const normalized = normalizeMeaning(source.meaning ?? '');
    if (!normalized || used.has(normalized)) continue;
    used.add(normalized);
    distractors.push({
      id: '',
      sourceWordKey: wordIdentity(source),
      text: source.meaning.trim(),
      correct: false,
    });
  }
  if (distractors.length < picked.run.config.answerCount - 1) {
    return { ...picked.run, lastWordKey: correctKey, target: null };
  }
  const sequence = picked.run.nextSpawnIndex;
  const occurrenceId = `q-${picked.run.runId}-${picked.run.level}-${sequence}-${correctKey}`;
  const lifetime = targetLifetimeMs(picked.run.config.initialSpeed, picked.run.level);
  const correct: MeaningChoice = {
    id: '',
    sourceWordKey: correctKey,
    text: targetWord.meaning.trim(),
    correct: true,
  };
  const unordered = [correct, ...distractors];
  const choiceOrder = shuffleIndices(unordered.length, rng);
  const choices = choiceOrder.map((index, position) => {
    const choice = unordered[index];
    return {
      ...choice,
      id: `${occurrenceId}-c${position}-${choice.sourceWordKey}`,
    };
  });
  const occurrence: ShooterQuestionState = {
    id: occurrenceId,
    index: sequence,
    question: {
      prompt: targetWord.word,
      correctAnswer: targetWord.meaning,
      choices: choices.map((choice) => choice.text),
      word: targetWord,
    },
    resolved: false,
    needsReview: false,
  };
  const target: MeaningTarget = {
    id: occurrenceId,
    occurrenceId,
    targetWordKey: correctKey,
    prompt: targetWord.word,
    choices,
    startedAtMs: nowMs,
    endsAtMs: nowMs + lifetime,
    status: 'ACTIVE',
  };
  return {
    ...picked.run,
    questions: [...picked.run.questions, occurrence],
    nextSpawnIndex: sequence + 1,
    lastWordKey: correctKey,
    target,
    targetEndsAtMs: nowMs + lifetime,
  };
}

export function beginMeaningLevel(
  run: MeaningBlastRun,
  nowMs: number,
  rng: Rng = Math.random,
): MeaningBlastRun {
  const opened: MeaningBlastRun = {
    ...run,
    phase: 'PLAYING',
    levelScore: 0,
    levelTarget: levelTargetFor(run.config.levelDurationSeconds, run.level),
    levelResult: null,
    levelEndsAtMs: nowMs + run.config.levelDurationSeconds * 1000,
    levelRemainingMs: null,
    target: null,
    targetEndsAtMs: null,
    clockAtMs: nowMs,
    feedbackUntilMs: null,
  };
  return createMeaningTarget(opened, nowMs, rng);
}

function resolveMeaning(
  run: MeaningBlastRun,
  outcome: MeaningOutcome,
  nowMs: number,
  rng: Rng,
): MeaningResolutionResult {
  const target = run.target;
  if (!target || target.status !== 'ACTIVE') return { run, applied: false };
  const occurrence = run.questions.find(
    (item) => item.id === target.occurrenceId && !item.resolved,
  );
  if (!occurrence) return { run, applied: false };
  const correct = outcome === 'CORRECT';
  const previousStreak = run.streak;
  const newStreak = correct ? previousStreak + 1 : 0;
  const streakBonus = correct ? Math.min(Math.max(newStreak - 1, 0), 5) : 0;
  const pointsDelta = correct ? 5 + streakBonus : -2;
  const score = Math.max(0, run.score + pointsDelta);
  const levelScore = Math.max(0, run.levelScore + pointsDelta);
  const maxStreak = Math.max(run.maxStreak, newStreak);
  const resolvedOccurrence: ShooterQuestionState = {
    ...occurrence,
    resolved: true,
    needsReview: occurrence.needsReview || !correct,
  };
  const attempt: ShooterAttempt = {
    occurrenceId: occurrence.id,
    wordKey: wordIdentity(occurrence.question.word),
    outcome,
    pointsDelta: score - run.score,
    level: run.level,
    resolvedAtMs: nowMs,
  };
  const closed: MeaningBlastRun = {
    ...run,
    questions: run.questions.map((item) => (item.id === occurrence.id ? resolvedOccurrence : item)),
    target: { ...target, status: 'RESOLVED' },
    targetEndsAtMs: null,
    score,
    levelScore,
    streak: newStreak,
    maxStreak,
    combo: Math.max(1, newStreak),
    maxCombo: Math.max(run.maxCombo, Math.max(1, newStreak)),
    correctCount: run.correctCount + (correct ? 1 : 0),
    attemptCount: run.attemptCount + 1,
    resolvedCount: run.resolvedCount + 1,
    attempts: [...run.attempts, attempt],
    activeElapsedMs: run.activeElapsedMs,
    feedbackUntilMs: nowMs + (correct ? 700 : 1100),
  };
  if (closed.levelEndsAtMs != null && nowMs >= closed.levelEndsAtMs) {
    return finishMeaningLevel({ ...closed, feedbackUntilMs: null }, nowMs, {
      outcome,
      occurrence: resolvedOccurrence,
      pointsDelta: attempt.pointsDelta,
    });
  }
  const continued = createMeaningTarget({ ...closed, feedbackUntilMs: null }, nowMs, rng);
  return {
    run: { ...continued, feedbackUntilMs: closed.feedbackUntilMs },
    applied: true,
    outcome,
    occurrence: resolvedOccurrence,
    pointsDelta: attempt.pointsDelta,
    nextTargetCreated: continued.target?.status === 'ACTIVE',
  };
}

/** Clears answer feedback once its stored deadline has passed. Safe to call after pause/resume. */
export function releaseMeaningFeedback(run: MeaningBlastRun, nowMs: number): MeaningBlastRun {
  if (run.feedbackUntilMs == null || nowMs < run.feedbackUntilMs) return run;
  return { ...run, feedbackUntilMs: null };
}

function finishMeaningLevel(
  run: MeaningBlastRun,
  nowMs: number,
  prior?: { outcome: MeaningOutcome; occurrence: ShooterQuestionState; pointsDelta: number },
): MeaningResolutionResult {
  const synced = syncMeaningElapsed(run, nowMs);
  const passed = synced.levelScore >= synced.levelTarget;
  if (!passed) {
    const failed: MeaningBlastRun = {
      ...synced,
      phase: 'FINISHED',
      finished: true,
      levelResult: 'FAILED',
      clockAtMs: null,
      target: synced.target ? { ...synced.target, status: 'RESOLVED' } : null,
      targetEndsAtMs: null,
      levelEndsAtMs: null,
    };
    return {
      run: failed,
      applied: true,
      outcome: prior?.outcome,
      occurrence: prior?.occurrence,
      pointsDelta: prior?.pointsDelta,
      levelResult: 'FAILED',
    };
  }
  const transition: MeaningBlastRun = {
    ...synced,
    phase: 'LEVEL_TRANSITION',
    levelResult: 'PASSED',
    resumePhase: 'LEVEL_TRANSITION',
    clockAtMs: null,
    target: null,
    targetEndsAtMs: null,
    levelEndsAtMs: null,
  };
  return {
    run: transition,
    applied: true,
    outcome: prior?.outcome,
    occurrence: prior?.occurrence,
    pointsDelta: prior?.pointsDelta,
    levelResult: 'PASSED',
  };
}

export function selectMeaningChoice(
  run: MeaningBlastRun,
  choiceId: string,
  nowMs: number,
  rng: Rng = Math.random,
): MeaningResolutionResult {
  if (run.phase !== 'PLAYING' || run.finished) return { run, applied: false };
  if (run.levelEndsAtMs != null && nowMs >= run.levelEndsAtMs) {
    return advanceMeaningClock(run, nowMs, rng);
  }
  if (run.targetEndsAtMs != null && nowMs >= run.targetEndsAtMs) {
    return advanceMeaningClock(run, nowMs, rng);
  }
  const target = run.target;
  if (!target || target.status !== 'ACTIVE') return { run, applied: false };
  const choice = target.choices.find((item) => item.id === choiceId);
  if (!choice) return { run, applied: false };
  return resolveMeaning(run, choice.correct ? 'CORRECT' : 'WRONG_CHOICE', nowMs, rng);
}

export function advanceMeaningClock(
  run: MeaningBlastRun,
  nowMs: number,
  rng: Rng = Math.random,
): MeaningResolutionResult {
  if (run.phase !== 'PLAYING' || run.finished) return { run, applied: false };
  const withElapsed = syncMeaningElapsed(run, nowMs);
  if (run.levelEndsAtMs != null && nowMs >= run.levelEndsAtMs) {
    const unresolved = run.target && run.target.status === 'ACTIVE';
    const closed: MeaningBlastRun = unresolved
      ? { ...withElapsed, target: { ...run.target!, status: 'RESOLVED' }, targetEndsAtMs: null }
      : withElapsed;
    return finishMeaningLevel(closed, run.levelEndsAtMs);
  }
  if (
    run.targetEndsAtMs != null &&
    nowMs >= run.targetEndsAtMs &&
    run.target?.status === 'ACTIVE'
  ) {
    return resolveMeaning(withElapsed, 'TIMEOUT', run.targetEndsAtMs, rng);
  }
  return { run: withElapsed, applied: false };
}

export function completeMeaningLevel(run: MeaningBlastRun, nowMs: number): MeaningResolutionResult {
  if (run.phase !== 'PLAYING') return { run, applied: false };
  return finishMeaningLevel(run, nowMs);
}

export function beginNextMeaningLevel(
  run: MeaningBlastRun,
  nowMs: number,
  rng: Rng = Math.random,
): MeaningBlastRun {
  if (run.phase !== 'LEVEL_TRANSITION' || run.levelResult !== 'PASSED') return run;
  return beginMeaningLevel({ ...run, level: run.level + 1, levelResult: null }, nowMs, rng);
}
