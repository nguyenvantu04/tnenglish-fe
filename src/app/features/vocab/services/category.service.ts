import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiResponse } from '../../../core/dto/api-response.dto';
import { PageResponse } from '../../../core/dto/page-response.dto';
import { API_CONFIG } from '../../../core/config/api.config';
import { CategoryResponse } from '../dto/category.dto';

@Injectable({ providedIn: 'root' })
export class CategoryService {
  private readonly http = inject(HttpClient);
  private readonly base = `${API_CONFIG.baseUrl}/categories`;

  getAll(params: { keyword?: string; page?: number; size?: number } = {}): Observable<ApiResponse<PageResponse<CategoryResponse>>> {
    let httpParams = new HttpParams();
    if (params.keyword) httpParams = httpParams.set('keyword', params.keyword);
    if (params.page != null) httpParams = httpParams.set('page', params.page);
    if (params.size != null) httpParams = httpParams.set('size', params.size);
    return this.http.get<ApiResponse<PageResponse<CategoryResponse>>>(this.base, {
      params: httpParams,
      withCredentials: API_CONFIG.withCredentials,
    });
  }
}
