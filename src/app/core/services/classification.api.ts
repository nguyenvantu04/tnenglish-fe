import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { API_CONFIG } from '../config/api.config';

export type ClassificationModule = 'vocabulary' | 'dictation' | 'shadowing' | 'speaking';
export interface ClassificationLevel {
  code: string;
  nameVi: string;
  nameEn: string;
  descriptionVi: string;
  descriptionEn: string;
}
export interface LearningGoal {
  code: string;
  nameVi: string;
  nameEn: string;
}
export interface ContentClassification {
  contentId: string;
  goalCodes: string[];
  levelBasis: string | null;
  evidence: string | null;
  version: number;
}
export interface ClassificationMetadata {
  levels: ClassificationLevel[];
  goals: LearningGoal[];
  assignments: ContentClassification[];
}
const ROUTES: Record<ClassificationModule, { metadata: string; admin: string }> = {
  vocabulary: { metadata: '/vocabulary/classification', admin: '/vocabulary/admin/classification' },
  dictation: { metadata: '/dictation-lessons/classification', admin: '/admin/dictation-lessons/classification' },
  shadowing: { metadata: '/shadowing/classification', admin: '/shadowing/admin/classification' },
  speaking: { metadata: '/speaking/classification', admin: '/admin/speaking/classification' },
};

@Injectable({ providedIn: 'root' })
export class ClassificationApi {
  private readonly http = inject(HttpClient);
  metadata(module: ClassificationModule): Observable<ClassificationMetadata> {
    return this.http.get<{ data: ClassificationMetadata }>(API_CONFIG.baseUrl + ROUTES[module].metadata)
      .pipe(map(response => response.data));
  }
  assignment(module: ClassificationModule, id: string | number): Observable<ContentClassification> {
    return this.http.get<{ data: ContentClassification }>(`${API_CONFIG.baseUrl}${ROUTES[module].admin}/${encodeURIComponent(id)}`)
      .pipe(map(response => response.data));
  }
  save(module: ClassificationModule, id: string | number, goalCodes: string[], expectedVersion: number): Observable<ContentClassification> {
    return this.http.put<{ data: ContentClassification }>(`${API_CONFIG.baseUrl}${ROUTES[module].admin}/${encodeURIComponent(id)}`, { goalCodes, expectedVersion })
      .pipe(map(response => response.data));
  }
}
