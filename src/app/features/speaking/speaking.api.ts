import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map, timeout } from 'rxjs';
import { API_CONFIG } from '../../core/config/api.config';
import { ClientEvent, RealtimeGrant, SpeakingOptions, SpeakingReport, SpeakingScenario, SpeakingSession, SpeakingTurn } from './speaking.models';

interface Envelope<T> { data: T }

@Injectable({ providedIn: 'root' })
export class SpeakingApi {
  private readonly http = inject(HttpClient);
  private readonly root = `${API_CONFIG.baseUrl}/speaking`;

  options(): Observable<SpeakingOptions> { return this.get('/options'); }
  scenarios(level = ''): Observable<SpeakingScenario[]> { return this.get(`/scenarios${level ? `?level=${level}` : ''}`); }
  scenario(id: string): Observable<SpeakingScenario> { return this.get(`/scenarios/${id}`); }
  history(page = 0): Observable<{ items: SpeakingSession[]; total: number }> { return this.get(`/sessions?page=${page}`); }
  session(id: string): Observable<SpeakingSession> { return this.get(`/sessions/${id}`); }
  conversation(id: string): Observable<{ turns: SpeakingTurn[]; conversationVersion: number; completeness: string }> {
    return this.get(`/sessions/${id}/conversation`);
  }
  report(id: string): Observable<SpeakingReport> { return this.get(`/sessions/${id}/report`); }
  retryReport(id: string): Observable<SpeakingReport> { return this.http.post<Envelope<SpeakingReport>>(`${this.root}/sessions/${id}/report/retry`, {}).pipe(map((item) => item.data)); }
  create(body: unknown, key: string): Observable<SpeakingSession> {
    return this.http.post<Envelope<SpeakingSession>>(`${this.root}/sessions`, body, { headers: new HttpHeaders({ 'Idempotency-Key': key }) }).pipe(map((item) => item.data));
  }
  start(id: string): Observable<SpeakingSession> { return this.http.post<Envelope<SpeakingSession>>(`${this.root}/sessions/${id}/start`, {}).pipe(map((item) => item.data)); }
  grant(id: string): Observable<RealtimeGrant> { return this.http.post<Envelope<RealtimeGrant>>(`${this.root}/sessions/${id}/realtime/grants`, {}).pipe(timeout(15000), map((item) => item.data)); }
  resume(id: string, connectionId: string): Observable<RealtimeGrant> {
    return this.http.post<Envelope<RealtimeGrant>>(`${this.root}/sessions/${id}/realtime/connections/${connectionId}/resume`, {}).pipe(timeout(15000), map((item) => item.data));
  }
  events(id: string, connectionId: string, events: ClientEvent[]): Observable<{ accepted: string[]; duplicate: string[] }> {
    return this.http.post<Envelope<{ accepted: string[]; duplicate: string[] }>>(`${this.root}/sessions/${id}/realtime/connections/${connectionId}/events`, { events }).pipe(timeout(4000), map((item) => item.data));
  }
  heartbeat(id: string, connectionId: string): Observable<unknown> {
    return this.http.post(`${this.root}/sessions/${id}/realtime/connections/${connectionId}/heartbeat`, {}).pipe(timeout(5000));
  }
  fallback(id: string): Observable<SpeakingSession> { return this.http.post<Envelope<SpeakingSession>>(`${this.root}/sessions/${id}/fallback`, {}).pipe(timeout(15000), map((item) => item.data)); }
  answer(id: string, body: unknown, key: string): Observable<{ assistantText: string; assistantTurnId?: string; conversationVersion: number; failed?: boolean }> {
    return this.http.post<Envelope<{ assistantText: string; assistantTurnId?: string; conversationVersion: number; failed?: boolean }>>(`${this.root}/sessions/${id}/answers`, body, { headers: new HttpHeaders({ 'Idempotency-Key': key }) }).pipe(map((item) => item.data));
  }
  correct(id: string, turnId: string, text: string): Observable<unknown> {
    return this.http.post(`${this.root}/sessions/${id}/turns/${turnId}/correction`, { text });
  }
  transcribe(id: string, audio: Blob): Observable<{ text: string; contentHash: string }> {
    const body = new FormData();
    body.set('audio', audio, 'turn.webm');
    return this.http.post<Envelope<{ text: string; contentHash: string }>>(`${this.root}/sessions/${id}/transcriptions`, body).pipe(map((item) => item.data));
  }
  finish(id: string, syncIncomplete = false): Observable<SpeakingSession> {
    return this.http.post<Envelope<SpeakingSession>>(`${this.root}/sessions/${id}/finish`, { reason: syncIncomplete ? 'SYNC_INCOMPLETE' : 'USER', syncIncomplete }).pipe(map((item) => item.data));
  }
  cancel(id: string): Observable<SpeakingSession> { return this.http.post<Envelope<SpeakingSession>>(`${this.root}/sessions/${id}/cancel`, {}).pipe(map((item) => item.data)); }
  remove(id: string): Observable<void> { return this.http.delete<void>(`${this.root}/sessions/${id}`); }
  turnAudio(id: string, turnId: string): Observable<Blob> { return this.http.post(`${this.root}/sessions/${id}/turns/${turnId}/audio`, {}, { responseType: 'blob' }); }
  private get<T>(path: string): Observable<T> { return this.http.get<Envelope<T>>(`${this.root}${path}`).pipe(map((item) => item.data)); }
}
