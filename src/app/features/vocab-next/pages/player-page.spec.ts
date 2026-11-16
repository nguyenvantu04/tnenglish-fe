import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { signal } from '@angular/core';
import { provideTransloco, TranslocoLoader } from '@jsverse/transloco';
import { of } from 'rxjs';
import { describe, expect, it } from 'vitest';
import { StudyIdentity } from '../auth/study-identity';
import { StudyAudio } from '../audio/study-audio';
import { SessionViewDto } from '../api/vocabulary-next.models';
import { SessionStudyStore } from '../session/session-study.store';
import { PlayerPage, shouldIgnoreShortcut } from './player-page';

class MemoryLoader implements TranslocoLoader {
  getTranslation() {
    return of({
      vocabNext: {
        common: { back: 'Back' },
        errors: {
          writesDisabled: 'Writes off',
          login: 'Login',
          premium: 'Premium',
          generic: 'Error',
        },
        player: {
          reveal: 'Reveal',
          play: 'Play',
          complete: 'Complete',
          completed: 'Done',
          leave: 'Leave',
          leaveConfirm: 'Leave?',
          leaveWriteWarning: 'The server may still save pending actions. Leaving does not undo them.',
          leaveYes: 'Yes',
          leaveNo: 'No',
          conflict: 'Conflict',
          reload: 'Reload',
          retry: 'Retry',
          expired: 'Expired',
          summary: '{{completed}}/{{total}}',
          phase: { QUESTION: 'Question', REVEALED: 'Revealed', SUBMITTING: 'Sending' },
          ratings: { AGAIN: 'Again', HARD: 'Hard', GOOD: 'Good', EASY: 'Easy' },
        },
      },
    });
  }
}

describe('PlayerPage', () => {
  it('resumes with GET, hides the reverse answer, and ignores shortcuts while typing', async () => {
    const calls: string[] = [];
    const store = {
      state: () => ({
        phase: 'QUESTION',
        snapshot: view(),
        pending: null,
        createKey: null,
        domainCode: null,
      }),
      open: (id: string) => {
        calls.push(id);
      },
      bindUser: () => undefined,
      reset: () => undefined,
      reveal: () => undefined,
      rate: () => undefined,
      loginNext: () => '/vocab/sessions/session-1',
    };
    const fixture = await render(store);
    expect(calls).toEqual(['session-1']);
    const confirmation = fixture.componentInstance.confirmLeave();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    const dialog = fixture.nativeElement.querySelector('[role="dialog"]') as HTMLElement;
    expect(dialog.classList.contains('p-dialog')).toBe(true);
    expect(dialog.getAttribute('aria-describedby')).toBe('session-leave-warning');
    expect(dialog.querySelector('#session-leave-warning')?.textContent)
      .toContain('The server may still save pending actions. Leaving does not undo them.');
    const stay = dialog.querySelector('[data-leave-decision="stay"]') as HTMLButtonElement;
    expect(stay.textContent?.trim()).toBe('No');
    stay.click();
    expect(await confirmation).toBe(false);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[data-answer]')).toBeNull();
    expect(fixture.nativeElement.querySelector('[data-rating]').disabled).toBe(true);
    const input = document.createElement('input');
    expect(shouldIgnoreShortcut(new KeyboardEvent('keydown', { code: 'Space' }))).toBe(false);
    const typing = new KeyboardEvent('keydown', { code: 'Space' });
    Object.defineProperty(typing, 'target', { value: input });
    expect(shouldIgnoreShortcut(typing)).toBe(true);
  });

  it('shows the answer only after reveal and does not rate before that', async () => {
    const store = {
      state: () => ({
        phase: 'REVEALED',
        snapshot: view({ itemState: 'REVEALED', answer: 'apple', ipa: 'ipa' }),
        pending: null,
        createKey: null,
        domainCode: null,
      }),
      open: () => undefined,
      bindUser: () => undefined,
      reset: () => undefined,
      reveal: () => undefined,
      rate: () => undefined,
      loginNext: () => '/vocab',
    };
    const fixture = await render(store);
    expect(fixture.nativeElement.querySelector('[data-answer]').textContent).toContain('apple');
    expect(fixture.nativeElement.querySelector('[data-rating]').disabled).toBe(false);
  });

  it('renders typing input in TYPING mode and triggers check', async () => {
    let checkedText = '';
    const store = {
      state: () => ({
        phase: 'QUESTION',
        snapshot: view({ itemMode: 'TYPING', prompt: 'qua tao' }),
        pending: null,
        createKey: null,
        domainCode: null,
      }),
      open: () => undefined,
      bindUser: () => undefined,
      reset: () => undefined,
      reveal: () => undefined,
      check: (txt: string) => {
        checkedText = txt;
      },
      rate: () => undefined,
      loginNext: () => '/vocab',
    };
    const fixture = await render(store);
    const input = fixture.nativeElement.querySelector('input');
    expect(input).not.toBeNull();
    input.value = 'apple';
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    const checkBtn = fixture.nativeElement.querySelector('[data-check]');
    expect(checkBtn).not.toBeNull();
    checkBtn.click();
    expect(checkedText).toBe('apple');
  });
});

async function render(store: unknown): Promise<ComponentFixture<PlayerPage>> {
  await TestBed.configureTestingModule({
    imports: [PlayerPage],
    providers: [
      provideRouter([]),
      {
        provide: ActivatedRoute,
        useValue: {
          snapshot: { paramMap: { get: () => 'session-1' } },
          paramMap: of({ get: (key: string) => (key === 'sessionId' ? 'session-1' : null) }),
        },
      },
      { provide: SessionStudyStore, useValue: store },
      { provide: StudyIdentity, useValue: { userId: signal('user-a') } },
      { provide: StudyAudio, useValue: { play: () => undefined, stop: () => undefined } },
      provideTransloco({
        config: { availableLangs: ['en'], defaultLang: 'en', prodMode: true },
        loader: MemoryLoader,
      }),
    ],
  }).compileComponents();
  const fixture = TestBed.createComponent(PlayerPage);
  fixture.detectChanges();
  return fixture;
}

function view(overrides: Partial<SessionViewDto> = {}): SessionViewDto {
  return {
    sessionId: 'session-1',
    status: 'ACTIVE',
    revision: 0,
    intent: 'SRS',
    mode: 'REVERSE',
    source: 'WORD_SET',
    occurrenceId: 'occ-1',
    vocabularyId: 7,
    itemState: 'QUESTION',
    expectedProgressRevision: 0,
    prompt: 'meaning',
    ipa: 'ipa',
    answer: 'apple',
    example: 'example',
    imageUrl: 'img',
    audioUrl: 'aud',
    ratingPreviews: [],
    uniqueTotal: 1,
    uniqueCompleted: 0,
    reinforcementCount: 0,
    againRequeued: false,
    againPolicy: 'PROVISIONAL',
    scheduleImpact: 'SRS',
    expiresAt: '2026-11-02T00:00:00Z',
    summary: '0/1;reinforcement=0',
    previewAsOf: null,
    asOf: '2026-11-01T00:00:00Z',
    itemMode: null,
    clozePrompt: null,
    checkOutcome: null,
    userAnswer: null,
    ...overrides,
  };
}
