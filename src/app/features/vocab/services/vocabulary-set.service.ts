import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiResponse } from '../../../core/dto/api-response.dto';
import { PageResponse } from '../../../core/dto/page-response.dto';
import { API_CONFIG } from '../../../core/config/api.config';
import { VocabularySetResponse } from '../dto/vocabulary-set.dto';

@Injectable({ providedIn: 'root' })
export class VocabularySetService {
  private readonly http = inject(HttpClient);
  private readonly base = `${API_CONFIG.baseUrl}/vocabulary-sets`;

  getAll(params: { keyword?: string; categoryId?: number; categorySlug?: string; page?: number; size?: number } = {}): Observable<ApiResponse<PageResponse<VocabularySetResponse>>> {
    let httpParams = new HttpParams();
    if (params.keyword) httpParams = httpParams.set('keyword', params.keyword);
    if (params.categoryId != null) httpParams = httpParams.set('categoryId', params.categoryId);
    if (params.categorySlug) httpParams = httpParams.set('categorySlug', params.categorySlug);
    if (params.page != null) httpParams = httpParams.set('page', params.page);
    if (params.size != null) httpParams = httpParams.set('size', params.size);
    return this.http.get<ApiResponse<PageResponse<VocabularySetResponse>>>(this.base, {
      params: httpParams,
      withCredentials: API_CONFIG.withCredentials,
    });
  }

  getBySlug(slug: string): Observable<ApiResponse<VocabularySetResponse>> {
    return this.http.get<ApiResponse<VocabularySetResponse>>(`${this.base}/slug/${slug}`, {
      withCredentials: API_CONFIG.withCredentials,
    });
  }
}
