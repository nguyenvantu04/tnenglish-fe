import { HttpClient, HttpErrorResponse, HttpHeaders, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { map } from 'rxjs';
import { API_CONFIG } from '../../../core/config/api.config';
import { ApiResponse } from '../../../core/dto/api-response.dto';
import {
  AdminWritingTask,
  DraftBody,
  RestartBody,
  WritingDocument,
  WritingHistory,
  WritingMutation,
  WritingOptions,
  WritingPage,
  WritingTask,
  WritingWork,
  WritingTaskType,
  SaveWritingTaskType,
} from './writing.models';
@Injectable({ providedIn: 'root' })
export class WritingApi {
  private readonly http = inject(HttpClient);
  private readonly root = `${API_CONFIG.baseUrl}/writing`;
  get<T>(path: string, filters: Record<string, string | number | null | undefined> = {}) {
    let params = new HttpParams();
    for (const [key, value] of Object.entries(filters))
      if (value !== null && value !== undefined && value !== '') params = params.set(key, value);
    return this.http.get<ApiResponse<T>>(`${this.root}${path}`, { params }).pipe(map(unwrap));
  }
  post<T>(path: string, body: unknown, key: string) {
    return this.http
      .post<
        ApiResponse<T>
      >(`${this.root}${path}`, body, { headers: new HttpHeaders({ 'Idempotency-Key': key }) })
      .pipe(map(unwrap));
  }
  taskTypes(admin = false) {
    return this.get<WritingTaskType[]>(admin ? '/admin/task-types' : '/task-types');
  }
  saveTaskType(id: string | null, body: SaveWritingTaskType, key: string) {
    return id
      ? this.http
          .put<
            ApiResponse<WritingTaskType>
          >(`${this.root}/admin/task-types/${id}`, body, { headers: new HttpHeaders({ 'Idempotency-Key': key }) })
          .pipe(map(unwrap))
      : this.post<WritingTaskType>('/admin/task-types', body, key);
  }
  options() {
    return this.get<WritingOptions>('/options');
  }
  lessons(filters: Record<string, string | number | null | undefined>) {
    return this.get<WritingPage<WritingTask>>('/lessons', filters);
  }
  lesson(id: string) {
    return this.get<WritingTask>(`/lessons/${id}`);
  }
  history(page = 0, state = '', size = 20) {
    return this.get<WritingPage<WritingHistory>>('/me/works', { page, size, state });
  }
  work(id: string) {
    return this.get<WritingWork>(`/me/works/${id}`);
  }
  export(id: string) {
    return this.http.get(`${this.root}/me/works/${id}/export`, { responseType: 'blob' });
  }
  start(task: WritingTask, key: string) {
    return this.post<WritingWork>(
      `/lessons/${task.id}/works`,
      { expectedPublishedVersionId: task.versionId },
      key,
    );
  }
  save(id: string, body: DraftBody, key: string) {
    return this.http
      .put<
        ApiResponse<WritingWork>
      >(`${this.root}/me/works/${id}/draft`, body, { headers: new HttpHeaders({ 'Idempotency-Key': key }) })
      .pipe(map(unwrap));
  }
  submit(id: string, body: DraftBody, key: string) {
    return this.post<WritingWork>(`/me/works/${id}/submit`, body, key);
  }
  revise(id: string, body: WritingMutation, key: string) {
    return this.post<WritingWork>(`/me/works/${id}/revise`, body, key);
  }
  retry(id: string, sid: string, body: WritingMutation, key: string) {
    return this.post<WritingWork>(`/me/works/${id}/submissions/${sid}/retry`, body, key);
  }
  adminLessons(
    q = '',
    page = 0,
    level: string | null = null,
    type: string | null = null,
    state: string | null = null,
  ) {
    return this.get<WritingPage<AdminWritingTask>>('/admin/lessons', {
      q,
      page,
      size: 20,
      level,
      type,
      state,
    });
  }
  adminLesson(id: string) {
    return this.get<AdminWritingTask>(`/admin/lessons/${id}`);
  }
  saveDocument(
    id: string | null,
    expectedRevision: number,
    expectedDraftRevision: number,
    document: WritingDocument,
    key: string,
  ) {
    const body = { expectedRevision, expectedDraftRevision, document };
    return id
      ? this.http
          .put<
            ApiResponse<AdminWritingTask>
          >(`${this.root}/admin/lessons/${id}/draft`, body, { headers: new HttpHeaders({ 'Idempotency-Key': key }) })
          .pipe(map(unwrap))
      : this.post<AdminWritingTask>('/admin/lessons', body, key);
  }
  adminVersions(id: string) {
    return this.get<
      { id: string; version_number: number; state: string; published_at: string | null }[]
    >(`/admin/lessons/${id}/versions`);
  }
  operations() {
    return this.get<
      {
        state: string;
        usage_state: string;
        count: number;
        inputTokens: number | null;
        outputTokens: number | null;
      }[]
    >('/admin/operations/summary');
  }
  restart(lessonId: string, body: RestartBody, key: string) {
    return this.post<WritingWork>(`/lessons/${lessonId}/restart`, body, key);
  }
  adminAction(task: AdminWritingTask, action: string, reason: string, key: string) {
    return this.post<AdminWritingTask>(
      `/admin/lessons/${task.id}/${action}`,
      {
        expectedRevision: task.revision,
        reason,
        sourceSubmissionId: null,
        expectedEvaluationId: null,
      },
      key,
    );
  }
}
function unwrap<T>(response: ApiResponse<T>): T {
  if (!response.data) throw new Error('WRITING_EMPTY_RESPONSE');
  return response.data;
}
export function writingError(error: unknown): string {
  if (error instanceof HttpErrorResponse)
    return (
      error.headers.get('X-Domain-Code') ??
      error.error?.data?.errorCode ??
      (error.status === 0 ? 'WRITING_NETWORK_ERROR' : 'WRITING_REQUEST_FAILED')
    );
  return 'WRITING_REQUEST_FAILED';
}
