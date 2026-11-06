import { signal } from '@angular/core';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { provideTransloco, TranslocoLoader } from '@jsverse/transloco';
import { BehaviorSubject, of } from 'rxjs';
import { describe, expect, it } from 'vitest';
import { API_CONFIG } from '../../../core/config/api.config';
import { StudyIdentity } from '../auth/study-identity';
import { SessionViewDto } from '../api/vocabulary-next.models';
import { SessionStudyStore } from '../session/session-study.store';
import { PlayerPage } from './player-page';

class Loader implements TranslocoLoader {
  getTranslation() {
    return of({
      vocabNext: { common: { back: 'Back' }, errors: {}, player: { phase: {}, ratings: {} } },
    });
  }
}

describe('Player auth lifecycle', () => {
  it('clears revealed plaintext on logout and ignores the previous user response', async () => {
    const userId = signal<string | null>('user-a');
    const params = new BehaviorSubject(
      convertToParamMap({ sessionId: '11111111-1111-4111-8111-111111111111' }),
    );
    await TestBed.configureTestingModule({
      imports: [PlayerPage],
      providers: [
        SessionStudyStore,
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: StudyIdentity, useValue: { userId } },
        {
          provide: ActivatedRoute,
          useValue: { paramMap: params.asObservable(), snapshot: { paramMap: params.value } },
        },
        provideTransloco({
          config: { availableLangs: ['en'], defaultLang: 'en', prodMode: true },
          loader: Loader,
        }),
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(PlayerPage);
    const http = TestBed.inject(HttpTestingController);
    fixture.detectChanges();
    const first = http.expectOne(
      `${API_CONFIG.baseUrl}/vocabulary/me/sessions/11111111-1111-4111-8111-111111111111`,
    );
    first.flush(envelope(view({ prompt: 'secret-a', answer: 'secret-a', itemState: 'REVEALED' })));
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('secret-a');

    userId.set(null);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).not.toContain('secret-a');

    userId.set('user-b');
    params.next(convertToParamMap({ sessionId: '22222222-2222-4222-8222-222222222222' }));
    fixture.detectChanges();
    const second = http.expectOne(
      `${API_CONFIG.baseUrl}/vocabulary/me/sessions/22222222-2222-4222-8222-222222222222`,
    );
    second.flush(
      envelope(
        view({
          sessionId: '22222222-2222-4222-8222-222222222222',
          prompt: 'word-b',
          answer: null,
          itemState: 'QUESTION',
        }),
      ),
    );
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('word-b');
    expect(fixture.nativeElement.textContent).not.toContain('secret-a');
    http.verify();
  });
});

function envelope(data: SessionViewDto) {
  return { message: 'ok', code: 200, data };
}

function view(overrides: Partial<SessionViewDto> = {}): SessionViewDto {
  return {
    sessionId: '11111111-1111-4111-8111-111111111111',
    status: 'ACTIVE',
    revision: 1,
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
