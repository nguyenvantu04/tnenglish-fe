import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';

import { API_CONFIG } from '../../../core/config/api.config';
import { ApiResponse } from '../../../core/dto/api-response.dto';
import { WeeklyLeaderboardResponse } from '../dto/leaderboard.dto';

@Injectable({ providedIn: 'root' })
export class LeaderboardService {
  private readonly http = inject(HttpClient);
  private readonly base = `${API_CONFIG.baseUrl}/me/leaderboard`;

  getWeekly(limit = 5): Observable<ApiResponse<WeeklyLeaderboardResponse>> {
    const params = new HttpParams().set('limit', limit);
    return this.http.get<ApiResponse<WeeklyLeaderboardResponse>>(`${this.base}/weekly`, {
      params,
      withCredentials: API_CONFIG.withCredentials,
    });
  }
}
