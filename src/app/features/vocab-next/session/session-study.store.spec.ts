import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { describe, expect, it, vi } from 'vitest';
import { API_CONFIG } from '../../../core/config/api.config';
import { SessionViewDto } from '../api/vocabulary-next.models';
import { SessionStudyStore } from './session-study.store';

const sessionId = '11111111-1111-4111-8111-111111111111';
const otherId = '22222222-2222-4222-8222-222222222222';

describe('SessionStudyStore', () => {
  it('creates, resumes by GET, reveals, rates, and completes only after the queue is empty', () => {
    const { store, http, router } = setup();
    const navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    store.bindUser('user-a');
    store.create({
      source: 'WORD_SET',
      sourceId: 9,
      intent: 'SRS',
      mode: 'FLASHCARD',
      limit: 20,
      seed: 1,
    });
    const created = http.expectOne(`${API_CONFIG.baseUrl}/vocabulary/me/sessions`);
    const key = created.request.headers.get('Idempotency-Key');
    created.flush(envelope(view()));
    expect(navigate).toHaveBeenCalledWith(['/vocab', 'sessions', sessionId]);

    store.open(sessionId);
    http
      .expectOne(`${API_CONFIG.baseUrl}/vocabulary/me/sessions/${sessionId}`)
      .flush(envelope(view()));
    expect(store.state().phase).toBe('QUESTION');
    store.rate('GOOD');
    http.expectNone(`${API_CONFIG.baseUrl}/vocabulary/me/sessions/${sessionId}/actions`);

    store.reveal();
    const reveal = http.expectOne(
      `${API_CONFIG.baseUrl}/vocabulary/me/sessions/${sessionId}/actions`,
    );
    reveal.flush(envelope(view({ revision: 1, itemState: 'REVEALED', answer: 'apple' })));
    store.rate('GOOD');
    const rate = http.expectOne(
      `${API_CONFIG.baseUrl}/vocabulary/me/sessions/${sessionId}/actions`,
    );
    rate.flush(
      envelope(
        view({ revision: 2, occurrenceId: null, itemState: null, answer: null, prompt: null }),
      ),
    );
    expect(store.state().phase).toBe('READY_TO_COMPLETE');
    store.complete();
    http.expectOne(`${API_CONFIG.baseUrl}/vocabulary/me/sessions/${sessionId}/complete`).flush(
      envelope(
        view({
          status: 'COMPLETED',
          revision: 3,
          occurrenceId: null,
          prompt: null,
          answer: null,
        }),
      ),
    );
    expect(store.state().phase).toBe('COMPLETED');
    expect(key).toMatch(/^[0-9a-f-]{36}$/);
    http.verify();
  });

  it('retries the same create body and key, but a changed body gets a new key', () => {
    const { store, http } = setup();
    const body = {
      source: 'WORD_SET' as const,
      sourceId: 9,
      intent: 'SRS' as const,
      mode: 'FLASHCARD' as const,
      limit: 20,
      seed: 1,
    };
    store.create(body);
    const first = http.expectOne(`${API_CONFIG.baseUrl}/vocabulary/me/sessions`);
    store.create(body);
    expect(http.match(`${API_CONFIG.baseUrl}/vocabulary/me/sessions`)).toEqual([]);
    const key = first.request.headers.get('Idempotency-Key');
    first.flush(
      { message: 'down', code: 503 },
      { status: 503, statusText: 'down', headers: { 'X-Domain-Code': 'DEPENDENCY_UNAVAILABLE' } },
    );
    store.retry();
    const retry = http.expectOne(`${API_CONFIG.baseUrl}/vocabulary/me/sessions`);
    expect(retry.request.headers.get('Idempotency-Key')).toBe(key);
    retry.flush(
      { message: 'down', code: 503 },
      { status: 503, statusText: 'down', headers: { 'X-Domain-Code': 'DEPENDENCY_UNAVAILABLE' } },
    );
    store.create({ ...body, seed: 2 });
    const changed = http.expectOne(`${API_CONFIG.baseUrl}/vocabulary/me/sessions`);
    expect(changed.request.headers.get('Idempotency-Key')).not.toBe(key);
    changed.flush(envelope(view()));
    http.verify();
  });

  it('blocks a second create and a second retry, then reconciles an old receipt with GET', () => {
    const { store, http } = setup();
    store.open(sessionId);
    http
      .expectOne(`${API_CONFIG.baseUrl}/vocabulary/me/sessions/${sessionId}`)
      .flush(envelope(view({ itemState: 'REVEALED', answer: 'apple' })));
    store.reveal();
    http.expectNone(`${API_CONFIG.baseUrl}/vocabulary/me/sessions/${sessionId}/actions`);
    store.rate('GOOD');
    const rate = http.expectOne(
      `${API_CONFIG.baseUrl}/vocabulary/me/sessions/${sessionId}/actions`,
    );
    const firstEventId = rate.request.body.clientEventId;
    rate.flush(
      { message: 'down', code: 503 },
      { status: 503, statusText: 'down', headers: { 'X-Domain-Code': 'WRITES_DISABLED' } },
    );
    expect(store.state().phase).toBe('MAINTENANCE');
    expect(store.state().pending?.clientEventId).toBeTruthy();
    store.retry();
    store.retry();
    const retried = http.expectOne(
      `${API_CONFIG.baseUrl}/vocabulary/me/sessions/${sessionId}/actions`,
    );
    retried.flush(envelope(view({ revision: 1, itemState: 'REVEALED' })));
    http
      .expectOne(`${API_CONFIG.baseUrl}/vocabulary/me/sessions/${sessionId}`)
      .flush(envelope(view({ revision: 4, itemState: 'QUESTION', answer: null })));
    expect(store.state().snapshot?.revision).toBe(4);
    expect(store.state().pending).toBeNull();
    expect(retried.request.body.clientEventId).toBe(firstEventId);
    expect(retried.request.body.rating).toBe('GOOD');
    http.verify();
  });

  it('ignores a late GET from the previous session and clears plaintext on 401 and 403', () => {
    const { store, http } = setup();
    store.bindUser('user-a');
    store.open(sessionId);
    const stale = http.expectOne(`${API_CONFIG.baseUrl}/vocabulary/me/sessions/${sessionId}`);
    store.bindUser('user-b');
    expect(stale.cancelled).toBe(true);
    store.open(otherId);
    http
      .expectOne(`${API_CONFIG.baseUrl}/vocabulary/me/sessions/${otherId}`)
      .flush(
        envelope(
          view({ sessionId: otherId, prompt: 'secret', answer: 'secret', itemState: 'REVEALED' }),
        ),
      );
    expect(store.state().snapshot?.prompt).toBe('secret');
    store.open(otherId);
    http
      .expectOne(`${API_CONFIG.baseUrl}/vocabulary/me/sessions/${otherId}`)
      .flush(
        { message: 'no', code: 401 },
        { status: 401, statusText: 'unauthorized', headers: { 'X-Domain-Code': 'AUTH_REQUIRED' } },
      );
    expect(store.state().phase).toBe('UNAUTHORIZED');
    expect(store.state().snapshot).toBeNull();
    store.open(otherId);
    http.expectOne(`${API_CONFIG.baseUrl}/vocabulary/me/sessions/${otherId}`).flush(
      { message: 'no', code: 403 },
      {
        status: 403,
        statusText: 'forbidden',
        headers: { 'X-Domain-Code': 'ACCOUNT_DEACTIVATED' },
      },
    );
    expect(store.state().phase).toBe('ACCOUNT_BLOCKED');
    expect(store.state().snapshot).toBeNull();
    http.verify();
  });

  it('retries an initial GET and reloads a conflict without reusing a write', () => {
    const { store, http } = setup();
    store.open(sessionId);
    http
      .expectOne(`${API_CONFIG.baseUrl}/vocabulary/me/sessions/${sessionId}`)
      .flush(
        { message: 'down', code: 503 },
        { status: 503, statusText: 'down', headers: { 'X-Domain-Code': 'DEPENDENCY_UNAVAILABLE' } },
      );
    expect(store.state().phase).toBe('DEPENDENCY');
    store.retry();
    http
      .expectOne(`${API_CONFIG.baseUrl}/vocabulary/me/sessions/${sessionId}`)
      .flush(envelope(view({ itemState: 'REVEALED', revision: 2 })));
    store.rate('GOOD');
    http
      .expectOne(`${API_CONFIG.baseUrl}/vocabulary/me/sessions/${sessionId}/actions`)
      .flush(
        { message: 'conflict', code: 409 },
        { status: 409, statusText: 'conflict', headers: { 'X-Domain-Code': 'REVISION_CONFLICT' } },
      );
    expect(store.state().phase).toBe('CONFLICT');
    store.reload();
    http
      .expectOne(`${API_CONFIG.baseUrl}/vocabulary/me/sessions/${sessionId}`)
      .flush(envelope(view({ revision: 5, itemState: 'QUESTION' })));
    expect(store.state().phase).toBe('QUESTION');
    expect(store.state().pending).toBeNull();
    http.verify();
  });

  it('sends check action with typed text and reveals outcome', () => {
    const { store, http } = setup();
    store.open(sessionId);
    http
      .expectOne(`${API_CONFIG.baseUrl}/vocabulary/me/sessions/${sessionId}`)
      .flush(envelope(view({ itemMode: 'TYPING', prompt: 'qua tao', itemState: 'QUESTION' })));
    store.check('apple');
    const req = http.expectOne(`${API_CONFIG.baseUrl}/vocabulary/me/sessions/${sessionId}/actions`);
    expect(req.request.body.action).toBe('CHECK');
    expect(req.request.body.text).toBe('apple');
    req.flush(
      envelope(
        view({
          itemMode: 'TYPING',
          itemState: 'REVEALED',
          checkOutcome: 'CORRECT',
          userAnswer: 'apple',
          answer: 'apple',
          revision: 1,
        }),
      ),
    );
    expect(store.state().phase).toBe('REVEALED');
    expect(store.state().snapshot?.checkOutcome).toBe('CORRECT');
    expect(store.state().snapshot?.userAnswer).toBe('apple');
    http.verify();
  });

  it.each(['REVEAL', 'RATE', 'ABANDON'] as const)(
    'preserves the pending %s command after a lost response and reconciles its retry',
    (kind) => {
      const { store, http } = setup();
      const root = `${API_CONFIG.baseUrl}/vocabulary/me/sessions/${sessionId}`;
      store.bindUser('user-a');
      store.open(sessionId);
      http.expectOne(root).flush(
        envelope(
          view({
            revision: 7,
            expectedProgressRevision: 4,
            itemState: kind === 'RATE' ? 'REVEALED' : 'QUESTION',
          }),
        ),
      );
      if (kind === 'REVEAL') store.reveal();
      else if (kind === 'RATE') store.rate('GOOD');
      else store.abandon();
      const endpoint = kind === 'ABANDON' ? `${root}/abandon` : `${root}/actions`;
      const first = http.expectOne(endpoint);
      const body = first.request.body;
      expect(body.expectedSessionRevision).toBe(7);
      if (kind !== 'ABANDON') {
        expect(body.expectedProgressRevision).toBe(4);
        expect(body.action).toBe(kind);
      }
      expect(store.state().phase).toBe('SUBMITTING');
      // A competing leave command cannot replace an unresolved write.
      store.abandon();
      store.retry();
      http.expectNone(endpoint);
      http.expectNone(`${root}/abandon`);
      first.error(new ProgressEvent('error'));
      expect(store.state().phase).toBe('DEPENDENCY');
      expect(store.state().domainCode).toBe('DEPENDENCY_UNAVAILABLE');
      expect(store.state().pending?.clientEventId).toBe(body.clientEventId);
      store.abandon();
      http.expectNone(`${root}/abandon`);
      store.retry();
      store.retry();
      const retry = http.expectOne(endpoint);
      expect(retry.request.body).toEqual(body);
      retry.flush(envelope(view({ revision: 8 })));
      // A receipt alone is not authoritative current state after a retry.
      expect(store.state().phase).toBe('SUBMITTING');
      const latest =
        kind === 'ABANDON'
          ? view({ revision: 10, status: 'ABANDONED', occurrenceId: null, prompt: null })
          : kind === 'RATE'
            ? view({ revision: 10, itemState: 'QUESTION', answer: null })
            : view({ revision: 10, itemState: 'REVEALED', answer: 'apple' });
      http.expectOne(root).flush(envelope(latest));
      expect(store.state().snapshot).toEqual(latest);
      expect(store.state().pending).toBeNull();
      expect(store.state().phase).toBe(
        kind === 'ABANDON' ? 'ABANDONED' : kind === 'RATE' ? 'QUESTION' : 'REVEALED',
      );
      http.verify();
    },
  );

  describe.each(['REVEAL', 'RATE', 'ABANDON'] as const)('pending %s isolation', (kind) => {
    it.each(['reset', 'identity', 'session'] as const)(
      'cancels the client request on %s without sending another command',
      (boundary) => {
        const { store, http } = setup();
        const root = `${API_CONFIG.baseUrl}/vocabulary/me/sessions/${sessionId}`;
        store.bindUser('user-a');
        store.open(sessionId);
        http.expectOne(root).flush(
          envelope(
            view({
              itemState: kind === 'RATE' ? 'REVEALED' : 'QUESTION',
              answer: kind === 'RATE' ? 'private-a' : null,
            }),
          ),
        );
        if (kind === 'REVEAL') store.reveal();
        else if (kind === 'RATE') store.rate('GOOD');
        else store.abandon();
        const pending = http.expectOne(kind === 'ABANDON' ? `${root}/abandon` : `${root}/actions`);
        if (boundary === 'reset') store.reset();
        else if (boundary === 'identity') store.bindUser('user-b');
        else store.open(otherId);
        expect(pending.cancelled).toBe(true);
        // HttpTestingController cancellation proves client isolation, not server rollback.
        expect(store.state().snapshot).toBeNull();
        expect(store.state().pending).toBeNull();
        expect(store.state().phase).toBe('IDLE');
        if (boundary === 'identity') expect(store.state().userId).toBe('user-b');
        if (boundary === 'reset') expect(store.state().userId).toBeNull();
        if (boundary === 'session') {
          http
            .expectOne(`${API_CONFIG.baseUrl}/vocabulary/me/sessions/${otherId}`)
            .flush(envelope(view({ sessionId: otherId, prompt: 'public-b' })));
          expect(store.state().snapshot?.sessionId).toBe(otherId);
          expect(store.state().snapshot?.answer).toBeNull();
        }
        http.expectNone(`${root}/abandon`);
        http.expectNone(`${root}/actions`);
        http.verify();
      },
    );
  });
});

function setup() {
  TestBed.configureTestingModule({
    providers: [
      SessionStudyStore,
      provideHttpClient(),
      provideHttpClientTesting(),
      provideRouter([]),
    ],
  });
  const router = TestBed.inject(Router);
  vi.spyOn(router, 'navigate').mockResolvedValue(true);
  return {
    store: TestBed.inject(SessionStudyStore),
    http: TestBed.inject(HttpTestingController),
    router,
  };
}

function envelope(data: SessionViewDto) {
  return { message: 'ok', code: 200, data };
}

function view(overrides: Partial<SessionViewDto> = {}): SessionViewDto {
  return {
    sessionId,
    status: 'ACTIVE',
    revision: 0,
    intent: 'SRS',
    mode: 'FLASHCARD',
    source: 'WORD_SET',
    occurrenceId: '33333333-3333-4333-8333-333333333333',
    vocabularyId: 7,
    itemState: 'QUESTION',
    expectedProgressRevision: 0,
    prompt: 'prompt',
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
    itemMode: null,
    clozePrompt: null,
    checkOutcome: null,
    userAnswer: null,
    ...overrides,
  };
}
