import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { API_CONFIG } from '../../../core/config/api.config';
import { VocabularyNextApi } from './vocabulary-next.api';

describe('VocabularyNextApi', () => {
  it('posts create to the gateway with a stable idempotency key and retries the same key', () => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    const api = TestBed.inject(VocabularyNextApi);
    const http = TestBed.inject(HttpTestingController);
    const body = {
      source: 'WORD_SET' as const,
      sourceId: 9,
      intent: 'SRS' as const,
      mode: 'FLASHCARD' as const,
      limit: 20,
      seed: 1,
    };
    api.createSession(body, 'key-1').subscribe();
    const first = http.expectOne(`${API_CONFIG.baseUrl}/vocabulary/me/sessions`);
    expect(first.request.headers.get('Idempotency-Key')).toBe('key-1');
    expect(first.request.url).not.toContain('8085');
    first.flush({ message: 'ok', code: 200, data: sessionView() });
    api.createSession(body, 'key-1').subscribe();
    const retry = http.expectOne(`${API_CONFIG.baseUrl}/vocabulary/me/sessions`);
    expect(retry.request.headers.get('Idempotency-Key')).toBe('key-1');
    retry.flush({ message: 'ok', code: 200, data: sessionView() });
    http.verify();
  });

  it('keeps the same client event id on an action retry', () => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    const api = TestBed.inject(VocabularyNextApi);
    const http = TestBed.inject(HttpTestingController);
    const action = {
      clientEventId: 'evt-9',
      occurrenceId: 'occ-1',
      expectedSessionRevision: 1,
      expectedProgressRevision: 0,
      action: 'REVEAL' as const,
      rating: null,
    };
    api.action('session-1', action).subscribe({ error: () => undefined });
    const failed = http.expectOne(`${API_CONFIG.baseUrl}/vocabulary/me/sessions/session-1/actions`);
    failed.flush(
      { message: 'down', code: 503 },
      {
        status: 503,
        statusText: 'Service Unavailable',
        headers: { 'X-Domain-Code': 'WRITES_DISABLED' },
      },
    );
    api.action('session-1', action).subscribe();
    const retried = http.expectOne(
      `${API_CONFIG.baseUrl}/vocabulary/me/sessions/session-1/actions`,
    );
    expect(retried.request.body.clientEventId).toBe('evt-9');
    retried.flush({ message: 'ok', code: 200, data: sessionView() });
    http.verify();
  });
});

function sessionView() {
  return {
    sessionId: 'session-1',
    status: 'ACTIVE',
    revision: 0,
    intent: 'SRS',
    mode: 'FLASHCARD',
    source: 'WORD_SET',
    occurrenceId: 'occ-1',
    vocabularyId: 7,
    itemState: 'QUESTION',
    expectedProgressRevision: 0,
    prompt: 'apple',
    ipa: null,
    answer: null,
    example: null,
    imageUrl: null,
    audioUrl: null,
    ratingPreviews: [],
    uniqueTotal: 1,
    uniqueCompleted: 0,
    reinforcementCount: 0,
    againRequeued: false,
    againPolicy: 'PROVISIONAL_MAX_3_UNRESOLVED_PARITY',
    scheduleImpact: 'SRS',
    expiresAt: '2026-11-02T03:00:00Z',
    summary: '0/1;reinforcement=0',
    previewAsOf: null,
    asOf: '2026-11-01T03:00:00Z',
  };
}
