import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map, timeout } from 'rxjs';
import { API_CONFIG } from '../../core/config/api.config';
import {
  ClientEvent,
  RealtimeGrant,
  SpeakingObjectiveProgress,
  SpeakingOptions,
  SpeakingReport,
  SpeakingScenario,
  SpeakingSession,
  SpeakingTurn,
} from './speaking.models';

interface Envelope<T> {
  data: T;
}

@Injectable({ providedIn: 'root' })
export class SpeakingApi {
  private readonly http = inject(HttpClient);
  private readonly root = `${API_CONFIG.baseUrl}/speaking`;

  options(): Observable<SpeakingOptions> {
    return this.get('/options');
  }
  voicePreview(voiceName: string): Observable<Blob> {
    return this.http
      .get(`${this.root}/voices/${encodeURIComponent(voiceName)}/preview`, { responseType: 'blob' })
      .pipe(timeout(15000));
  }
  categories(): Observable<Array<{ id: number; name: string; nameEn: string }>> {
    return this.get('/categories');
  }
  scenarios(level = ''): Observable<SpeakingScenario[]> {
    return this.get(`/scenarios${level ? `?level=${level}` : ''}`);
  }
  scenariosPage(
    page: number,
    filters: Record<string, string>,
    size = 12,
  ): Observable<{ items: SpeakingScenario[]; total: number }> {
    const query = new URLSearchParams({ page: String(page), size: String(size) });
    for (const [key, value] of Object.entries(filters)) if (value) query.set(key, value);
    return this.get(`/scenarios?${query}`);
  }
  scenario(id: string): Observable<SpeakingScenario> {
    return this.get(`/scenarios/${id}`);
  }
  history(
    page = 0,
    filters: Record<string, string> = {},
    size = 20,
  ): Observable<{ items: SpeakingSession[]; total: number }> {
    const query = new URLSearchParams({ page: String(page), size: String(size) });
    for (const [key, value] of Object.entries(filters)) if (value) query.set(key, value);
    return this.get(`/sessions?${query}`);
  }
  nextQuestion(id: string, currentQuestionId: string): Observable<SpeakingSession> {
    return this.http
      .post<
        Envelope<SpeakingSession>
      >(`${this.root}/sessions/${id}/next-question`, { currentQuestionId })
      .pipe(map((item) => item.data));
  }
  session(id: string): Observable<SpeakingSession> {
    return this.get(`/sessions/${id}`);
  }
  conversation(id: string): Observable<{
    turns: SpeakingTurn[];
    conversationVersion: number;
    completeness: string;
    objectiveProgress?: SpeakingObjectiveProgress;
  }> {
    return this.get(`/sessions/${id}/conversation`);
  }
  report(id: string): Observable<SpeakingReport> {
    return this.get(`/sessions/${id}/report`);
  }
  retryReport(id: string): Observable<SpeakingReport> {
    return this.http
      .post<Envelope<SpeakingReport>>(`${this.root}/sessions/${id}/report/retry`, {})
      .pipe(map((item) => item.data));
  }
  create(body: unknown, key: string): Observable<SpeakingSession> {
    return this.http
      .post<
        Envelope<SpeakingSession>
      >(`${this.root}/sessions`, body, { headers: new HttpHeaders({ 'Idempotency-Key': key }) })
      .pipe(map((item) => item.data));
  }
  start(id: string): Observable<SpeakingSession> {
    return this.http
      .post<Envelope<SpeakingSession>>(`${this.root}/sessions/${id}/start`, {})
      .pipe(map((item) => item.data));
  }
  grant(id: string): Observable<RealtimeGrant> {
    return this.http
      .post<Envelope<RealtimeGrant>>(`${this.root}/sessions/${id}/realtime/grants`, {})
      .pipe(
        timeout(15000),
        map((item) => item.data),
      );
  }
  reconnect(id: string, connectionId: string): Observable<RealtimeGrant> {
    return this.http
      .post<
        Envelope<RealtimeGrant>
      >(`${this.root}/sessions/${id}/realtime/connections/${connectionId}/reconnect`, {})
      .pipe(
        timeout(15000),
        map((item) => item.data),
      );
  }
  resume(id: string, connectionId: string): Observable<RealtimeGrant> {
    return this.http
      .post<
        Envelope<RealtimeGrant>
      >(`${this.root}/sessions/${id}/realtime/connections/${connectionId}/resume`, {})
      .pipe(
        timeout(15000),
        map((item) => item.data),
      );
  }
  events(
    id: string,
    connectionId: string,
    events: ClientEvent[],
  ): Observable<{ accepted: string[]; duplicate: string[] }> {
    return this.http
      .post<
        Envelope<{ accepted: string[]; duplicate: string[] }>
      >(`${this.root}/sessions/${id}/realtime/connections/${connectionId}/events`, { events })
      .pipe(
        timeout(4000),
        map((item) => item.data),
      );
  }
  heartbeat(id: string, connectionId: string): Observable<unknown> {
    return this.http
      .post(`${this.root}/sessions/${id}/realtime/connections/${connectionId}/heartbeat`, {})
      .pipe(timeout(5000));
  }
  fallback(id: string): Observable<SpeakingSession> {
    return this.http
      .post<Envelope<SpeakingSession>>(`${this.root}/sessions/${id}/fallback`, {})
      .pipe(
        timeout(15000),
        map((item) => item.data),
      );
  }
  returnToRealtime(id: string): Observable<SpeakingSession> {
    return this.http
      .post<Envelope<SpeakingSession>>(`${this.root}/sessions/${id}/realtime/return`, {})
      .pipe(
        timeout(15000),
        map((item) => item.data),
      );
  }
  answer(
    id: string,
    body: unknown,
    key: string,
  ): Observable<{
    assistantText: string;
    assistantTurnId?: string;
    conversationVersion: number;
    failed?: boolean;
  }> {
    return this.http
      .post<
        Envelope<{
          assistantText: string;
          assistantTurnId?: string;
          conversationVersion: number;
          failed?: boolean;
        }>
      >(`${this.root}/sessions/${id}/answers`, body, {
        headers: new HttpHeaders({ 'Idempotency-Key': key }),
      })
      .pipe(map((item) => item.data));
  }
  correct(id: string, turnId: string, text: string): Observable<unknown> {
    return this.http.post(`${this.root}/sessions/${id}/turns/${turnId}/correction`, { text });
  }
  transcribe(
    id: string,
    audio: Blob,
    key: string,
  ): Observable<{ transcriptionId: string; text: string; contentHash: string }> {
    const body = new FormData();
    body.set('audio', audio, 'turn.webm');
    return this.http
      .post<
        Envelope<{ transcriptionId: string; text: string; contentHash: string }>
      >(`${this.root}/sessions/${id}/transcriptions`, body, { headers: new HttpHeaders({ 'Idempotency-Key': key }) })
      .pipe(
        timeout(35000),
        map((item) => item.data),
      );
  }
  hint(id: string): Observable<{ objective: string; phrase: string; remaining: number }> {
    return this.http
      .post<
        Envelope<{ objective: string; phrase: string; remaining: number }>
      >(`${this.root}/sessions/${id}/hint`, {})
      .pipe(map((item) => item.data));
  }
  finish(
    id: string,
    syncIncomplete = false,
    objectivesConfirmed = false,
  ): Observable<SpeakingSession> {
    return this.http
      .post<
        Envelope<SpeakingSession>
      >(`${this.root}/sessions/${id}/finish`, { reason: objectivesConfirmed ? 'OBJECTIVES_CONFIRMED' : 'USER', syncIncomplete })
      .pipe(map((item) => item.data));
  }
  cancel(id: string): Observable<SpeakingSession> {
    return this.http
      .post<Envelope<SpeakingSession>>(`${this.root}/sessions/${id}/cancel`, {})
      .pipe(map((item) => item.data));
  }
  remove(id: string): Observable<void> {
    return this.http.delete<void>(`${this.root}/sessions/${id}`);
  }
  turnAudio(id: string, turnId: string): Observable<Blob> {
    return this.http.post(
      `${this.root}/sessions/${id}/turns/${turnId}/audio`,
      {},
      { responseType: 'blob' },
    );
  }
  private get<T>(path: string): Observable<T> {
    return this.http.get<Envelope<T>>(`${this.root}${path}`).pipe(map((item) => item.data));
  }
}
