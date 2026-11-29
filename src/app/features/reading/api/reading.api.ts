import { HttpClient, HttpErrorResponse, HttpHeaders, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { map } from 'rxjs';
import { API_CONFIG } from '../../../core/config/api.config';
import { ApiResponse } from '../../../core/dto/api-response.dto';
import {
  Attempt,
  Category,
  DraftDocument,
  HistoryItem,
  Lesson,
  ReadingAnswer,
  ReadingPage,
  ReadingResult,
  ReadingAiExplanation,
  Validation,
  Workspace,
  SlotResult,
} from './reading.models';

@Injectable({ providedIn: 'root' })
export class ReadingApi {
  private readonly http = inject(HttpClient);
  private readonly root = `${API_CONFIG.baseUrl}/reading`;
  private get<T>(
    path: string,
    filters: Record<string, string | number | boolean | null | undefined> = {},
  ) {
    let params = new HttpParams();
    for (const [key, value] of Object.entries(filters))
      if (value !== null && value !== undefined && value !== '')
        params = params.set(key, String(value));
    return this.http.get<ApiResponse<T>>(`${this.root}${path}`, { params }).pipe(map(data));
  }
  private post<T>(path: string, body: unknown, key: string = crypto.randomUUID()) {
    return this.http
      .post<
        ApiResponse<T>
      >(`${this.root}${path}`, body, { headers: new HttpHeaders({ 'Idempotency-Key': key }) })
      .pipe(map(data));
  }
  categories() {
    return this.get<Category[]>('/categories');
  }
  lessons(filters: Record<string, string | number | boolean | null | undefined>, admin = false) {
    return this.get<ReadingPage<Lesson>>(admin ? '/admin/lessons' : '/lessons', filters);
  }
  lesson(id: string) {
    return this.get<Lesson>(`/lessons/${id}`);
  }
  start(lesson: Lesson, key: string = crypto.randomUUID()) {
    return this.post<Attempt>(
      `/lessons/${lesson.id}/attempts`,
      { expectedPublishedVersionId: lesson.versionId },
      key,
    );
  }
  restart(lesson: Lesson, attempt: Attempt, key: string = crypto.randomUUID()) {
    return this.post<Attempt>(
      `/lessons/${lesson.id}/restart`,
      {
        expectedActiveId: attempt.id,
        expectedRevision: attempt.attemptRevision,
        expectedPublishedVersionId: lesson.versionId,
      },
      key,
    );
  }
  attempt(id: string) {
    return this.get<Attempt>(`/me/attempts/${id}`);
  }
  save(id: string, expectedRevision: number, answers: ReadingAnswer[], key: string) {
    return this.http
      .put<
        ApiResponse<Attempt>
      >(`${this.root}/me/attempts/${id}/answers`, { expectedRevision, answers }, { headers: new HttpHeaders({ 'Idempotency-Key': key }) })
      .pipe(map(data));
  }
  submit(id: string, expectedRevision: number, answers: ReadingAnswer[], key: string) {
    return this.post<Attempt>(`/me/attempts/${id}/submit`, { expectedRevision, answers }, key);
  }
  result(id: string) {
    return this.get<ReadingResult>(`/me/attempts/${id}/result`);
  }
  explain(id: string, slotId: string, language: string) {
    return this.post<ReadingAiExplanation>(
      `/me/attempts/${encodeURIComponent(id)}/questions/${encodeURIComponent(slotId)}/explanation`,
      { language },
    );
  }
  explanationFeedback(id: string, slotId: string, language: string, value: 'HELPFUL' | 'UNCLEAR') {
    return this.http.put<ApiResponse<{ saved: boolean }>>(
      `${this.root}/me/attempts/${encodeURIComponent(id)}/questions/${encodeURIComponent(slotId)}/explanation/feedback`,
      { language, value },
    ).pipe(map(data));
  }
  history(filters: Record<string, string | number | null | undefined>) {
    return this.get<ReadingPage<HistoryItem>>('/me/attempts', filters);
  }
  progress() {
    return this.get<{ completedCurrent: number; active: number }>('/me/progress');
  }
  workspace(id: string) {
    return this.get<Workspace>(`/admin/lessons/${id}`);
  }
  create(document: DraftDocument, key: string) {
    return this.post<Workspace>('/admin/lessons', { expectedRevision: 0, document }, key);
  }
  draft(id: string, expectedRevision: number, key: string = crypto.randomUUID()) {
    return this.post<Workspace>(`/admin/lessons/${id}/draft`, { expectedRevision }, key);
  }
  saveDraft(id: string, expectedRevision: number, document: DraftDocument, key: string) {
    return this.http
      .put<
        ApiResponse<Workspace>
      >(`${this.root}/admin/lessons/${id}/draft`, { expectedRevision, document }, { headers: new HttpHeaders({ 'Idempotency-Key': key }) })
      .pipe(map(data));
  }
  validate(id: string) {
    return this.post<Validation>(`/admin/lessons/${id}/draft/validate`, {});
  }
  mutate(
    id: string,
    action: string,
    expectedRevision: number,
    reason: string | null = null,
    key: string = crypto.randomUUID(),
  ) {
    return this.post<Workspace>(
      `/admin/lessons/${id}/${action}`,
      { expectedRevision, reason },
      key,
    );
  }
  preview(document: DraftDocument, answers: ReadingAnswer[]) {
    return this.post<SlotResult[]>('/admin/preview-grade', { document, answers });
  }
  versions(id: string) {
    return this.get<
      {
        id: string;
        versionNumber: number;
        state: string;
        title: string;
        revision: number;
        publishedAt: string | null;
      }[]
    >(`/admin/lessons/${id}/versions`);
  }
}
function data<T>(response: ApiResponse<T>): T {
  if (response.data === undefined || response.data === null)
    throw new Error('Missing Reading data');
  return response.data;
}
export function readingError(error: unknown): string {
  const e = error as HttpErrorResponse | null | undefined;
  return (
    e?.headers?.get('X-Domain-Code') ||
    e?.error?.data?.errorCode ||
    (e?.status === 0 ? 'READING_NETWORK_ERROR' : 'READING_REQUEST_FAILED')
  );
}

/** Keep the original key, revision and body whenever a write may have committed. */
export function readingWriteNeedsReplay(error: unknown): boolean {
  const status = (error as HttpErrorResponse | null | undefined)?.status;
  return (
    readingError(error) === 'READING_BUSY' ||
    status == null ||
    status === 0 ||
    status >= 500 ||
    [408, 425, 429].includes(status)
  );
}
