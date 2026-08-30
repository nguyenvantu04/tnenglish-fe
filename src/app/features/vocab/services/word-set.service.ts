import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiResponse } from '../../../core/dto/api-response.dto';
import { PageResponse } from '../../../core/dto/page-response.dto';
import { API_CONFIG } from '../../../core/config/api.config';
import { WordSetResponse } from '../dto/word-set.dto';

@Injectable({ providedIn: 'root' })
export class WordSetService {
  private readonly http = inject(HttpClient);
  private readonly base = `${API_CONFIG.baseUrl}/word-sets`;

  getAll(params: { vocabularySetId: number; page?: number; size?: number }): Observable<ApiResponse<PageResponse<WordSetResponse>>> {
    let httpParams = new HttpParams().set('vocabularySetId', params.vocabularySetId);
    if (params.page != null) httpParams = httpParams.set('page', params.page);
    if (params.size != null) httpParams = httpParams.set('size', params.size);
    return this.http.get<ApiResponse<PageResponse<WordSetResponse>>>(this.base, {
      params: httpParams,
      withCredentials: API_CONFIG.withCredentials,
    });
  }

  getById(id: number): Observable<ApiResponse<WordSetResponse>> {
    return this.http.get<ApiResponse<WordSetResponse>>(`${this.base}/${id}`, {
      withCredentials: API_CONFIG.withCredentials,
    });
  }
}
