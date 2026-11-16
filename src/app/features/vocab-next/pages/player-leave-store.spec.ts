import { Injector, signal } from '@angular/core';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { describe, expect, it, vi } from 'vitest';
import { API_CONFIG } from '../../../core/config/api.config';
import { SessionViewDto } from '../api/vocabulary-next.models';
import { SessionStudyStore } from '../session/session-study.store';
import { PlayerPage } from './player-page';

/** Real confirmLeave/abandonAndWait and store; presentation decisions only, not browser focus/router E2E. */
describe('Player leave with the real session store', () => {
  it('waits for the abandonment acknowledgement rather than resolving on dialog close', async () => {
    const { page, store, http, dialog, root } = setup();
    const confirmation = page.confirmLeave();
    let settled = false;
    void confirmation.then(() => {
      settled = true;
    });
    dialog.closeWith('leave');
    const abandon = http.expectOne(`${root}/abandon`);
    expect(abandon.request.body.expectedSessionRevision).toBe(3);
    expect(abandon.request.body.clientEventId).toMatch(/^[0-9a-f-]{36}$/);
    TestBed.tick();
    await Promise.resolve();
    expect(settled).toBe(false);
    expect(store.state().phase).toBe('SUBMITTING');
    abandon.flush(envelope(view({ status: 'ABANDONED', revision: 4, occurrenceId: null })));
    TestBed.tick();
    expect(await confirmation).toBe(true);
    expect(store.state().phase).toBe('ABANDONED');
    http.verify();
  });

  it('settles an open confirmation on destroy and cannot abandon through a stale decision', async () => {
    const { page, store, http, dialog, root } = setup();
    const confirmation = page.confirmLeave();
    expect(dialog.open).toBe(true);
    page.ngOnDestroy();
    expect(await confirmation).toBe(false);
    expect(dialog.open).toBe(false);
    expect(store.state().phase).toBe('IDLE');
    expect(store.state().pending).toBeNull();
    expect(store.state().snapshot).toBeNull();
    dialog.closeWith('leave');
    expect(await page.confirmLeave()).toBe(false);
    http.expectNone(`${root}/abandon`);
    http.verify();
  });

  it('settles false and cancels the client subscription when destroyed during real abandonment', async () => {
    const { page, store, http, dialog, root } = setup();
    const confirmation = page.confirmLeave();
    let result: boolean | undefined;
    void confirmation.then((allowed) => {
      result = allowed;
    });
    dialog.closeWith('leave');
    const abandon = http.expectOne(`${root}/abandon`);
    TestBed.tick();
    expect(store.state().phase).toBe('SUBMITTING');
    expect(abandon.cancelled).toBe(false);
    page.ngOnDestroy();
    expect(await confirmation).toBe(false);
    expect(abandon.cancelled).toBe(true);
    expect(store.state().phase).toBe('IDLE');
    expect(store.state().pending).toBeNull();
    expect(store.state().snapshot).toBeNull();
    TestBed.tick();
    // HttpTestingController rejects delivery to a cancelled subscription. This is
    // client isolation, not evidence that the server cancelled or rolled back.
    expect(() => abandon.flush(envelope(view({ status: 'ABANDONED', revision: 4 })))).toThrow(
      /cancelled/i,
    );
    store.bindUser('user-b');
    store.open('session-b');
    http
      .expectOne(root.replace('session-a', 'session-b'))
      .flush(envelope(view({ sessionId: 'session-b', revision: 9, prompt: 'replacement' })));
    TestBed.tick();
    await Promise.resolve();
    expect(result).toBe(false);
    expect(store.state().userId).toBe('user-b');
    expect(store.state().snapshot?.sessionId).toBe('session-b');
    expect(store.state().snapshot?.revision).toBe(9);
    dialog.closeWith('leave');
    expect(await page.confirmLeave()).toBe(false);
    http.expectNone((request) => request.method === 'POST');
    http.verify();
  });

  it('refuses navigation on an abandonment error and retains the unresolved command', async () => {
    const { page, store, http, dialog, root } = setup();
    const confirmation = page.confirmLeave();
    dialog.closeWith('leave');
    const abandon = http.expectOne(`${root}/abandon`);
    const eventId = abandon.request.body.clientEventId;
    TestBed.tick();
    abandon.flush({}, { status: 503, statusText: 'Unavailable' });
    TestBed.tick();
    expect(await confirmation).toBe(false);
    expect(store.state().pending?.clientEventId).toBe(eventId);
    expect(store.state().phase).toBe('DEPENDENCY');
    http.verify();
  });

  it('times out after five seconds without losing the pending event or treating a late acknowledgement as navigation', async () => {
    vi.useFakeTimers();
    try {
      const { page, store, http, dialog, root } = setup();
      const confirmation = page.confirmLeave();
      let result: boolean | undefined;
      void confirmation.then((allowed) => {
        result = allowed;
      });
      dialog.closeWith('leave');
      const abandon = http.expectOne(`${root}/abandon`);
      const eventId = abandon.request.body.clientEventId;
      TestBed.tick();
      await vi.advanceTimersByTimeAsync(4999);
      expect(result).toBeUndefined();
      await vi.advanceTimersByTimeAsync(1);
      expect(await confirmation).toBe(false);
      expect(store.state().pending?.clientEventId).toBe(eventId);
      expect(store.state().phase).toBe('SUBMITTING');
      expect(abandon.cancelled).toBe(false);
      // Timing out a UI wait is not a network cancellation or server rollback.
      const nextConfirmation = page.confirmLeave();
      expect(dialog.open).toBe(true);
      dialog.closeWith('stay');
      expect(await nextConfirmation).toBe(false);
      http.expectNone(`${root}/abandon`);
      abandon.flush(envelope(view({ status: 'ABANDONED', revision: 4, occurrenceId: null })));
      TestBed.tick();
      expect(store.state().phase).toBe('ABANDONED');
      expect(result).toBe(false);
      http.verify();
    } finally {
      vi.useRealTimers();
    }
  });

  it('does not report abandonment success when identity changes during the request', async () => {
    const { page, store, http, dialog, root } = setup();
    const confirmation = page.confirmLeave();
    dialog.closeWith('leave');
    const abandon = http.expectOne(`${root}/abandon`);
    TestBed.tick();
    store.bindUser('user-b');
    TestBed.tick();
    expect(await confirmation).toBe(false);
    expect(abandon.cancelled).toBe(true);
    expect(store.state().userId).toBe('user-b');
    expect(store.state().snapshot).toBeNull();
    http.verify();
  });

  it.each(['identity', 'session'] as const)(
    'does not abandon a replacement session when %s changes before dialog confirmation',
    async (boundary) => {
      const { page, store, http, dialog } = setup();
      const confirmation = page.confirmLeave();
      if (boundary === 'identity') store.bindUser('user-b');
      // Keep the same session URL for an account switch to exercise user isolation independently.
      const replacementId = boundary === 'identity' ? 'session-a' : 'session-b';
      const replacement = `${API_CONFIG.baseUrl}/vocabulary/me/sessions/${replacementId}`;
      store.open(replacementId);
      http.expectOne(replacement).flush(
        envelope(
          view({
            sessionId: replacementId,
            prompt: 'new-session',
            revision: 9,
          }),
        ),
      );
      dialog.closeWith('leave');
      const unexpected = http.match(`${replacement}/abandon`);
      // Drain unexpected writes before assertions so a red test cannot leak a pending promise.
      TestBed.tick();
      for (const request of unexpected) {
        request.flush(
          envelope(view({ sessionId: replacementId, status: 'ABANDONED', revision: 10 })),
        );
      }
      TestBed.tick();
      const allowed = await confirmation;
      http.verify();
      expect(unexpected).toHaveLength(0);
      expect(allowed).toBe(false);
      expect(store.state().snapshot?.sessionId).toBe(replacementId);
      expect(store.state().phase).toBe('QUESTION');
    },
  );

  it.each(['in-flight', 'lost-response'] as const)(
    'confirms leaving a %s write without issuing competing abandonment and resumes with GET',
    async (stage) => {
      const { page, store, http, dialog, root } = setup();
      store.reveal();
      const write = http.expectOne(`${root}/actions`);
      const eventId = write.request.body.clientEventId;
      if (stage === 'lost-response') write.error(new ProgressEvent('error'));
      const confirmation = page.confirmLeave();
      expect(dialog.open).toBe(true);
      dialog.closeWith('leave');
      expect(await confirmation).toBe(true);
      expect(store.state().pending?.clientEventId).toBe(eventId);
      http.expectNone(`${root}/abandon`);
      http.expectNone(`${root}/actions`);
      // Route destruction clears only client state; the server may already have committed.
      store.reset();
      if (stage === 'in-flight') expect(write.cancelled).toBe(true);
      store.bindUser('user-a');
      store.open('session-a');
      const resumed = view({ revision: 4, itemState: 'REVEALED', answer: 'meaning' });
      http.expectOne(root).flush(envelope(resumed));
      expect(store.state().snapshot).toEqual(resumed);
      expect(store.state().pending).toBeNull();
      expect(store.state().phase).toBe('REVEALED');
      http.verify();
    },
  );

  it('stays on cancel after a lost response and retains the original pending event', async () => {
    const { page, store, http, dialog, root } = setup();
    store.reveal();
    const write = http.expectOne(`${root}/actions`);
    const eventId = write.request.body.clientEventId;
    write.error(new ProgressEvent('error'));
    const confirmation = page.confirmLeave();
    expect(dialog.open).toBe(true);
    dialog.closeWith('stay');
    expect(await confirmation).toBe(false);
    expect(store.state().pending?.clientEventId).toBe(eventId);
    http.expectNone(`${root}/abandon`);
    http.verify();
  });

  it('uses the current acknowledged state if a write finishes while the dialog is open', async () => {
    const { page, store, http, dialog, root } = setup();
    store.reveal();
    const write = http.expectOne(`${root}/actions`);
    const confirmation = page.confirmLeave();
    write.flush(envelope(view({ revision: 4, itemState: 'REVEALED', answer: 'meaning' })));
    dialog.closeWith('leave');
    const unexpectedOrExpected = http.match(`${root}/abandon`);
    TestBed.tick();
    for (const request of unexpectedOrExpected) {
      expect(request.request.body.expectedSessionRevision).toBe(4);
      request.flush(envelope(view({ revision: 5, status: 'ABANDONED', occurrenceId: null })));
    }
    TestBed.tick();
    expect(await confirmation).toBe(true);
    expect(unexpectedOrExpected).toHaveLength(1);
    expect(store.state().phase).toBe('ABANDONED');
    http.verify();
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
  const store = TestBed.inject(SessionStudyStore);
  const http = TestBed.inject(HttpTestingController);
  const root = `${API_CONFIG.baseUrl}/vocabulary/me/sessions/session-a`;
  store.bindUser('user-a');
  store.open('session-a');
  http.expectOne(root).flush(envelope(view()));
  const page = Object.assign(Object.create(PlayerPage.prototype), {
    store,
    audio: { stop: vi.fn() },
    injector: TestBed.inject(Injector),
    leaveDialogOpen: signal(false),
    leavePromise: null,
    leaving: false,
  }) as PlayerPage;
  const dialog = {
    get open() {
      return page.leaveDialogOpen();
    },
    closeWith: (value: string) => page.decideLeave(value === 'leave'),
  };
  return { page, store, http, dialog, root };
}

function envelope(data: SessionViewDto) {
  return { message: 'ok', code: 200, data };
}

function view(overrides: Partial<SessionViewDto> = {}): SessionViewDto {
  return {
    sessionId: 'session-a',
    status: 'ACTIVE',
    revision: 3,
    intent: 'SRS',
    mode: 'FLASHCARD',
    source: 'WORD_SET',
    occurrenceId: 'occurrence-a',
    vocabularyId: 7,
    itemState: 'QUESTION',
    expectedProgressRevision: 2,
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
