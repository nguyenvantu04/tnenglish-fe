import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';

import { ApiResponse } from '../../../core/dto/api-response.dto';
import { PageResponse } from '../../../core/dto/page-response.dto';
import { API_CONFIG } from '../../../core/config/api.config';
import {
  AdminPremiumUpdateRequest,
  AdminUserListParams,
  AdminUserResponse,
  UserRoleUpdateRequest,
} from '../dto/admin-user.dto';

@Injectable({ providedIn: 'root' })
export class AdminUserService {
  private readonly http = inject(HttpClient);
  private readonly base = `${API_CONFIG.baseUrl}/admin/users`;

  getAll(params: AdminUserListParams = {}): Observable<ApiResponse<PageResponse<AdminUserResponse>>> {
    let httpParams = new HttpParams();
    Object.entries(params).forEach(([key, value]) => {
      if (value !== undefined && value !== null && value !== '') {
        httpParams = httpParams.set(key, String(value));
      }
    });

    return this.http.get<ApiResponse<PageResponse<AdminUserResponse>>>(this.base, {
      params: httpParams,
      withCredentials: API_CONFIG.withCredentials,
    });
  }

  getById(id: string): Observable<ApiResponse<AdminUserResponse>> {
    return this.http.get<ApiResponse<AdminUserResponse>>(`${this.base}/${id}`, {
      withCredentials: API_CONFIG.withCredentials,
    });
  }

  updateRole(id: string, payload: UserRoleUpdateRequest): Observable<ApiResponse<AdminUserResponse>> {
    return this.http.put<ApiResponse<AdminUserResponse>>(`${this.base}/${id}/role`, payload, {
      withCredentials: API_CONFIG.withCredentials,
    });
  }

  updatePremium(id: string, payload: AdminPremiumUpdateRequest): Observable<ApiResponse<AdminUserResponse>> {
    return this.http.put<ApiResponse<AdminUserResponse>>(`${this.base}/${id}/premium`, payload, {
      withCredentials: API_CONFIG.withCredentials,
    });
  }

  deactivate(id: string): Observable<ApiResponse<void>> {
    return this.http.delete<ApiResponse<void>>(`${this.base}/${id}`, {
      withCredentials: API_CONFIG.withCredentials,
    });
  }

  delete(id: string): Observable<ApiResponse<void>> {
    return this.deactivate(id);
  }

  reactivate(id: string): Observable<ApiResponse<AdminUserResponse>> {
    return this.http.put<ApiResponse<AdminUserResponse>>(`${this.base}/${id}/reactivate`, {}, {
      withCredentials: API_CONFIG.withCredentials,
    });
  }

}
