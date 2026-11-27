export interface ApiEnvelope<T> {
  message: string;
  data: T;
  code: number;
}

export interface PageDto<T> {
  items: T[];
  page: number;
  size: number;
  totalElements: number;
  totalPages: number;
  hasNext: boolean;
  hasPrevious: boolean;
}

export interface CategoryDto {
  id: number;
  name: string;
  slug: string;
  description: string | null;
}

export interface CollectionCardDto {
  id: number;
  name: string;
  slug: string;
  description: string | null;
  thumbnailUrl: string | null;
  level: string | null;
  plan: string;
  categories: CategoryDto[];
  displayOrder: number | null;
  isPublished: boolean;
  wordSetCount: number;
  totalWords: number;
  groupingMode: string | null;
}

export interface WordSetDto {
  id: number;
  name: string;
  description: string | null;
  vocabularySetId: number;
  vocabularySetName: string;
  displayOrder: number | null;
  wordCount: number;
  groupKey: string | null;
  groupLabel: string | null;
  groupSortOrder: number | null;
  cefrLevel: string | null;
}

export interface WordDto {
  id: number;
  word: string;
  meaning: string;
  pronunciation: string | null;
  exampleSentence: string | null;
  audioUrl: string | null;
  imageUrl: string | null;
  partOfSpeech: string | null;
  level: string | null;
  wordSetId: number;
  pronunciationUs: string | null;
  pronunciationUk: string | null;
  audioUsUrl: string | null;
  audioUkUrl: string | null;
  definitionEn: string | null;
}

export interface RatingPreviewDto {
  rating: string;
  intervalDays: number;
  status: string;
  nextReviewAt: string;
}

export interface SessionQueueProgressDto {
  completedTurns: number;
  remainingTurns: number;
  repeatTurns: number;
  currentExposure: number;
  maxExposures: number;
}

export interface SessionViewDto {
  sessionId: string;
  status: string;
  revision: number;
  intent: string;
  mode: string;
  source: string;
  occurrenceId: string | null;
  vocabularyId: number | null;
  itemState: string | null;
  expectedProgressRevision: number | null;
  prompt: string | null;
  ipa: string | null;
  answer: string | null;
  example: string | null;
  imageUrl: string | null;
  audioUrl: string | null;
  ratingPreviews: RatingPreviewDto[];
  uniqueTotal: number;
  uniqueCompleted: number;
  reinforcementCount: number;
  againRequeued: boolean;
  againPolicy: string;
  scheduleImpact: string;
  expiresAt: string;
  summary: string | null;
  previewAsOf: string | null;
  asOf: string;
  itemMode: string | null;
  clozePrompt: string | null;
  checkOutcome: string | null;
  userAnswer: string | null;
  /** Speech input for LISTENING only; never display as the question text. */
  listeningText?: string | null;
  /** Optional for historical receipts / rolling server upgrades. Never inferred locally. */
  queueProgress?: SessionQueueProgressDto | null;
}

export interface CreateSessionBody {
  source: 'WORD_SET' | 'DAILY_DUE';
  sourceId: number | null;
  intent: 'SRS' | 'CRAM';
  mode: 'FLASHCARD' | 'REVERSE' | 'TYPING' | 'LISTENING' | 'CLOZE' | 'MIXED';
  limit: number;
  seed: number;
}

export interface SessionAvailabilityDto {
  counts: Record<CreateSessionBody['mode'], number>;
  maxSessionWords: number;
}

export interface SessionActionBody {
  clientEventId: string;
  occurrenceId: string;
  expectedSessionRevision: number;
  expectedProgressRevision: number | null;
  action: 'REVEAL' | 'RATE' | 'CHECK';
  rating: string | null;
  text?: string | null;
}

export interface TerminalBody {
  clientEventId: string;
  expectedSessionRevision: number;
}

export interface ReadingBlankDto {
  id: string;
  index: number;
  vocabularyId: number;
  hint: string;
}

export interface ReadingExerciseDto {
  id: string;
  title: string;
  topic: string;
  cefrLevel: string;
  passage: string;
  blanks: ReadingBlankDto[];
  wordBank: string[];
  status: string;
}

export interface GradeReadingResultDto {
  blankId: string;
  correct: boolean;
  revealed: boolean;
  expectedWord: string;
  userAnswer: string;
}

export interface GradeReadingResponseDto {
  exerciseId: string;
  score: number;
  total: number;
  accuracy: number;
  results: GradeReadingResultDto[];
}

export interface ProgressStatsDto {
  wordsLearned: number;
  dueToday: number;
  mastered: number;
}

export interface LearnedWordDto {
  progressId: number;
  vocabularyId: number;
  word: string;
  meaning: string;
  pronunciation: string | null;
  partOfSpeech: string | null;
  status: string;
  easeFactor: number;
  intervalDays: number;
  repetitions: number;
  lastReviewedAt: string | null;
  nextReviewAt: string | null;
  collectionName: string;
  wordSetName: string;
  audioUrl: string | null;
}

export interface VocabularyApiError {
  status: number;
  domainCode: string;
  message: string;
}
