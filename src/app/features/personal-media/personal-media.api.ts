import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpErrorResponse, HttpEvent } from '@angular/common/http';
import { Observable, map } from 'rxjs';
import { API_CONFIG } from '../../core/config/api.config';
import { ApiResponse } from '../../core/dto/api-response.dto';
import { ShadowingAttempt } from '../shadowing/dto/shadowing.dto';
export interface PersonalSentence {
  orderIndex: number;
  startTime: number;
  endTime: number;
  transcript: string;
  wordTimings: unknown[];
}
export interface PersonalItem {
  id: string;
  title: string;
  sourceKind: 'AUDIO' | 'VIDEO' | 'YOUTUBE';
  youtubeId: string | null;
  coverUrl?: string | null;
  state: string;
  sourceType: string | null;
  duration: number;
  version: number;
  revision: number;
  errorCode: string | null;
  createdAt: string;
  updatedAt: string;
}
export interface PersonalHistory {
  id: string;
  version: number;
  sentenceIndex: number;
  mode: string;
  state: string;
  result: PersonalResult | null;
  createdAt: string;
}
export interface PersonalResult extends Partial<ShadowingAttempt> {
  score?: number;
  answer?: string;
  reference?: string;
  words?: { word: string; status: string }[];
}
export interface PersonalDetail extends PersonalItem {
  sentences: PersonalSentence[];
  progress: { mode: string; sentenceIndex: number; completed: number[] }[];
  history: PersonalHistory[];
}
export interface PersonalOverview {
  premium: boolean;
  maxFileBytes: number;
  maxDurationSeconds: number;
  storageLimit: number;
  storageUsed: number;
  monthlyAiSeconds: number;
  usedAiSeconds: number;
  monthUtc: string;
  items: PersonalItem[];
}
export interface PersonalAlignmentPreview {
  revision: number;
  version: number;
  sentences: PersonalSentence[];
  quality: { status: string; issues: { sentence: number; code: string; detail: string }[] };
}
export interface PersonalSentenceProposal {
  sentence: number;
  original: PersonalSentence;
  proposed: PersonalSentence;
  applicable: boolean;
  issues: { sentence: number; code: string; detail: string }[];
}
export interface PersonalPlayback {
  audioUrl: string | null;
  videoUrl: string | null;
  expiresAt: string;
}
export interface PersonalAttempt {
  id: string;
  state: string;
  result: PersonalResult | null;
  version: number;
  sentenceIndex: number;
}
@Injectable({ providedIn: 'root' })
export class PersonalMediaApi {
  private readonly http = inject(HttpClient);
  readonly base = `${API_CONFIG.baseUrl}/shadowing/personal`;
  overview() {
    return this.http.get<ApiResponse<PersonalOverview>>(this.base).pipe(map((r) => r.data!));
  }
  get(id: string) {
    return this.http
      .get<ApiResponse<PersonalDetail>>(`${this.base}/${id}`)
      .pipe(map((r) => r.data!));
  }
  create(
    form: FormData,
    key: string,
  ): Observable<HttpEvent<ApiResponse<{ id: string; state: string }>>> {
    return this.http.post<ApiResponse<{ id: string; state: string }>>(this.base, form, {
      headers: { 'Idempotency-Key': key },
      observe: 'events',
      reportProgress: true,
    });
  }
  edit(
    id: string,
    body: { revision: number; title: string; sentences: PersonalSentence[]; coverBase64?: string },
    key: string,
  ) {
    return this.http.put(`${this.base}/${id}/transcript`, body, {
      headers: { 'Idempotency-Key': key },
    });
  }
  cover(id: string) {
    return this.http.get(`${this.base}/${id}/cover`, { responseType: 'blob' });
  }
  alignment(item: PersonalItem) {
    return this.http.post<ApiResponse<PersonalAlignmentPreview>>(`${this.base}/${item.id}/alignment/preview`, { revision: item.revision, version: item.version }).pipe(map((r) => r.data!));
  }
  alignmentSentence(item: PersonalItem, sentence: number) {
    return this.http.post<ApiResponse<PersonalSentenceProposal>>(`${this.base}/${item.id}/alignment/sentences/${sentence}/preview`, { revision: item.revision, version: item.version }).pipe(map((r) => r.data!));
  }
  retry(item: PersonalItem, key: string) {
    return this.http.post(
      `${this.base}/${item.id}/retry`,
      { revision: item.revision },
      { headers: { 'Idempotency-Key': key } },
    );
  }
  delete(id: string, key: string) {
    return this.http.delete(`${this.base}/${id}`, { headers: { 'Idempotency-Key': key } });
  }
  playback(id: string) {
    return this.http
      .post<ApiResponse<PersonalPlayback>>(`${this.base}/${id}/playback`, {})
      .pipe(map((r) => r.data!));
  }
  progress(id: string, version: number, mode: string, sentenceIndex: number, completed: number[]) {
    return this.http.put(`${this.base}/${id}/progress`, {
      version,
      mode,
      sentenceIndex,
      completed,
    });
  }
  answer(id: string, version: number, sentenceIndex: number, answer: string, key: string) {
    return this.http
      .post<
        ApiResponse<{ id: string; result: PersonalResult }>
      >(`${this.base}/${id}/dictation`, { version, sentenceIndex, answer }, { headers: { 'Idempotency-Key': key } })
      .pipe(map((r) => r.data!));
  }
  score(id: string, form: FormData, key: string) {
    return this.http
      .post<
        ApiResponse<{ id: string; state: string }>
      >(`${this.base}/${id}/shadowing`, form, { headers: { 'Idempotency-Key': key } })
      .pipe(map((r) => r.data!));
  }
  attempt(id: string, attempt: string) {
    return this.http
      .get<ApiResponse<PersonalAttempt>>(`${this.base}/${id}/attempts/${attempt}`)
      .pipe(map((r) => r.data!));
  }
  resetDictation(id: string, version: number) {
    return this.http.post(`${this.base}/${id}/dictation/reset`, { version });
  }
  deleteAttempt(id: string, attempt: string) {
    return this.http.delete(`${this.base}/${id}/attempts/${attempt}`);
  }
  export(id: string) {
    return this.http.get(`${this.base}/${id}/export`, { responseType: 'blob' });
  }
  source(id: string) {
    return this.http
      .post<ApiResponse<{ url: string }>>(`${this.base}/${id}/source-ticket`, {})
      .pipe(map((r) => this.media(r.data!.url)!));
  }
  media(url: string | null) {
    return url ? `${API_CONFIG.baseUrl}${url}` : null;
  }
}
export function personalError(error: unknown): string {
  if (error instanceof HttpErrorResponse) {
    if (error.status === 0) return 'offline';
    const message = error.error?.message;
    if (typeof message === 'string' && message.startsWith('PERSONAL_')) return message;
    return error.status === 413
      ? 'PERSONAL_FILE_TOO_LARGE'
      : error.status === 401
        ? 'auth'
        : error.status === 403
          ? 'PERSONAL_PREMIUM_REQUIRED'
          : 'generic';
  }
  return 'generic';
}
