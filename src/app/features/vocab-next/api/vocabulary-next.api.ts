import { HttpClient, HttpErrorResponse, HttpHeaders, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, catchError, map, throwError } from 'rxjs';
import { API_CONFIG } from '../../../core/config/api.config';
import {
  ApiEnvelope,
  CollectionCardDto,
  CreateSessionBody,
  SessionAvailabilityDto,
  PageDto,
  SessionActionBody,
  SessionViewDto,
  TerminalBody,
  VocabularyApiError,
  WordDto,
  WordSetDto,
  CategoryDto,
  ReadingExerciseDto,
  GradeReadingResponseDto,
  ProgressStatsDto,
  LearnedWordDto,
} from './vocabulary-next.models';

@Injectable({ providedIn: 'root' })
export class VocabularyNextApi {
  private readonly http = inject(HttpClient);
  private readonly root = `${API_CONFIG.baseUrl}/vocabulary`;

  collections(
    keyword: string,
    categorySlug: string | null,
    page = 0,
    size = 12,
    topicId: number | null = null,
    level: string | null = null,
    goal: string | null = null,
  ): Observable<PageDto<CollectionCardDto>> {
    let params = new HttpParams().set('page', page).set('size', size);
    if (keyword.trim()) {
      params = params.set('keyword', keyword.trim());
    }
    if (categorySlug) {
      params = params.set('categorySlug', categorySlug);
    }
    if (topicId != null) params = params.set('topicId', topicId);
    if (level?.trim()) params = params.set('level', level.trim());
    if (goal) params = params.set('goal', goal);
    return this.http
      .get<ApiEnvelope<PageDto<CollectionCardDto>>>(`${this.root}/collections`, { params })
      .pipe(
        map((body) => body.data),
        catchError(toApiError),
      );
  }

  categories(page = 0, size = 24): Observable<PageDto<CategoryDto>> {
    return this.http
      .get<ApiEnvelope<PageDto<CategoryDto>>>(`${this.root}/categories`, {
        params: new HttpParams().set('page', page).set('size', size),
      })
      .pipe(
        map((body) => body.data),
        catchError(toApiError),
      );
  }

  collectionBySlug(slug: string): Observable<CollectionCardDto> {
    return this.http
      .get<
        ApiEnvelope<CollectionCardDto>
      >(`${this.root}/collections/slug/${encodeURIComponent(slug)}`)
      .pipe(
        map((body) => body.data),
        catchError(toApiError),
      );
  }

  wordSet(id: number): Observable<WordSetDto> {
    return this.http.get<ApiEnvelope<WordSetDto>>(`${this.root}/word-sets/${id}`).pipe(
      map((body) => body.data),
      catchError(toApiError),
    );
  }

  wordSets(
    vocabularySetId: number,
    page = 0,
    size = 12,
    level: string | null = null,
  ): Observable<PageDto<WordSetDto>> {
    return this.http
      .get<ApiEnvelope<PageDto<WordSetDto>>>(`${this.root}/word-sets`, {
        params: new HttpParams()
          .set('vocabularySetId', vocabularySetId)
          .set('level', level ?? '')
          .set('page', page)
          .set('size', size),
      })
      .pipe(
        map((body) => body.data),
        catchError(toApiError),
      );
  }

  words(wordSetId: number, page = 0, size = 20): Observable<PageDto<WordDto>> {
    return this.http
      .get<ApiEnvelope<PageDto<WordDto>>>(`${this.root}/words`, {
        params: new HttpParams().set('wordSetId', wordSetId).set('page', page).set('size', size),
      })
      .pipe(
        map((body) => body.data),
        catchError(toApiError),
      );
  }

  wordSetGamePool(wordSetId: number, limit = 50): Observable<PageDto<WordDto>> {
    return this.http
      .get<ApiEnvelope<PageDto<WordDto>>>(`${this.root}/word-sets/${wordSetId}/game-pool`, {
        params: new HttpParams().set('limit', limit),
      })
      .pipe(
        map((body) => body.data),
        catchError(toApiError),
      );
  }

  collectionGamePool(collectionId: number, limit = 50): Observable<PageDto<WordDto>> {
    return this.http
      .get<ApiEnvelope<PageDto<WordDto>>>(`${this.root}/collections/${collectionId}/game-pool`, {
        params: new HttpParams().set('limit', limit),
      })
      .pipe(
        map((body) => body.data),
        catchError(toApiError),
      );
  }

  createSession(body: CreateSessionBody, idempotencyKey: string): Observable<SessionViewDto> {
    return this.http
      .post<ApiEnvelope<SessionViewDto>>(`${this.root}/me/sessions`, body, {
        headers: new HttpHeaders({ 'Idempotency-Key': idempotencyKey }),
      })
      .pipe(
        map((envelope) => envelope.data),
        catchError(toApiError),
      );
  }

