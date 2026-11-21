import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiResponse } from '../../../core/dto/api-response.dto';
import { PageResponse } from '../../../core/dto/page-response.dto';
import { API_CONFIG } from '../../../core/config/api.config';
import { DictationLessonResponse, RelatedDictationLesson } from '../dto/dictation-lesson.dto';
import { DictationSubmitRequest, DictationSubmitResponse } from '../dto/dictation-submit.dto';

@Injectable({ providedIn: 'root' })
export class DictationService {
  private readonly http = inject(HttpClient);
  private readonly base = `${API_CONFIG.baseUrl}/dictation-lessons`;

  /** Các bài KHÁC cùng chủ đề (tab "Gợi ý bài học"). Trả rỗng nếu bài chưa gán chủ đề. */
  getRelatedLessons(lessonId: number): Observable<ApiResponse<RelatedDictationLesson[]>> {
    return this.http.get<ApiResponse<RelatedDictationLesson[]>>(`${this.base}/${lessonId}/related`, {
      withCredentials: API_CONFIG.withCredentials,
    });
  }

  /** Lấy danh sách bài nghe (chỉ published). Hỗ trợ anonymous. */
  getAll(params: { page?: number; size?: number; topicId?: number | null } = {}): Observable<ApiResponse<PageResponse<DictationLessonResponse>>> {
    let httpParams = new HttpParams();
    if (params.page != null) httpParams = httpParams.set('page', params.page);
    if (params.size != null) httpParams = httpParams.set('size', params.size);
    const url = params.topicId ? `${this.base}/topics/${params.topicId}/lessons` : this.base;
    return this.http.get<ApiResponse<PageResponse<DictationLessonResponse>>>(url, {
      params: httpParams,
      withCredentials: API_CONFIG.withCredentials,
    });
  }

  /** Lấy chi tiết 1 bài nghe (sentences sẽ có transcript bị mask nếu chưa submit). */
  getById(id: number): Observable<ApiResponse<DictationLessonResponse>> {
    return this.http.get<ApiResponse<DictationLessonResponse>>(`${this.base}/${id}`, {
      withCredentials: API_CONFIG.withCredentials,
    });
  }

  /** Submit câu trả lời cho 1 sentence. Yêu cầu đăng nhập. */
  submitSentence(sentenceId: number, body: DictationSubmitRequest): Observable<ApiResponse<DictationSubmitResponse>> {
    return this.http.post<ApiResponse<DictationSubmitResponse>>(
      `${this.base}/sentences/${sentenceId}/submit`,
      body,
      { withCredentials: API_CONFIG.withCredentials }
    );
  }

  /** Đặt lại tiến độ: xóa sạch kết quả dictation_results của bài nghe này trên server. */
  resetProgress(lessonId: number): Observable<ApiResponse<void>> {
    return this.http.post<ApiResponse<void>>(
      `${this.base}/${lessonId}/reset`,
      {},
      { withCredentials: API_CONFIG.withCredentials }
    );
  }
}
