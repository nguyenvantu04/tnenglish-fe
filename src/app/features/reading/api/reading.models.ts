export type QuestionType =
  | 'SINGLE_CHOICE'
  | 'TRUE_FALSE_NOT_GIVEN'
  | 'GAP_FILL'
  | 'MATCHING_HEADINGS'
  | 'SHORT_ANSWER';
export type AttemptStatus = 'IN_PROGRESS' | 'SUBMITTED' | 'ABANDONED' | 'CANCELLED';
export interface Provenance {
  sourceName: string;
  author: string;
  sourceUrl: string;
  rightsUrl: string;
  license: string;
  attribution: string;
  rightsConfirmed: boolean;
  levelBasis: string;
  questionAuthor: string;
}
export interface ReadingMetadata {
  title: string;
  summaryVi: string;
  summaryEn: string;
  level: string;
  categoryId: number | null;
  format: string;
  suggestedMinutes: number | null;
  provenance: Provenance;
}
export interface Paragraph {
  id: string;
  text: string;
}
export interface ReadingOption {
  id: string;
  text: string;
}
export interface Slot {
  id: string;
  prompt: string;
  paragraphId: string | null;
  maxWords: number | null;
  skill: string;
}
export interface QuestionGroup {
  id: string;
  type: QuestionType;
  instructionVi: string;
  instructionEn: string;
  prompt: string;
  options: ReadingOption[];
  slots: Slot[];
  allowReuse: boolean;
  wordBank: string[];
}
export interface ReadingContent {
  paragraphs: Paragraph[];
  groups: QuestionGroup[];
}
export interface AnswerKey {
  slotId: string;
  optionId: string | null;
  value: string | null;
  acceptedAnswers: string[];
  explanationVi: string;
  explanationEn: string;
  evidenceParagraphIds: string[];
  noEvidenceReason: string;
}
export interface DraftDocument {
  metadata: ReadingMetadata;
  content: ReadingContent;
  key: AnswerKey[];
}
export interface ReadingAnswer {
  slotId: string;
  type: QuestionType;
  optionId: string | null;
  value: string | null;
  text: string | null;
  reviewFlag: boolean;
}
export interface Lesson {
  id: string;
  lifecycle: string;
  lessonRevision: number;
  versionId: string;
  versionNumber: number;
  draftRevision: number;
  metadata: ReadingMetadata;
  wordCount: number;
  slotCount: number;
  categoryName: string | null;
  categoryNameEn: string | null;
  activeAttemptId: string | null;
  activeVersionId: string | null;
  lastPercentage: number | null;
  lastAttemptId: string | null;
  completedCurrent: boolean;
  newVersion: boolean;
}
export interface Workspace {
  lesson: Lesson;
  document: DraftDocument;
  blocked: boolean;
  hasDraft: boolean;
}
export interface Attempt {
  id: string;
  lessonId: string;
  versionId: string;
  versionNumber: number;
  status: AttemptStatus;
  attemptRevision: number;
  metadata: ReadingMetadata;
  content: ReadingContent;
  answers: ReadingAnswer[];
  activityEligible: boolean;
  newVersion: boolean;
  seenFeedbackBeforeStart: boolean;
  lastOperationId: string | null;
  savedAt: string;
}
export interface SlotResult {
  slotId: string;
  type: QuestionType;
  skill: string;
  submittedAnswer: ReadingAnswer;
  correct: boolean;
  reason: string;
  awardedPoints: number;
  solution: AnswerKey;
}
export interface ReadingAiEvidence {
  paragraphId: string;
  quote: string;
}
export interface ReadingAiExplanation {
  status: 'READY' | 'NEEDS_REVIEW';
  language: 'vi' | 'en';
  why: string;
  reasoning: string;
  tip: string;
  evidence: ReadingAiEvidence[];
  feedback?: 'HELPFUL' | 'UNCLEAR' | null;
}
export interface ReadingResult {
  attempt: Attempt;
  correct: number;
  total: number;
  percentage: number;
  results: SlotResult[];
  nextLesson: Lesson | null;
}
export interface HistoryItem {
  id: string;
  lessonId: string;
  versionId: string;
  versionNumber: number;
  title: string | null;
  level: string;
  status: AttemptStatus;
  correct: number | null;
  total: number | null;
  percentage: number | null;
  updatedAt: string;
  blocked: boolean;
}
export interface ReadingPage<T> {
  items: T[];
  page: number;
  size: number;
  totalElements: number;
  totalPages: number;
  hasNext: boolean;
  hasPrevious: boolean;
}
export interface Category {
  id: number;
  name: string;
  nameEn: string | null;
  active: boolean;
}
export interface FieldError {
  path: string;
  code: string;
}
export interface Validation {
  valid: boolean;
  wordCount: number;
  slotCount: number;
  fieldErrors: FieldError[];
}
export const QUESTION_TYPES: QuestionType[] = [
  'SINGLE_CHOICE',
  'TRUE_FALSE_NOT_GIVEN',
  'GAP_FILL',
  'MATCHING_HEADINGS',
  'SHORT_ANSWER',
];
export const SKILLS = ['MAIN_IDEA', 'DETAIL', 'INFERENCE', 'VOCAB_IN_CONTEXT', 'AUTHOR_PURPOSE'];
export function emptyDocument(): DraftDocument {
  return {
    metadata: {
      title: '',
      summaryVi: '',
      summaryEn: '',
      level: 'A2',
      categoryId: null,
      format: 'ARTICLE',
      suggestedMinutes: 10,
      provenance: {
        sourceName: '',
        author: '',
        sourceUrl: '',
        rightsUrl: '',
        license: '',
        attribution: '',
        rightsConfirmed: false,
        levelBasis: '',
        questionAuthor: 'TNEnglish',
      },
    },
    content: { paragraphs: [{ id: crypto.randomUUID(), text: '' }], groups: [] },
    key: [],
  };
}
export function emptyAnswer(slotId: string, type: QuestionType): ReadingAnswer {
  return { slotId, type, optionId: null, value: null, text: null, reviewFlag: false };
}
export function isAnswered(answer: ReadingAnswer): boolean {
  return !!(answer.optionId || answer.value || answer.text?.trim());
}
