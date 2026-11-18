import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, catchError, map } from 'rxjs';
import { API_CONFIG } from '../../../core/config/api.config';
import { ApiEnvelope, PageDto } from '../../vocab-next/api/vocabulary-next.models';
import { toApiError } from '../../vocab-next/api/vocabulary-next.api';
import {
  SaveWordRequest,
  SaveWordResult,
  SavedWordDto,
  UpdateWordRequest,
  WordLookupDto,
  WordlistCounts,
  WordlistQuery,
} from './wordlist.models';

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
      .get<ApiEnvelope<PageDto<SavedWordDto>>>(this.root, { params })
      .pipe(map((body) => body.data), catchError(toApiError));
  }

  stats(): Observable<WordlistCounts> {
    return this.http
      .get<ApiEnvelope<WordlistCounts>>(`${this.root}/stats`)
      .pipe(map((body) => body.data), catchError(toApiError));
  }

  lookup(word: string): Observable<WordLookupDto> {
    return this.http
      .get<ApiEnvelope<WordLookupDto>>(`${this.root}/lookup`, {
        params: new HttpParams().set('word', word),
      })
      .pipe(map((body) => body.data), catchError(toApiError));
  }

  save(body: SaveWordRequest): Observable<SaveWordResult> {
    return this.http
      .post<ApiEnvelope<SaveWordResult>>(this.root, body)
      .pipe(map((res) => res.data), catchError(toApiError));
  }

  update(id: number, body: UpdateWordRequest): Observable<SavedWordDto> {
    return this.http
      .patch<ApiEnvelope<SavedWordDto>>(`${this.root}/${id}`, body)
      .pipe(map((res) => res.data), catchError(toApiError));
  }

  remove(id: number): Observable<void> {
    return this.http
      .delete<ApiEnvelope<null>>(`${this.root}/${id}`)
      .pipe(map(() => undefined), catchError(toApiError));
  }

  practice(limit = 10): Observable<SavedWordDto[]> {
    return this.http
      .get<ApiEnvelope<SavedWordDto[]>>(`${this.root}/practice`, {
        params: new HttpParams().set('limit', limit),
      })
      .pipe(map((res) => res.data), catchError(toApiError));
  }

  review(id: number, correct: boolean): Observable<SavedWordDto> {
    return this.http
      .post<ApiEnvelope<SavedWordDto>>(`${this.root}/${id}/review`, { correct })
      .pipe(map((res) => res.data), catchError(toApiError));
  }
}
