import { Component, signal } from '@angular/core';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { provideTransloco, TranslocoLoader } from '@jsverse/transloco';
import { of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { API_CONFIG } from '../../../core/config/api.config';
import { SessionViewDto } from '../api/vocabulary-next.models';
import { StudyAudio } from '../audio/study-audio';
import { StudyIdentity } from '../auth/study-identity';
import { SessionStudyStore } from '../session/session-study.store';
import { VOCAB_NEXT_ROUTES } from '../vocab-next.routes';
import { PlayerPage } from './player-page';

@Component({ standalone: true, template: '<p>Vocabulary home</p>' })
class Destination {}

class Loader implements TranslocoLoader {
  getTranslation() {
    return of({ vocabNext: {
      common: { back: 'Back' }, errors: {},
      progress: { label: 'Progress' },
      player: {
        phase: {}, ratings: {}, leaveConfirm: 'Leave session?',
        leaveWriteWarning: 'The server may still save pending actions. Leaving does not undo them.',
        leaveNo: 'Stay', leaveYes: 'Leave', leave: 'Leave session',
      },
    } });
  }
}

/** Actual Router/production route guard, player, PrimeNG and store; HTTP and identity are test doubles. */
describe('Player route leave integration', () => {
  it.each(['stay', 'escape'] as const)('keeps the player route after %s and sends no abandonment', async (decision) => {
    const { harness, router, page, http, root } = await setup();
    const navigation = router.navigateByUrl('/vocab');
    await showDialog(harness, page);
    if (decision === 'stay') {
      decisionButton(harness, 'stay').click();
    } else {
      document.dispatchEvent(new KeyboardEvent('keydown', {
        key: 'Escape', bubbles: true, cancelable: true,
      }));
    }
    expect(await navigation).toBe(false);
    harness.detectChanges();
    expect(router.url).toBe('/vocab/sessions/session-a');
    expect(harness.routeDebugElement?.componentInstance).toBe(page);
    expect(page.leaveDialogOpen()).toBe(false);
    expect(page.store.state().phase).toBe('QUESTION');
    http.expectNone(`${root}/abandon`);
    http.verify();
  });

  it('holds actual navigation until the abandonment receipt then destroys the player', async () => {
    const { harness, router, page, http, root } = await setup();
    const navigation = router.navigateByUrl('/vocab');
    let resolved: boolean | undefined;
    void navigation.then((allowed) => { resolved = allowed; });
    await showDialog(harness, page);
    decisionButton(harness, 'leave').click();
    TestBed.tick();
    const abandon = http.expectOne(`${root}/abandon`);
    expect(abandon.request.body.expectedSessionRevision).toBe(3);
    expect(abandon.request.body.clientEventId).toMatch(/^[0-9a-f-]{36}$/);
    expect(router.url).toBe('/vocab/sessions/session-a');
    expect(resolved).toBeUndefined();
    expect(page.store.state().phase).toBe('SUBMITTING');
    abandon.flush(envelope(view({ status: 'ABANDONED', revision: 4, occurrenceId: null })));
    TestBed.tick();
    expect(await navigation).toBe(true);
    harness.detectChanges();
    expect(router.url).toBe('/vocab');
    expect(harness.routeDebugElement?.componentInstance).toBeInstanceOf(Destination);
    expect(page.store.state().phase).toBe('IDLE');
    expect(await page.confirmLeave()).toBe(false);
    http.verify();
  });

  it('rejects navigation on abandonment failure and retains the pending event for a later decision', async () => {
    const { harness, router, page, http, root } = await setup();
    const navigation = router.navigateByUrl('/vocab');
    await showDialog(harness, page);
    decisionButton(harness, 'leave').click();
    TestBed.tick();
    const abandon = http.expectOne(`${root}/abandon`);
    const eventId = abandon.request.body.clientEventId;
    abandon.flush({}, { status: 503, statusText: 'Unavailable' });
    TestBed.tick();
    expect(await navigation).toBe(false);
    expect(router.url).toBe('/vocab/sessions/session-a');
    expect(harness.routeDebugElement?.componentInstance).toBe(page);
    expect(page.store.state().phase).toBe('DEPENDENCY');
    expect(page.store.state().pending?.clientEventId).toBe(eventId);
    const retryNavigation = router.navigateByUrl('/vocab');
    await showDialog(harness, page);
    decisionButton(harness, 'stay').click();
    expect(await retryNavigation).toBe(false);
    expect(page.store.state().pending?.clientEventId).toBe(eventId);
    http.expectNone((request) => request.method === 'POST');
    http.verify();
  });

  it('allows warned pending navigation without competing abandon and resumes with authoritative GET', async () => {
    const { harness, router, page, http, root } = await setup();
    page.store.reveal();
    const action = http.expectOne(`${root}/actions`);
    const navigation = router.navigateByUrl('/vocab');
    await showDialog(harness, page);
    expect(harness.routeNativeElement?.querySelector('#session-leave-warning')?.textContent)
      .toContain('Leaving does not undo them');
    decisionButton(harness, 'leave').click();
    expect(await navigation).toBe(true);
    expect(router.url).toBe('/vocab');
    expect(action.cancelled).toBe(true);
    http.expectNone(`${root}/abandon`);
    // Unsubscribing is client cleanup, not a claim that the server undid REVEAL.
    const replacement = await harness.navigateByUrl('/vocab/sessions/session-a', PlayerPage);
    expect(replacement).not.toBe(page);
    const resume = http.expectOne(root);
    expect(resume.request.method).toBe('GET');
    resume.flush(envelope(view({ revision: 4, itemState: 'REVEALED', answer: 'saved-on-server' })));
    harness.detectChanges();
    expect(replacement.store.state().phase).toBe('REVEALED');
    expect(replacement.store.state().snapshot?.revision).toBe(4);
    expect(harness.routeNativeElement?.querySelector('[data-answer]')?.textContent)
      .toContain('saved-on-server');
    http.expectNone((request) => request.method === 'POST');
    http.verify();
  });
});

async function setup() {
  // Reuse the production session route (including providers and canDeactivate),
  // replacing only its shell/destination. No test-owned substitute guard.
  const sessionRoute = VOCAB_NEXT_ROUTES[0].children!.find((route) => route.path === 'sessions/:sessionId')!;
  await TestBed.configureTestingModule({
    providers: [
      provideRouter([{ path: 'vocab', children: [sessionRoute, { path: '', component: Destination }] }]),
      provideHttpClient(), provideHttpClientTesting(),
      { provide: StudyIdentity, useValue: { userId: signal('user-a') } },
      { provide: StudyAudio, useValue: { stop: vi.fn(), play: vi.fn() } },
      provideTransloco({
        config: { availableLangs: ['en'], defaultLang: 'en', prodMode: true }, loader: Loader,
      }),
    ],
  }).compileComponents();
  const harness = await RouterTestingHarness.create();
  const page = await harness.navigateByUrl('/vocab/sessions/session-a', PlayerPage);
  const http = TestBed.inject(HttpTestingController);
  const router = TestBed.inject(Router);
  const root = `${API_CONFIG.baseUrl}/vocabulary/me/sessions/session-a`;
  http.expectOne(root).flush(envelope(view()));
  harness.detectChanges();
  expect(page.store).toBe(harness.routeDebugElement!.injector.get(SessionStudyStore));
  expect(page.store.state().phase).toBe('QUESTION');
  return { harness, router, page, http, root };
}

async function showDialog(harness: RouterTestingHarness, page: PlayerPage) {
  await vi.waitFor(() => {
    harness.detectChanges();
    expect(page.leaveDialogOpen()).toBe(true);
    expect(harness.routeNativeElement?.querySelector('[role="dialog"]')).not.toBeNull();
  });
}

function decisionButton(harness: RouterTestingHarness, decision: 'stay' | 'leave'): HTMLButtonElement {
  const button = harness.routeNativeElement?.querySelector<HTMLButtonElement>(`[data-leave-decision="${decision}"]`);
  expect(button).toBeTruthy();
  return button!;
}

function envelope(data: SessionViewDto) { return { message: 'ok', code: 200, data }; }

function view(overrides: Partial<SessionViewDto> = {}): SessionViewDto {
  return {
    sessionId: 'session-a', status: 'ACTIVE', revision: 3, intent: 'SRS', mode: 'FLASHCARD',
    source: 'WORD_SET', occurrenceId: 'occurrence-a', vocabularyId: 7, itemState: 'QUESTION',
    expectedProgressRevision: 2, prompt: 'prompt', ipa: null, answer: null, example: null,
    imageUrl: null, audioUrl: null, ratingPreviews: [], uniqueTotal: 1, uniqueCompleted: 0,
    reinforcementCount: 0, againRequeued: false, againPolicy: 'PROVISIONAL_MAX_3_UNRESOLVED_PARITY',
    scheduleImpact: 'SRS', expiresAt: '2026-11-02T03:00:00Z', summary: '0/1;reinforcement=0',
    previewAsOf: null, asOf: '2026-11-01T03:00:00Z', itemMode: null, clozePrompt: null,
    checkOutcome: null, userAnswer: null, ...overrides,
  };
}
