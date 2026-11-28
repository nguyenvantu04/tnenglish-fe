import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { API_CONFIG } from '../../../core/config/api.config';

export type StatisticsPanel = 'learning' | 'operations';
export type ObjectiveSort = 'lesson' | 'rateAsc' | 'rateDesc' | 'evaluated';
export interface SpeakingStatisticsFilters {
  range: 'week' | 'month' | 'custom';
  from: string;
  to: string;
  lesson: string | null;
  mode: 'REALTIME' | 'TURN_BASED' | null;
  kind: 'ROLEPLAY' | 'TOPIC' | 'FREE_TALK' | null;
  version: number | null;
  purpose: 'LEARNER' | 'ADMIN_TEST' | null;
}
export interface StatisticsLesson { id: string; title: string | null; versions: number[] }
export interface ObjectiveRate {
  scenarioId: string | null;
  scenarioVersion: number | null;
  scenarioTitle: string | null;
  level: string | null;
  objectiveId: string;
  objectiveTitle: string | null;
  achievedSessions: number;
  evaluatedSessions: number;
  rate: number;
}
export interface ObjectivePage {
  items: ObjectiveRate[];
  page: number;
  size: number;
  totalElements: number;
  totalPages: number;
  from: string;
  to: string;
}
export interface StatisticsUsage {
  purpose: string;
  stage: string;
  provider: string;
  modelName: string;
  unitType: string;
  calls: number;
  failures: number;
  inputUnits: number;
  outputUnits: number;
}
export interface StatisticsStage {
  stage: string;
  calls: number;
  failures: number;
  averageMs: number | null;
  p95Ms: number | null;
}
export interface SpeakingStatisticsSummary {
  from: string;
  to: string;
  timezone: string;
  windowDays: number;
  section: StatisticsPanel;
  learning?: { total: number; completed: number; evaluated: number };
  operations?: { calls: number; failures: number };
  latency?: { p95Ms: number | null }[];
  stages?: StatisticsStage[];
  usage?: StatisticsUsage[];
}

@Injectable({ providedIn: 'root' })
export class AdminSpeakingStatisticsApi {
  private readonly http = inject(HttpClient);
  private readonly root = `${API_CONFIG.baseUrl}/admin/speaking/statistics`;

  private params(filters: SpeakingStatisticsFilters, operations = false): HttpParams {
    let params = new HttpParams().set('from', filters.from).set('to', filters.to);
    if (filters.lesson) params = params.set('scenarioId', filters.lesson);
    if (filters.mode) params = params.set('mode', filters.mode);
    if (filters.kind) params = params.set('lessonMode', filters.kind);
    if (filters.version !== null) params = params.set('scenarioVersion', filters.version);
    if (operations && filters.purpose) params = params.set('purpose', filters.purpose);
    return params;
  }

  summary(filters: SpeakingStatisticsFilters, section: StatisticsPanel) {
    return this.http.get<{ data: SpeakingStatisticsSummary }>(`${this.root}/summary`, {
      params: this.params(filters, section === 'operations').set('section', section),
    });
  }

  objectives(filters: SpeakingStatisticsFilters, page: number, size: number, query: string, sort: ObjectiveSort) {
    let params = this.params(filters).set('page', page).set('size', size).set('sort', sort);
    if (query.trim()) params = params.set('q', query.trim());
    return this.http.get<{ data: ObjectivePage }>(`${this.root}/objectives`, { params });
  }

  filters() { return this.http.get<{ data: { lessons: StatisticsLesson[] } }>(`${this.root}/filters`); }
}
