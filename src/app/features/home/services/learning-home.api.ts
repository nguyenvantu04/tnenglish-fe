import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { map, Observable } from 'rxjs';
import { API_CONFIG } from '../../../core/config/api.config';

export interface LearningWeek {
  timezone: string;
  from: string;
  to: string;
  activeSeconds: number;
  studyDays: number;
  days: { date: string; activeSeconds: number }[];
}
export interface HomeLesson {
  id: number;
  title: string;
  thumbnailUrl: string | null;
  level: string | null;
  sentenceCount: number;
  durationSeconds: number;
}
export interface DictationResume {
  lesson: HomeLesson;
  completed: number;
  sentenceId: number;
  practicedAt: string;
}
export interface VocabularyHome {
  dueToday: number;
  wordsLearned: number;
  dueTimezone: string;
  dueBefore: string;
  resume: {
    sessionId: string;
    title: string | null;
    completed: number;
    total: number;
    mode: string;
    updatedAt: string;
  } | null;
}
export interface HomeCollection {
  id: number;
  name: string;
  slug: string;
  thumbnailUrl: string | null;
  level: string | null;
  totalWords: number;
  wordSetCount: number;
}

@Injectable({ providedIn: 'root' })
export class LearningHomeApi {
  private readonly http = inject(HttpClient);
  get<T>(path: string, nullable = false): Observable<T> {
    return this.http
      .get<{ data: T; code: number }>(`${API_CONFIG.baseUrl}${path}`, { withCredentials: true })
      .pipe(
        map((envelope) => {
          if (!envelope || envelope.code !== 200 || (!nullable && !Object.hasOwn(envelope, 'data')))
            throw new Error('Missing home response');
          return (envelope.data ?? null) as T;
        }),
      );
  }
  week() {
    return this.get<LearningWeek>('/me/learning-activity/week');
  }
  vocabulary() {
    return this.get<VocabularyHome>('/vocabulary/me/home');
  }
  resume() {
    return this.get<DictationResume | null>('/dictation-lessons/home/resume', true);
  }
  lessons() {
    return this.get<HomeLesson[]>('/dictation-lessons/home/lessons');
  }
  collections() {
    return this.get<HomeCollection[]>('/vocabulary/me/home/collections');
  }
}
