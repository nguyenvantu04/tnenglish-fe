import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiResponse } from '../../../core/dto/api-response.dto';
import { PageResponse } from '../../../core/dto/page-response.dto';
import { API_CONFIG } from '../../../core/config/api.config';
import { VocabularyResponse } from '../dto/vocabulary.dto';

@Injectable({ providedIn: 'root' })
export class VocabularyService {
  private readonly http = inject(HttpClient);
  private readonly base = `${API_CONFIG.baseUrl}/vocabularies`;

  getAll(params: { keyword?: string; wordSetId?: number; vocabularySetId?: number; page?: number; size?: number } = {}): Observable<ApiResponse<PageResponse<VocabularyResponse>>> {
    let httpParams = new HttpParams();
    if (params.keyword) httpParams = httpParams.set('keyword', params.keyword);
    if (params.wordSetId != null) httpParams = httpParams.set('wordSetId', params.wordSetId);
    if (params.vocabularySetId != null) httpParams = httpParams.set('vocabularySetId', params.vocabularySetId);
    if (params.page != null) httpParams = httpParams.set('page', params.page);
    if (params.size != null) httpParams = httpParams.set('size', params.size);
    return this.http.get<ApiResponse<PageResponse<VocabularyResponse>>>(this.base, {
      params: httpParams,
      withCredentials: API_CONFIG.withCredentials,
    });
  }

  getById(id: number): Observable<ApiResponse<VocabularyResponse>> {
    return this.http.get<ApiResponse<VocabularyResponse>>(`${this.base}/${id}`, {
      withCredentials: API_CONFIG.withCredentials,
    });
  }
}