  getSession(sessionId: string): Observable<SessionViewDto> {
    return this.http.get<ApiEnvelope<SessionViewDto>>(`${this.root}/me/sessions/${sessionId}`).pipe(
      map((envelope) => envelope.data),
      catchError(toApiError),
    );
  }

  sessionAvailability(
    source: CreateSessionBody['source'],
    sourceId: number | null,
    intent: CreateSessionBody['intent'],
  ): Observable<SessionAvailabilityDto> {
    let params = new HttpParams().set('source', source).set('intent', intent);
    if (sourceId != null) params = params.set('sourceId', sourceId);
    return this.http
      .get<ApiEnvelope<SessionAvailabilityDto>>(`${this.root}/me/sessions/availability`, { params })
      .pipe(
        map((body) => body.data),
        catchError(toApiError),
      );
  }

  action(sessionId: string, body: SessionActionBody): Observable<SessionViewDto> {
    return this.http
      .post<ApiEnvelope<SessionViewDto>>(`${this.root}/me/sessions/${sessionId}/actions`, body)
      .pipe(
        map((envelope) => envelope.data),
        catchError(toApiError),
      );
  }

  complete(sessionId: string, body: TerminalBody): Observable<SessionViewDto> {
    return this.http
      .post<ApiEnvelope<SessionViewDto>>(`${this.root}/me/sessions/${sessionId}/complete`, body)
      .pipe(
        map((envelope) => envelope.data),
        catchError(toApiError),
      );
  }

  abandon(sessionId: string, body: TerminalBody): Observable<SessionViewDto> {
    return this.http
      .post<ApiEnvelope<SessionViewDto>>(`${this.root}/me/sessions/${sessionId}/abandon`, body)
      .pipe(
        map((envelope) => envelope.data),
        catchError(toApiError),
      );
  }

  createReadingJob(
    wordSetId: number,
    targetCount = 8,
    cefrLevel = 'B1',
  ): Observable<ReadingExerciseDto> {
    return this.http
      .post<ApiEnvelope<ReadingExerciseDto>>(`${this.root}/me/reading-jobs`, {
        wordSetId,
        targetCount,
        cefrLevel,
      })
      .pipe(
        map((body) => body.data),
        catchError(toApiError),
      );
  }

  getReadingExercise(id: string): Observable<ReadingExerciseDto> {
    return this.http
      .get<ApiEnvelope<ReadingExerciseDto>>(`${this.root}/me/reading-exercises/${id}`)
      .pipe(
        map((body) => body.data),
        catchError(toApiError),
      );
  }

  gradeReadingExercise(
    id: string,
    answers: Record<string, string>,
    revealedBlankIds: string[],
  ): Observable<GradeReadingResponseDto> {
    return this.http
      .post<
        ApiEnvelope<GradeReadingResponseDto>
      >(`${this.root}/me/reading-exercises/${id}/grade`, { answers, revealedBlankIds })
      .pipe(
        map((body) => body.data),
        catchError(toApiError),
      );
  }

  progressStats(): Observable<ProgressStatsDto> {
    return this.http.get<ApiEnvelope<ProgressStatsDto>>(`${this.root}/me/progress/stats`).pipe(
      map((body) => body.data),
      catchError(toApiError),
    );
  }

  learnedWords(
    status?: string,
    sort = 'RECENT',
    page = 0,
    size = 20,
  ): Observable<PageDto<LearnedWordDto>> {
    let params = new HttpParams().set('page', page).set('size', size).set('sort', sort);
    if (status && status !== 'ALL') {
      params = params.set('status', status);
    }
    return this.http
      .get<ApiEnvelope<PageDto<LearnedWordDto>>>(`${this.root}/me/progress/learned`, { params })
      .pipe(
        map((body) => body.data),
        catchError(toApiError),
      );
  }
}

export function toApiError(error: unknown): Observable<never> {
  const http = error as HttpErrorResponse;
  const header = http?.headers?.get?.('X-Domain-Code');
  const mapped: VocabularyApiError = {
    status: http?.status ?? 0,
    domainCode: header || domainFromStatus(http?.status ?? 0),
    message: typeof http?.error?.message === 'string' ? http.error.message : '',
  };
  return throwError(() => mapped);
}

function domainFromStatus(status: number): string {
  if (status === 401) return 'AUTH_REQUIRED';
  if (status === 403) return 'PREMIUM_REQUIRED';
  if (status === 404) return 'RESOURCE_NOT_FOUND';
  if (status === 409) return 'REVISION_CONFLICT';
  if (status === 410) return 'SESSION_EXPIRED';
  if (status === 422) return 'REQUEST_INVALID';
  if (status === 429) return 'RATE_LIMITED';
  if (status === 503) return 'DEPENDENCY_UNAVAILABLE';
  return 'DEPENDENCY_UNAVAILABLE';
}
