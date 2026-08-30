import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiResponse } from '../../../core/dto/api-response.dto';
import { PageResponse } from '../../../core/dto/page-response.dto';
import { API_CONFIG } from '../../../core/config/api.config';
import { AdminCategoryResponse, CategoryCreateRequest, CategoryUpdateRequest } from '../dto/admin-category.dto';

@Injectable({ providedIn: 'root' })
export class AdminCategoryService {
  private readonly http = inject(HttpClient);
  private readonly base = `${API_CONFIG.baseUrl}/admin/categories`;

  getAll(params: { keyword?: string; page?: number; size?: number }): Observable<ApiResponse<PageResponse<AdminCategoryResponse>>> {
    let httpParams = new HttpParams();
    if (params.keyword) httpParams = httpParams.set('keyword', params.keyword);
    if (params.page != null) httpParams = httpParams.set('page', params.page);
    if (params.size != null) httpParams = httpParams.set('size', params.size);
    return this.http.get<ApiResponse<PageResponse<AdminCategoryResponse>>>(this.base, {
      params: httpParams,
      withCredentials: API_CONFIG.withCredentials,
    });
  }

  create(payload: CategoryCreateRequest): Observable<ApiResponse<AdminCategoryResponse>> {
    return this.http.post<ApiResponse<AdminCategoryResponse>>(this.base, payload, {
      withCredentials: API_CONFIG.withCredentials,
    });
  }

  update(id: number, payload: CategoryUpdateRequest): Observable<ApiResponse<AdminCategoryResponse>> {
    return this.http.put<ApiResponse<AdminCategoryResponse>>(`${this.base}/${id}`, payload, {
      withCredentials: API_CONFIG.withCredentials,
    });
  }

  delete(id: number): Observable<ApiResponse<void>> {
    return this.http.delete<ApiResponse<void>>(`${this.base}/${id}`, {
      withCredentials: API_CONFIG.withCredentials,
    });
  }

  restore(id: number): Observable<ApiResponse<AdminCategoryResponse>> {
    return this.http.put<ApiResponse<AdminCategoryResponse>>(`${this.base}/${id}/restore`, null, {
      withCredentials: API_CONFIG.withCredentials,
    });
  }
}
