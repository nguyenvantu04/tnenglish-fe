import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable, tap } from 'rxjs';
import { ApiResponse } from '../../../core/dto/api-response.dto';
import { PageResponse } from '../../../core/dto/page-response.dto';
import { API_CONFIG } from '../../../core/config/api.config';
import { HomeOverviewCacheService } from '../../home/services/home-overview-cache.service';
import { VocabProgressStatsResponse, WordSetProgressStatsResponse } from '../dto/vocab-progress-stats.dto';
import { DueWordResponse, ReviewRequest, UserVocabularyProgressResponse } from '../dto/vocab-progress.dto';

@Injectable({ providedIn: 'root' })
export class VocabProgressService {
  private readonly http = inject(HttpClient);
  private readonly overviewCache = inject(HomeOverviewCacheService);
  private readonly base = `${API_CONFIG.baseUrl}/me/vocabulary-progress`;

  getStats(): Observable<ApiResponse<VocabProgressStatsResponse>> {
    return this.http.get<ApiResponse<VocabProgressStatsResponse>>(`${this.base}/stats`, {
      withCredentials: API_CONFIG.withCredentials,
    });
  }

  getDueWords(params: { page?: number; size?: number } = {}): Observable<ApiResponse<PageResponse<DueWordResponse>>> {
    let httpParams = new HttpParams();
    if (params.page != null) httpParams = httpParams.set('page', params.page);
    if (params.size != null) httpParams = httpParams.set('size', params.size);
    return this.http.get<ApiResponse<PageResponse<DueWordResponse>>>(`${this.base}/due`, {
      params: httpParams,
      withCredentials: API_CONFIG.withCredentials,
    });
  }

  submitReview(vocabularyId: number, payload: ReviewRequest): Observable<ApiResponse<UserVocabularyProgressResponse>> {
    return this.http.post<ApiResponse<UserVocabularyProgressResponse>>(`${this.base}/${vocabularyId}/review`, payload, {
      withCredentials: API_CONFIG.withCredentials,
    }).pipe(
      tap(() => this.overviewCache.invalidate()),
    );
  }

  getStatsByWordSet(wordSetId: number): Observable<ApiResponse<WordSetProgressStatsResponse>> {
    return this.http.get<ApiResponse<WordSetProgressStatsResponse>>(`${this.base}/stats/word-set/${wordSetId}`, {
      withCredentials: API_CONFIG.withCredentials,
    });
  }

  getDueWordsByWordSet(wordSetId: number, params: { page?: number; size?: number } = {}): Observable<ApiResponse<PageResponse<DueWordResponse>>> {
    let httpParams = new HttpParams();
    if (params.page != null) httpParams = httpParams.set('page', params.page);
    if (params.size != null) httpParams = httpParams.set('size', params.size);
    return this.http.get<ApiResponse<PageResponse<DueWordResponse>>>(`${this.base}/due/word-set/${wordSetId}`, {
      params: httpParams,
      withCredentials: API_CONFIG.withCredentials,
    });
  }

  getProgressByWordSet(wordSetId: number): Observable<ApiResponse<UserVocabularyProgressResponse[]>> {
    return this.http.get<ApiResponse<UserVocabularyProgressResponse[]>>(`${this.base}/word-set/${wordSetId}`, {
      withCredentials: API_CONFIG.withCredentials,
    });
  }
}
