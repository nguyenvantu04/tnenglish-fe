import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable, tap } from 'rxjs';
import { ApiResponse } from '../../../core/dto/api-response.dto';
import { API_CONFIG } from '../../../core/config/api.config';
import { DailyActivityResponse, StreakResponse, StudyMinutesRequest } from '../dto/daily-activity.dto';
import { HomeOverviewCacheService } from './home-overview-cache.service';

@Injectable({ providedIn: 'root' })
export class DailyActivityService {
  private readonly http = inject(HttpClient);
  private readonly overviewCache = inject(HomeOverviewCacheService);
  private readonly base = `${API_CONFIG.baseUrl}/me/daily-activities`;

  getToday(): Observable<ApiResponse<DailyActivityResponse>> {
    return this.http.get<ApiResponse<DailyActivityResponse>>(`${this.base}/today`, {
      withCredentials: API_CONFIG.withCredentials,
    });
  }

  getHistory(from: string, to: string): Observable<ApiResponse<DailyActivityResponse[]>> {
    const params = new HttpParams().set('from', from).set('to', to);
    return this.http.get<ApiResponse<DailyActivityResponse[]>>(this.base, {
      params,
      withCredentials: API_CONFIG.withCredentials,
    });
  }

  getStreak(): Observable<ApiResponse<StreakResponse>> {
    return this.http.get<ApiResponse<StreakResponse>>(`${this.base}/streak`, {
      withCredentials: API_CONFIG.withCredentials,
    });
  }

  checkInToday(): Observable<ApiResponse<DailyActivityResponse>> {
    return this.http.post<ApiResponse<DailyActivityResponse>>(`${this.base}/check-in`, null, {
      withCredentials: API_CONFIG.withCredentials,
    }).pipe(
      tap(() => this.overviewCache.invalidate()),
    );
  }

  logStudyMinutes(payload: StudyMinutesRequest): Observable<ApiResponse<DailyActivityResponse>> {
    return this.http.post<ApiResponse<DailyActivityResponse>>(`${this.base}/study-minutes`, payload, {
      withCredentials: API_CONFIG.withCredentials,
    }).pipe(
      tap(() => this.overviewCache.invalidate()),
    );
  }
}
