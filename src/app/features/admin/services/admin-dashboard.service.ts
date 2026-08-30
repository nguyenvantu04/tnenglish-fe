import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiResponse } from '../../../core/dto/api-response.dto';
import { API_CONFIG } from '../../../core/config/api.config';
import { DashboardStatsResponse } from '../dto/admin-dashboard.dto';

@Injectable({ providedIn: 'root' })
export class AdminDashboardService {
  private readonly http = inject(HttpClient);

  getStats(): Observable<ApiResponse<DashboardStatsResponse>> {
    return this.http.get<ApiResponse<DashboardStatsResponse>>(
      `${API_CONFIG.baseUrl}/admin/dashboard/stats`,
      { withCredentials: API_CONFIG.withCredentials },
    );
  }
}
