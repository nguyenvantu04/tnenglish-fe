import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { EMPTY, expand, map, reduce } from 'rxjs';
import { API_CONFIG } from '../../../core/config/api.config';
import { ApiResponse } from '../../../core/dto/api-response.dto';
import { PageResponse } from '../../../core/dto/page-response.dto';

export interface AdminTopic {
  id: number;
  name: string;
  nameEn: string | null;
  slug: string;
  description: string | null;
  active: boolean;
  version: number;
}
export interface TopicDraft {
  name: string;
  nameEn: string | null;
  description: string | null;
  expectedVersion: number;
}
export interface CollectionTopicAssignment {
  id: number;
  expectedVersion: number;
  topicIds: number[];
}
export interface LessonTopicAssignment {
  id: number;
  topicId: number | null;
  expectedVersion: number;
}
export interface TopicSyncStatus {
  enabled: boolean;
  projection: { revision: number; lastSuccess: string | null };
  lastError: string | null;
}
@Injectable({ providedIn: 'root' })
export class AdminTopicsApi {
  private readonly http = inject(HttpClient);
  private readonly root = API_CONFIG.baseUrl;
  list(keyword = '', page = 0, activeOnly = false, size = 20) {
    return this.http
      .get<ApiResponse<PageResponse<AdminTopic>>>(`${this.root}/admin/topics`, {
        params: new HttpParams()
          .set('keyword', keyword)
          .set('page', page)
          .set('size', size)
          .set('activeOnly', activeOnly),
      })
      .pipe(map(requireData));
  }
  all() {
    return this.list('', 0, false, 200).pipe(
      expand((page) => (page.hasNext ? this.list('', page.page + 1, false, 200) : EMPTY)),
      reduce((topics, page) => [...topics, ...page.items], [] as AdminTopic[]),
    );
  }
  create(draft: TopicDraft) {
    return this.http
      .post<ApiResponse<AdminTopic>>(`${this.root}/admin/topics`, draft)
      .pipe(map(requireData));
  }
  update(id: number, draft: TopicDraft) {
    return this.http
      .put<ApiResponse<AdminTopic>>(`${this.root}/admin/topics/${id}`, draft)
      .pipe(map(requireData));
  }
  status(topic: AdminTopic) {
    return this.http
      .put<ApiResponse<AdminTopic>>(`${this.root}/admin/topics/${topic.id}/status`, {
        active: !topic.active,
        expectedVersion: topic.version,
      })
      .pipe(map(requireData));
  }
  collection(id: number) {
    return this.http
      .get<
        ApiResponse<CollectionTopicAssignment>
      >(`${this.root}/vocabulary/admin/topics/collections/${id}`)
      .pipe(map(requireData));
  }
  saveCollection(current: CollectionTopicAssignment, topicIds: number[]) {
    return this.http
      .put<ApiResponse<CollectionTopicAssignment>>(
        `${this.root}/vocabulary/admin/topics/collections/${current.id}`,
        {
          expectedVersion: current.expectedVersion,
          topicIds,
        },
      )
      .pipe(map(requireData));
  }
  lesson(id: number) {
    return this.http
      .get<ApiResponse<LessonTopicAssignment>>(`${this.root}/admin/dictation-lessons/topics/${id}`)
      .pipe(map(requireData));
  }
  saveLesson(current: LessonTopicAssignment, topicId: number | null) {
    return this.http
      .put<ApiResponse<LessonTopicAssignment>>(
        `${this.root}/admin/dictation-lessons/topics/${current.id}`,
        {
          expectedVersion: current.expectedVersion,
          topicId,
        },
      )
      .pipe(map(requireData));
  }
  sync(module: 'vocabulary' | 'dictation', run = false) {
    const url =
      module === 'vocabulary'
        ? `${this.root}/vocabulary/admin/topics/sync`
        : `${this.root}/admin/dictation-lessons/topics/sync`;
    return (
      run
        ? this.http.post<ApiResponse<TopicSyncStatus>>(url, {})
        : this.http.get<ApiResponse<TopicSyncStatus>>(url)
    ).pipe(map(requireData));
  }
}

function requireData<T>(response: ApiResponse<T>): T {
  if (response.data == null) throw new Error('Missing response data');
  return response.data;
}
