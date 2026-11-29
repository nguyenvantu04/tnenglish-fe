export interface Copy {
  vi: string;
  en: string;
}
export interface WritingTaskType {
  id: string;
  code: string;
  name: Copy;
  description: Copy;
  sortOrder: number;
  active: boolean;
  revision: number;
}
export interface SaveWritingTaskType {
  code: string;
  name: Copy;
  description: Copy;
  sortOrder: number;
  active: boolean;
  expectedRevision: number;
}
export interface ContentPoint {
  id: string;
  text: string;
}
export interface WritingDocument {
  title: string;
  level: string;
  type: string;
  categoryId: number | null;
  summary: Copy;
  prompt: string;
  recipient: string;
  purpose: string;
  points: ContentPoint[];
  min: number;
  max: number;
  minutes: number;
  checklist: Copy[];
  rights: string;
  editorialNotes: string | null;
  rubricVersion: string;
}
export interface WritingTask {
  id: string;
  versionId: string;
  versionNumber: number;
  lifecycle: string;
  blocked: boolean;
  document: WritingDocument;
  activeWorkId: string | null;
  revision: number;
}
export interface AdminWritingTask {
  id: string;
  lifecycle: string;
  blocked: boolean;
  revision: number;
  versionId: string;
  draftRevision: number;
  hasDraft: boolean;
  document: WritingDocument;
}
export interface WritingPage<T> {
  items: T[];
  page: number;
  size: number;
  totalElements: number;
  totalPages: number;
}
export interface Suggestion {
  category: string;
  kind: 'ERROR' | 'IMPROVEMENT';
  segmentId: string;
  quote: string;
  replacement: string;
  explanation: Copy;
  start: number;
  end: number;
}
export interface WritingReport {
  outcome: 'SCORED' | 'NOT_ASSESSABLE';
  reason?: string;
  summary: Copy;
  criteria: { code: string; score: number; feedback: Copy }[];
  contentCoverage: { contentPointId: string; status: string }[];
  strengths: Copy[];
  priorities: Copy[];
  suggestions: Suggestion[];
  partial?: boolean;
}
export interface Evaluation {
  id: string;
  sequence: number;
  state: 'QUEUED' | 'RUNNING' | 'SUCCEEDED' | 'NOT_ASSESSABLE' | 'FAILED';
  errorCode: string | null;
  usageState: string;
  report: WritingReport | null;
  score: number | null;
}
export interface Submission {
  id: string;
  sequence: number;
  text: string;
  wordCount: number;
  at: string;
  evaluation: Evaluation | null;
}
export interface WritingWork {
  id: string;
  lessonId: string;
  versionId: string;
  versionNumber: number;
  lifecycle: 'OPEN' | 'CLOSED' | 'CANCELLED';
  mode: 'EDITING' | 'REVIEW';
  activeEditRef: string | null;
  revision: number;
  draft: string;
  updatedAt: string;
  blocked: boolean;
  newVersion: boolean;
  document: WritingDocument | null;
  submissions: Submission[];
}
export interface WritingHistory {
  id: string;
  lessonId: string;
  title: string | null;
  level: string;
  type: string;
  mode: string;
  lifecycle: string;
  updatedAt: string;
  submissionCount: number;
  state: string | null;
  score: number | null;
  blocked: boolean;
}
export interface WritingOptions {
  gradingAvailable: boolean;
  writesAvailable: boolean;
  dailyLimit: number;
  remaining: number;
  maxWords: number;
  maxChars: number;
  minWords: number;
  minChars: number;
  policyVersion: string;
}
export interface DraftBody {
  expectedRevision: number;
  text: string;
  policyVersion: string | null;
}
export interface RestartBody {
  expectedWorkId: string;
  expectedRevision: number;
  expectedPublishedVersionId: string;
}
export interface WritingMutation {
  expectedRevision: number;
  reason?: string | null;
  sourceSubmissionId?: string | null;
  expectedEvaluationId?: string | null;
}
export const countWritingWords = (text: string) =>
  text.match(
    /https?:\/\/[^\s]+|[\p{L}\p{N}._%+-]+@[\p{L}\p{N}.-]+\.[\p{L}]{2,}|[\p{L}\p{N}]+(?:['’\-][\p{L}\p{N}]+)*/gu,
  )?.length ?? 0;
