import { inject, Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { map } from 'rxjs';
import { API_CONFIG } from '../../../core/config/api.config';
import { ApiResponse } from '../../../core/dto/api-response.dto';
import { PageResponse } from '../../../core/dto/page-response.dto';

export interface ShadowingSentenceDraft {
  id: number | null;
  startTime: number;
  endTime: number;
  transcript: string;
}
export interface ShadowingLessonDraft {
  title: string;
  description: string | null;
  youtubeUrl: string | null;
  audioUrl: string | null;
  thumbnailUrl: string | null;
  level: string | null;
  topicId: number | null;
  expectedVersion: number;
  sentences: ShadowingSentenceDraft[];
}
export interface AdminShadowingLesson extends Omit<ShadowingLessonDraft, 'expectedVersion'> {
  id: number;
  status: 'DRAFT' | 'PUBLISHED' | 'ARCHIVED';
  contentVersion: number;
  sentenceCount: number;
  createdAt: string;
  updatedAt: string;
}
@Injectable({ providedIn: 'root' })
export class AdminShadowingApi {
  private readonly http = inject(HttpClient);
  private readonly base = `${API_CONFIG.baseUrl}/shadowing/admin`;
  list(keyword: string, page: number) {
    return this.http
      .get<
        ApiResponse<PageResponse<AdminShadowingLesson>>
      >(`${this.base}/lessons`, { params: { keyword, page, size: 20 } })
      .pipe(map(required));
  }
  one(id: number) {
    return this.http
      .get<ApiResponse<AdminShadowingLesson>>(`${this.base}/lessons/${id}`)
      .pipe(map(required));
  }
  save(id: number | null, body: ShadowingLessonDraft) {
    const request =
      id === null
        ? this.http.post<ApiResponse<AdminShadowingLesson>>(`${this.base}/lessons`, body)
        : this.http.put<ApiResponse<AdminShadowingLesson>>(`${this.base}/lessons/${id}`, body);
    return request.pipe(map(required));
  }
  status(lesson: AdminShadowingLesson, status: AdminShadowingLesson['status']) {
    return this.http
      .put<
        ApiResponse<AdminShadowingLesson>
      >(`${this.base}/lessons/${lesson.id}/status`, { status, expectedVersion: lesson.contentVersion })
      .pipe(map(required));
  }
  upload(file: File) {
    const body = new FormData();
    body.append('file', file);
    return this.http
      .post<ApiResponse<{ url: string }>>(`${this.base}/media`, body)
      .pipe(map(required));
  }
}
function required<T>(value: ApiResponse<T>): T {
  if (value.data == null) throw new Error('Missing response data');
  return value.data;
}
