import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable, map } from 'rxjs';
import { ApiResponse } from '../../../core/dto/api-response.dto';
import { API_CONFIG } from '../../../core/config/api.config';
import { DashboardStatsResponse } from '../dto/admin-dashboard.dto';

export type DashboardModule =
  | 'vocabulary'
  | 'dictation'
  | 'shadowing'
  | 'speaking'
  | 'reading'
  | 'writing';

export interface DashboardLearningCounts {
  activeLearners: number;
  trackedSessions: number;
  activeSeconds: number;
}
export interface DashboardLearningOverview {
  timezone: string;
  from: string;
  to: string;
  generatedAt: string;
  totals: DashboardLearningCounts;
  skills: (DashboardLearningCounts & { skill: string })[];
  days: (DashboardLearningCounts & { date: string })[];
}

const CATALOG_PATHS: Record<DashboardModule, string> = {
  vocabulary: '/vocabulary/admin/collections',
  dictation: '/admin/dictation-lessons',
  shadowing: '/shadowing/admin/lessons',
  speaking: '/admin/speaking/scenarios',
  reading: '/reading/admin/lessons',
  writing: '/writing/admin/lessons',
};

@Injectable({ providedIn: 'root' })
export class AdminDashboardService {
  private readonly http = inject(HttpClient);

  // Request just one item; totals come from the server, never from a truncated page.
  getContentCount(module: DashboardModule): Observable<number> {
    return this.http
      .get<
        ApiResponse<{ totalElements?: number; total?: number }>
      >(`${API_CONFIG.baseUrl}${CATALOG_PATHS[module]}`, { params: { page: 0, size: 1 }, withCredentials: API_CONFIG.withCredentials })
      .pipe(
        map((response) => {
          const count = module === 'speaking' ? response.data?.total : response.data?.totalElements;
          if (typeof count !== 'number' || !Number.isSafeInteger(count) || count < 0) {
            throw new Error('Invalid catalog count');
          }
          return count;
        }),
      );
  }

  getLearning(days: 7 | 30): Observable<DashboardLearningOverview> {
    return this.http
      .get<
        ApiResponse<DashboardLearningOverview>
      >(`${API_CONFIG.baseUrl}/admin/dashboard/learning`, { params: { days }, withCredentials: API_CONFIG.withCredentials })
      .pipe(
        map((response) => {
          const data = response.data;
          const validCounts = (value: DashboardLearningCounts) =>
            value &&
            [value.activeLearners, value.trackedSessions, value.activeSeconds].every(
              (count) => Number.isSafeInteger(count) && count >= 0,
            );
          const expectedSkills = Object.keys(CATALOG_PATHS).map((key) => key.toUpperCase());
          if (
            !data ||
            !/^\d{4}-\d{2}-\d{2}$/.test(data.from) ||
            !Number.isFinite(Date.parse(data.from + 'T00:00:00Z')) ||
            data.timezone !== 'Asia/Ho_Chi_Minh' ||
            !validCounts(data.totals) ||
            !Array.isArray(data.skills) ||
            data.skills.length !== 6 ||
            new Set(data.skills.map((row) => row.skill)).size !== 6 ||
            !data.skills.every((row) => expectedSkills.includes(row.skill) && validCounts(row)) ||
            !Array.isArray(data.days) ||
            data.days.length !== days ||
            !data.days.every(
              (row, index) =>
                validCounts(row) &&
                row.date ===
                  new Date(Date.parse(data.from + 'T00:00:00Z') + index * 86400000)
                    .toISOString()
                    .slice(0, 10),
            ) ||
            data.days.at(-1)?.date !== data.to ||
            !Number.isFinite(Date.parse(data.generatedAt))
          ) {
            throw new Error('Invalid learning overview');
          }
          return data;
        }),
      );
  }

  getWritingOperations(): Observable<{ failed: number; pending: number }> {
    return this.http
      .get<
        ApiResponse<{ state: string; count: number }[]>
      >(`${API_CONFIG.baseUrl}/writing/admin/operations/summary`, { withCredentials: API_CONFIG.withCredentials })
      .pipe(
        map((response) => {
          const rows = response.data;
          if (
            !Array.isArray(rows) ||
            !rows.every(
              (row) =>
                row &&
                typeof row.state === 'string' &&
                Number.isSafeInteger(row.count) &&
                row.count >= 0,
            )
          ) {
            throw new Error('Invalid writing operations');
          }
          const count = (states: string[]) =>
            rows
              .filter((row) => states.includes(row.state))
              .reduce((sum, row) => sum + row.count, 0);
          return { failed: count(['FAILED']), pending: count(['QUEUED', 'RUNNING']) };
        }),
      );
  }

  getStats(): Observable<ApiResponse<DashboardStatsResponse>> {
    return this.http
      .get<
        ApiResponse<DashboardStatsResponse>
      >(`${API_CONFIG.baseUrl}/admin/dashboard/stats`, { withCredentials: API_CONFIG.withCredentials })
      .pipe(
        map((response) => {
          const data = response.data;
          const counts: (keyof DashboardStatsResponse)[] = [
            'totalUsers',
            'activeUsers',
            'newUsersToday',
            'newUsersThisWeek',
            'newUsersThisMonth',
            'activeUsersToday',
            'activePremiumUsers',
            'expiredPremiumUsers',
            'premiumPayments',
            'premiumPaymentsThisMonth',
          ];
          const amounts: (keyof DashboardStatsResponse)[] = [
            'premiumRevenueTotalVnd',
            'premiumRevenueThisMonthVnd',
          ];
          if (
            !data ||
            !counts.every((key) => Number.isSafeInteger(data[key]) && data[key] >= 0) ||
            !amounts.every(
              (key) =>
                typeof data[key] === 'number' && Number.isFinite(data[key]) && data[key] >= 0,
            )
          ) {
            throw new Error('Invalid account statistics');
          }
          return response;
        }),
      );
  }
}
