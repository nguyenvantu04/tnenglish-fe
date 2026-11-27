import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiResponse } from '../../../core/dto/api-response.dto';
import { API_CONFIG } from '../../../core/config/api.config';
import { PageResponse } from '../../../core/dto/page-response.dto';
import { DictationLessonResponse } from '../../dictation/dto/dictation-lesson.dto';
import {
  ShadowingAttempt,
  ShadowingLessonContent,
  ShadowingScorer,
  ShadowingScoringOptions,
} from '../dto/shadowing.dto';

/**
 * Gọi microservice shadowing-service (qua gateway, route /shadowing/**)
 * Đọc bài học và transcript từ kho Shadowing riêng; không gọi catalog Dictation.
 */
@Injectable({ providedIn: 'root' })
export class ShadowingService {
  private readonly http = inject(HttpClient);
  private readonly base = `${API_CONFIG.baseUrl}/shadowing`;
  getAll(params: { page: number; size: number; topicId: number | null }) {
    let query = new HttpParams().set('page', params.page).set('size', params.size);
    if (params.topicId) query = query.set('topicId', params.topicId);
    return this.http.get<ApiResponse<PageResponse<DictationLessonResponse>>>(
      `${this.base}/lessons`,
      { params: query },
    );
  }

  /** Bài học PUBLISHED kèm transcript + mốc từ HIỆN ĐẦY ĐỦ (chế độ shadowing). */
  getShadowingContent(lessonId: number): Observable<ApiResponse<ShadowingLessonContent>> {
    return this.http.get<ApiResponse<ShadowingLessonContent>>(`${this.base}/lessons/${lessonId}`, {
      withCredentials: API_CONFIG.withCredentials,
    });
  }

  getScoringOptions(): Observable<ApiResponse<ShadowingScoringOptions>> {
    return this.http.get<ApiResponse<ShadowingScoringOptions>>(`${this.base}/scoring-options`, {
      withCredentials: API_CONFIG.withCredentials,
    });
  }

  /** Upload bản ghi → trả attempt PENDING; kết quả về qua STOMP /user/queue/shadowing. */
  submitAttempt(params: {
    sentenceId: number;
    lessonId: number;
    blob: Blob;
    durationMs: number;
    scorer: ShadowingScorer;
  }): Observable<ApiResponse<ShadowingAttempt>> {
    const mimeType = params.blob.type || 'audio/webm';
    const ext = mimeType.startsWith('audio/mp4')
      ? 'm4a'
      : mimeType.startsWith('audio/webm')
        ? 'webm'
        : 'bin';
    const form = new FormData();
    form.append('sentenceId', String(params.sentenceId));
    form.append('lessonId', String(params.lessonId));
    form.append('durationMs', String(params.durationMs));
    form.append('scorer', params.scorer);
    form.append('audio', params.blob, `recording.${ext}`);

    return this.http.post<ApiResponse<ShadowingAttempt>>(`${this.base}/attempts`, form, {
      withCredentials: API_CONFIG.withCredentials,
    });
  }

  getAttempt(id: number): Observable<ApiResponse<ShadowingAttempt>> {
    return this.http.get<ApiResponse<ShadowingAttempt>>(`${this.base}/attempts/${id}`, {
      withCredentials: API_CONFIG.withCredentials,
    });
  }

  getHistory(sentenceId: number, limit = 10): Observable<ApiResponse<ShadowingAttempt[]>> {
    const params = new HttpParams().set('sentenceId', sentenceId).set('limit', limit);
    return this.http.get<ApiResponse<ShadowingAttempt[]>>(`${this.base}/attempts`, {
      params,
      withCredentials: API_CONFIG.withCredentials,
    });
  }

  deleteAttempt(id: number): Observable<ApiResponse<void>> {
    return this.http.delete<ApiResponse<void>>(`${this.base}/attempts/${id}`, {
      withCredentials: API_CONFIG.withCredentials,
    });
  }

  /** URL phát bản ghi (đi qua gateway → shadowing-service /shadowing/audio/**). */
  recordingUrl(audioUrl: string): string {
    if (audioUrl.startsWith('http')) return audioUrl;
    return `${API_CONFIG.baseUrl}${audioUrl}`;
  }
}
