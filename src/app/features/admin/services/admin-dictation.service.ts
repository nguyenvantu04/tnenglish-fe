import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiResponse } from '../../../core/dto/api-response.dto';
import { PageResponse } from '../../../core/dto/page-response.dto';
import { API_CONFIG } from '../../../core/config/api.config';
import {
  AdminDictationLessonAutoCreateRequest,
  AdminDictationLessonManualCreateRequest,
  AdminDictationLessonUpdateRequest,
  AdminDictationLessonResponse,
  SentenceAudioUploadResponse,
} from '../dto/admin-dictation.dto';

@Injectable({ providedIn: 'root' })
export class AdminDictationService {
  private readonly http = inject(HttpClient);
  private readonly base = `${API_CONFIG.baseUrl}/admin/dictation-lessons`;

  getAll(
    params: { page?: number; size?: number } = {},
  ): Observable<ApiResponse<PageResponse<AdminDictationLessonResponse>>> {
    let httpParams = new HttpParams();
    if (params.page != null) httpParams = httpParams.set('page', params.page);
    if (params.size != null) httpParams = httpParams.set('size', params.size);
    return this.http.get<ApiResponse<PageResponse<AdminDictationLessonResponse>>>(this.base, {
      params: httpParams,
      withCredentials: API_CONFIG.withCredentials,
    });
  }

  getById(id: number): Observable<ApiResponse<AdminDictationLessonResponse>> {
    return this.http.get<ApiResponse<AdminDictationLessonResponse>>(`${this.base}/${id}`, {
      withCredentials: API_CONFIG.withCredentials,
    });
  }

  update(
    id: number,
    payload: AdminDictationLessonUpdateRequest,
  ): Observable<ApiResponse<AdminDictationLessonResponse>> {
    return this.http.put<ApiResponse<AdminDictationLessonResponse>>(`${this.base}/${id}`, payload, {
      withCredentials: API_CONFIG.withCredentials,
    });
  }

  delete(id: number): Observable<ApiResponse<void>> {
    return this.http.delete<ApiResponse<void>>(`${this.base}/${id}`, {
      withCredentials: API_CONFIG.withCredentials,
    });
  }

  updateStatus(
    id: number,
    status: 'DRAFT' | 'PUBLISHED',
  ): Observable<ApiResponse<AdminDictationLessonResponse>> {
    return this.http.put<ApiResponse<AdminDictationLessonResponse>>(
      `${this.base}/${id}/status`,
      { status },
      { withCredentials: API_CONFIG.withCredentials },
    );
  }

  createAudio(
    file: File,
    title: string,
    level: string | null,
    categoryId: number | null,
    topicId: number | null = null,
  ): Observable<ApiResponse<AdminDictationLessonResponse>> {
    const body = new FormData();
    body.append('file', file);
    body.append('title', title);
    if (level) body.append('level', level);
    if (categoryId !== null) body.append('categoryId', String(categoryId));
    if (topicId !== null) body.append('topicId', String(topicId));
    return this.http.post<ApiResponse<AdminDictationLessonResponse>>(`${this.base}/audio`, body, {
      withCredentials: API_CONFIG.withCredentials,
    });
  }

  /** Tạo bài nghe hoàn toàn tự động từ YouTube (yt-dlp + subs + cắt audio) */
  createAuto(
    payload: AdminDictationLessonAutoCreateRequest,
    topicId: number | null = null,
  ): Observable<ApiResponse<AdminDictationLessonResponse>> {
    return this.http.post<ApiResponse<AdminDictationLessonResponse>>(`${this.base}/auto`, payload, {
      params: topicId === null ? {} : { topicId },
      withCredentials: API_CONFIG.withCredentials,
    });
  }

  /** Tạo bài nghe thủ công (nhập tay từng câu, không chạy AI tự động) */
  createManual(
    payload: AdminDictationLessonManualCreateRequest,
    topicId: number | null = null,
  ): Observable<ApiResponse<AdminDictationLessonResponse>> {
    return this.http.post<ApiResponse<AdminDictationLessonResponse>>(
      `${this.base}/manual`,
      payload,
      {
        params: topicId === null ? {} : { topicId },
        withCredentials: API_CONFIG.withCredentials,
      },
    );
  }

  /** Tải hoặc thay audio chung cho bài nghe thủ công/nháp (không gọi AI) */
  uploadLessonAudio(
    lessonId: number,
    file: File,
  ): Observable<ApiResponse<AdminDictationLessonResponse>> {
    const body = new FormData();
    body.append('file', file);
    return this.http.post<ApiResponse<AdminDictationLessonResponse>>(
      `${this.base}/${lessonId}/audio`,
      body,
      { withCredentials: API_CONFIG.withCredentials },
    );
  }

  /** Tải audio riêng cho một câu cụ thể trong bài nháp */
  uploadSentenceAudio(
    lessonId: number,
    file: File,
  ): Observable<ApiResponse<SentenceAudioUploadResponse>> {
    const body = new FormData();
    body.append('file', file);
    return this.http.post<ApiResponse<SentenceAudioUploadResponse>>(
      `${this.base}/${lessonId}/sentence-audio`,
      body,
      { withCredentials: API_CONFIG.withCredentials },
    );
  }

  /** Tải hoặc thay ảnh bìa (thumbnail) cho bài nghe ở trạng thái nháp */
  uploadLessonThumbnail(
    lessonId: number,
    file: File,
  ): Observable<ApiResponse<AdminDictationLessonResponse>> {
    const body = new FormData();
    body.append('file', file);
    return this.http.post<ApiResponse<AdminDictationLessonResponse>>(
      `${this.base}/${lessonId}/thumbnail`,
      body,
      { withCredentials: API_CONFIG.withCredentials },
    );
  }

  /** Xóa ảnh bìa (thumbnail) của bài nghe ở trạng thái nháp */
  clearLessonThumbnail(lessonId: number): Observable<ApiResponse<AdminDictationLessonResponse>> {
    return this.http.delete<ApiResponse<AdminDictationLessonResponse>>(
      `${this.base}/${lessonId}/thumbnail`,
      { withCredentials: API_CONFIG.withCredentials },
    );
  }
}
