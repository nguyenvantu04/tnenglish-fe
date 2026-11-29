import { HttpClient, HttpHeaders, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, catchError, map } from 'rxjs';
import { API_CONFIG } from '../../../core/config/api.config';
import { ApiEnvelope } from './vocabulary-next.models';
import { toApiError } from './vocabulary-next.api';

export interface ContextReadingJob {
  id: string;
  status: 'QUEUED' | 'RUNNING' | 'READY' | 'FAILED' | 'CANCELLED';
  failureCode: string | null;
}
export interface ContextGap { id: string; index: number; hint: string | null }
export interface ContextResult {
  gapId: string;
  userAnswer: string;
  status: 'correct' | 'incorrect' | 'unanswered';
}
export interface ContextExplanation {
  gapId: string;
  word: string;
  meaning: string;
  explanationVi: string;
  explanationEn: string;
}
/** No expectedWord/key before an explicit, server-recorded reveal. */
export interface ContextReadingExercise {
  id: string;
  wordSetId: number;
  title: string;
  level: 'A2' | 'B1';
  passage: string;
  wordCount: number;
  gaps: ContextGap[];
  revision: number;
  answers: Record<string, string>;
  wordBank: string[];
  assisted: boolean;
  firstScore: number | null;
  firstAssisted: boolean | null;
  latestScore: number | null;
  results: ContextResult[];
  revealed: boolean;
  completePassage: string | null;
  explanations: ContextExplanation[];
  expiresAt: string;
}
export interface ContextAction {
  revision: number;
  requestId: string;
  answers: Record<string, string>;
  assistance?: 'BANK' | 'HINTS';
}
export type ContextOperation = 'draft' | 'assistance' | 'check' | 'reveal';

@Injectable({ providedIn: 'root' })
export class ContextReadingApi {
  private readonly http = inject(HttpClient);
  private readonly root = `${API_CONFIG.baseUrl}/vocabulary/me/context-reading`;

  latest(wordSetId: number): Observable<ContextReadingJob | null> {
    return this.http.get<ApiEnvelope<ContextReadingJob | null>>(`${this.root}/latest`, {
      params: new HttpParams().set('wordSetId', wordSetId),
    }).pipe(map((body) => body.data), catchError(toApiError));
  }
  create(wordSetId: number, targetCount: number, level: string, key: string): Observable<ContextReadingJob> {
    return this.http.post<ApiEnvelope<ContextReadingJob>>(`${this.root}/jobs`, { wordSetId, targetCount, level }, {
      headers: new HttpHeaders({ 'Idempotency-Key': key }),
    }).pipe(map((body) => body.data), catchError(toApiError));
  }
  job(id: string): Observable<ContextReadingJob> {
    return this.http.get<ApiEnvelope<ContextReadingJob>>(`${this.root}/jobs/${encodeURIComponent(id)}`)
      .pipe(map((body) => body.data), catchError(toApiError));
  }
  cancel(id: string): Observable<ContextReadingJob> {
    return this.http.post<ApiEnvelope<ContextReadingJob>>(`${this.root}/jobs/${encodeURIComponent(id)}/cancel`, {})
      .pipe(map((body) => body.data), catchError(toApiError));
  }
  exercise(id: string): Observable<ContextReadingExercise> {
    return this.http.get<ApiEnvelope<ContextReadingExercise>>(`${this.root}/exercises/${encodeURIComponent(id)}`)
      .pipe(map((body) => body.data), catchError(toApiError));
  }
  action(id: string, operation: ContextOperation, body: ContextAction): Observable<ContextReadingExercise> {
    return this.http.post<ApiEnvelope<ContextReadingExercise>>(`${this.root}/exercises/${encodeURIComponent(id)}/${operation}`, body)
      .pipe(map((envelope) => envelope.data), catchError(toApiError));
  }
}
