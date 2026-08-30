import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiResponse } from '../../../core/dto/api-response.dto';
import { PageResponse } from '../../../core/dto/page-response.dto';
import { API_CONFIG } from '../../../core/config/api.config';
import { AdminVocabularySetResponse, VocabularySetCreateRequest, VocabularySetUpdateRequest } from '../dto/admin-vocabulary-set.dto';

@Injectable({ providedIn: 'root' })
export class AdminVocabularySetService {
  private readonly http = inject(HttpClient);
  private readonly base = `${API_CONFIG.baseUrl}/admin/vocabulary-sets`;

  getAll(params: { keyword?: string; categoryId?: number; page?: number; size?: number }): Observable<ApiResponse<PageResponse<AdminVocabularySetResponse>>> {
    let httpParams = new HttpParams();
    if (params.keyword) httpParams = httpParams.set('keyword', params.keyword);
    if (params.categoryId != null) httpParams = httpParams.set('categoryId', params.categoryId);
    if (params.page != null) httpParams = httpParams.set('page', params.page);
    if (params.size != null) httpParams = httpParams.set('size', params.size);
    return this.http.get<ApiResponse<PageResponse<AdminVocabularySetResponse>>>(this.base, {
      params: httpParams,
      withCredentials: API_CONFIG.withCredentials,
    });
  }

  create(payload: VocabularySetCreateRequest): Observable<ApiResponse<AdminVocabularySetResponse>> {
    return this.http.post<ApiResponse<AdminVocabularySetResponse>>(this.base, payload, {
      withCredentials: API_CONFIG.withCredentials,
    });
  }

  update(id: number, payload: VocabularySetUpdateRequest): Observable<ApiResponse<AdminVocabularySetResponse>> {
    return this.http.put<ApiResponse<AdminVocabularySetResponse>>(`${this.base}/${id}`, payload, {
      withCredentials: API_CONFIG.withCredentials,
    });
  }

  delete(id: number): Observable<ApiResponse<void>> {
    return this.http.delete<ApiResponse<void>>(`${this.base}/${id}`, {
      withCredentials: API_CONFIG.withCredentials,
    });
  }

  restore(id: number): Observable<ApiResponse<AdminVocabularySetResponse>> {
    return this.http.put<ApiResponse<AdminVocabularySetResponse>>(`${this.base}/${id}/restore`, null, {
      withCredentials: API_CONFIG.withCredentials,
    });
  }
}
