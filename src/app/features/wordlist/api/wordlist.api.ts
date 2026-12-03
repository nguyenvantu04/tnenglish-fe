import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, catchError, map } from 'rxjs';
import { API_CONFIG } from '../../../core/config/api.config';
import { StudyMode } from '../../vocab-next/session/study-configuration';
import {
  ApiEnvelope,
  PageDto,
  SessionAvailabilityDto,
} from '../../vocab-next/api/vocabulary-next.models';
import { toApiError } from '../../vocab-next/api/vocabulary-next.api';
import {
  BatchImportBody,
  BatchImportResponse,
  DictionarySearchDto,
  SaveWordRequest,
  SaveWordResult,
  SavedWordDto,
  UpdateWordRequest,
  WordLookupDto,
  WordAiSuggestionDto,
  WordlistCounts,
  WordlistQuery,
} from './wordlist.models';

export interface WordlistPracticeItem {
  word: SavedWordDto;
  itemMode: StudyMode;
  clozePrompt: string | null;
}

/** HTTP client cho /vocabulary/me/wordlist (vocabulary-service). */
@Injectable({ providedIn: 'root' })
export class WordlistApi {
  private readonly http = inject(HttpClient);
  private readonly root = `${API_CONFIG.baseUrl}/vocabulary/me/wordlist`;

  list(query: WordlistQuery = {}): Observable<PageDto<SavedWordDto>> {
    let params = new HttpParams()
      .set('page', query.page ?? 0)
      .set('size', query.size ?? 20)
      .set('sort', query.sort ?? 'RECENT');
    if (query.keyword?.trim()) params = params.set('keyword', query.keyword.trim());
    if (query.status && query.status !== 'ALL') params = params.set('status', query.status);
    if (query.source && query.source !== 'ALL') params = params.set('source', query.source);
    return this.http
      .get<ApiEnvelope<PageDto<SavedWordDto>>>(this.wordRoot(query.setId), { params })
      .pipe(
        map((body) => body.data),
        catchError(toApiError),
      );
  }

  stats(setId?: number | null): Observable<WordlistCounts> {
    const root = setId ? `${this.setRoot(setId)}/stats` : `${this.root}/stats`;
    return this.http.get<ApiEnvelope<WordlistCounts>>(root).pipe(
      map((body) => body.data),
      catchError(toApiError),
    );
  }

  lookup(word: string): Observable<WordLookupDto> {
    return this.http
      .get<ApiEnvelope<WordLookupDto>>(`${this.root}/lookup`, {
        params: new HttpParams().set('word', word),
      })
      .pipe(
        map((body) => body.data),
        catchError(toApiError),
      );
  }

  searchDictionary(query: string, limit = 12): Observable<DictionarySearchDto> {
    let params = new HttpParams().set('limit', limit);
    if (query.trim()) params = params.set('q', query.trim());
    return this.http
      .get<ApiEnvelope<DictionarySearchDto>>(`${API_CONFIG.baseUrl}/vocabulary/dictionary/search`, {
        params,
      })
      .pipe(
        map((body) => body.data),
        catchError(toApiError),
      );
  }

  explainWord(
    word: string,
    context: string,
    language: 'vi' | 'en',
  ): Observable<WordAiSuggestionDto> {
    const requestId = crypto.randomUUID();
    return this.http
      .post<ApiEnvelope<WordAiSuggestionDto>>(
        `${API_CONFIG.baseUrl}/vocabulary/me/word-lookup-ai`,
        {
          word,
          context,
          language,
        },
        { headers: { 'Idempotency-Key': requestId } },
      )
      .pipe(
        map((body) => body.data),
        catchError(toApiError),
      );
  }

  save(body: SaveWordRequest, setId?: number | null): Observable<SaveWordResult> {
    return this.http.post<ApiEnvelope<SaveWordResult>>(this.wordRoot(setId), body).pipe(
      map((res) => res.data),
      catchError(toApiError),
    );
  }

  update(id: number, body: UpdateWordRequest): Observable<SavedWordDto> {
    return this.http.patch<ApiEnvelope<SavedWordDto>>(`${this.root}/${id}`, body).pipe(
      map((res) => res.data),
      catchError(toApiError),
    );
  }

  remove(id: number): Observable<void> {
    return this.http.delete<ApiEnvelope<null>>(`${this.root}/${id}`).pipe(
      map(() => undefined),
      catchError(toApiError),
    );
  }

  practice(limit = 10, unmasteredOnly = true): Observable<SavedWordDto[]> {
    let params = new HttpParams().set('limit', limit);
    if (!unmasteredOnly) params = params.set('unmasteredOnly', 'false');
    return this.http.get<ApiEnvelope<SavedWordDto[]>>(`${this.root}/practice`, { params }).pipe(
      map((res) => res.data),
      catchError(toApiError),
    );
  }

  practiceAvailability(
    learningOnly: boolean,
    setId?: number | null,
  ): Observable<SessionAvailabilityDto> {
    return this.http
      .get<ApiEnvelope<SessionAvailabilityDto>>(
        `${setId ? this.setRoot(setId) : this.root}/practice/availability`,
        {
          params: new HttpParams().set('unmasteredOnly', learningOnly),
        },
      )
      .pipe(
        map((res) => res.data),
        catchError(toApiError),
      );
  }

  practicePlan(
    mode: StudyMode,
    limit: number,
    learningOnly: boolean,
    setId?: number | null,
  ): Observable<WordlistPracticeItem[]> {
    return this.http
      .get<ApiEnvelope<WordlistPracticeItem[]>>(
        `${setId ? this.setRoot(setId) : this.root}/practice/plan`,
        {
          params: new HttpParams()
            .set('mode', mode)
            .set('limit', limit)
            .set('unmasteredOnly', learningOnly)
            .set('seed', Date.now()),
        },
      )
      .pipe(
        map((res) => res.data),
        catchError(toApiError),
      );
  }

  importBatch(body: BatchImportBody, setId?: number | null): Observable<BatchImportResponse> {
    return this.http
      .post<
        ApiEnvelope<BatchImportResponse>
      >(`${setId ? this.setRoot(setId) : this.root}/import`, body)
      .pipe(
        map((res) => res.data),
        catchError(toApiError),
      );
  }

  private setRoot(id?: number | null): string {
    return `${API_CONFIG.baseUrl}/vocabulary/me/word-sets${id ? `/${id}` : ''}`;
  }

  private wordRoot(id?: number | null): string {
    return id ? `${this.setRoot(id)}/words` : this.root;
  }

  uploadImage(file: File): Observable<string> {
    const body = new FormData();
    body.append('file', file);
    return this.http.post<ApiEnvelope<{ imageUrl: string }>>(`${this.root}/images`, body).pipe(
      map((res) => res.data.imageUrl),
      catchError(toApiError),
    );
  }

  removeUnusedImage(url: string): Observable<void> {
    return this.http
      .delete(`${this.root}/images/${encodeURIComponent(url.split('/').pop() ?? '')}`)
      .pipe(
        map(() => undefined),
        catchError(toApiError),
      );
  }

  review(id: number, correct: boolean): Observable<SavedWordDto> {
    return this.http.post<ApiEnvelope<SavedWordDto>>(`${this.root}/${id}/review`, { correct }).pipe(
      map((res) => res.data),
      catchError(toApiError),
    );
  }
}
