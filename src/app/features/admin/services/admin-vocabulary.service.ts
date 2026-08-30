import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiResponse } from '../../../core/dto/api-response.dto';
import { PageResponse } from '../../../core/dto/page-response.dto';
import { API_CONFIG } from '../../../core/config/api.config';
import { AdminVocabularyResponse, VocabularyCreateRequest, VocabularyUpdateRequest } from '../dto/admin-vocabulary.dto';

@Injectable({ providedIn: 'root' })
export class AdminVocabularyService {
  private readonly http = inject(HttpClient);
  private readonly base = `${API_CONFIG.baseUrl}/admin/vocabularies`;

  getAll(params: { keyword?: string; wordSetId?: number; vocabularySetId?: number; page?: number; size?: number }): Observable<ApiResponse<PageResponse<AdminVocabularyResponse>>> {
    let httpParams = new HttpParams();
    if (params.keyword) httpParams = httpParams.set('keyword', params.keyword);
    if (params.wordSetId != null) httpParams = httpParams.set('wordSetId', params.wordSetId);
    if (params.vocabularySetId != null) httpParams = httpParams.set('vocabularySetId', params.vocabularySetId);
    if (params.page != null) httpParams = httpParams.set('page', params.page);
    if (params.size != null) httpParams = httpParams.set('size', params.size);
    return this.http.get<ApiResponse<PageResponse<AdminVocabularyResponse>>>(this.base, {
      params: httpParams,
      withCredentials: API_CONFIG.withCredentials,
    });
  }

  create(payload: VocabularyCreateRequest): Observable<ApiResponse<AdminVocabularyResponse>> {
    return this.http.post<ApiResponse<AdminVocabularyResponse>>(this.base, payload, {
      withCredentials: API_CONFIG.withCredentials,
    });
  }

  update(id: number, payload: VocabularyUpdateRequest): Observable<ApiResponse<AdminVocabularyResponse>> {
    return this.http.put<ApiResponse<AdminVocabularyResponse>>(`${this.base}/${id}`, payload, {
      withCredentials: API_CONFIG.withCredentials,
    });
  }

  delete(id: number): Observable<ApiResponse<void>> {
    return this.http.delete<ApiResponse<void>>(`${this.base}/${id}`, {
      withCredentials: API_CONFIG.withCredentials,
    });
  }

  restore(id: number): Observable<ApiResponse<AdminVocabularyResponse>> {
    return this.http.put<ApiResponse<AdminVocabularyResponse>>(`${this.base}/${id}/restore`, null, {
      withCredentials: API_CONFIG.withCredentials,
    });
  }
}
