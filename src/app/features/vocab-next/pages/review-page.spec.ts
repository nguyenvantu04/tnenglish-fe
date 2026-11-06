import { ComponentFixture, TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { provideRouter } from '@angular/router';
import { provideTransloco, TranslocoLoader } from '@jsverse/transloco';
import { of, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { VocabularyNextApi } from '../api/vocabulary-next.api';
import { StudyIdentity } from '../auth/study-identity';
import { SessionStudyStore } from '../session/session-study.store';
import { ReviewPage } from './review-page';

class Loader implements TranslocoLoader {
  getTranslation() {
    return of({
      vocabNext: {
        common: { back: 'Back', loading: 'Loading' },
        errors: { generic: 'Could not load. You can retry.' },
        player: { retry: 'Retry the same event' },
        review: {
          title: 'Review Today',
          subtitle: 'Review your due words',
          dueCount: '{{count}} words due today',
          allCaughtUp: 'All caught up!',
          allCaughtUpSubtitle: 'No words due',
          exploreBtn: 'Explore',
          startBtn: 'Start review',
        },
        setup: { mode: 'Mode' },
        modes: { FLASHCARD: 'Flashcard', TYPING: 'Typing' },
        hub: { learned: 'Learned' },
      },
    });
  }
}

describe('ReviewPage', () => {
  it('renders all-caught-up when dueToday is 0', async () => {
    const fixture = await render({ wordsLearned: 5, dueToday: 0, mastered: 2 });
    expect(fixture.nativeElement.textContent).toContain('All caught up!');
    expect(fixture.nativeElement.textContent).toContain('Explore');
  });

  it('renders due count and creates session when dueToday > 0', async () => {
    let createdCmd: unknown = null;
    const store = {
      state: signal({ phase: 'IDLE' as const }),
      create: (cmd: unknown) => {
        createdCmd = cmd;
      },
    };
    const fixture = await render({ wordsLearned: 10, dueToday: 3, mastered: 2 }, store);
    expect(fixture.nativeElement.textContent).toContain('3 words due today');

    const component = fixture.componentInstance;
    component.startReview();

    expect(createdCmd).not.toBeNull();
    expect((createdCmd as { source: string }).source).toBe('DAILY_DUE');
  });

  it('renders a retryable error when progress stats fail', async () => {
    const progressStats = vi
      .fn()
      .mockReturnValueOnce(throwError(() => ({ status: 503, domainCode: 'DEPENDENCY', message: '' })))
      .mockReturnValueOnce(of({ wordsLearned: 4, dueToday: 1, mastered: 2 }));
    const fixture = await render(undefined, undefined, progressStats);

    expect(fixture.nativeElement.textContent).toContain('Could not load. You can retry.');
    expect(fixture.nativeElement.textContent).toContain('Retry the same event');

    fixture.componentInstance.loadStats();
    fixture.detectChanges();

    expect(progressStats).toHaveBeenCalledTimes(2);
    expect(fixture.nativeElement.textContent).toContain('1 words due today');
  });
});

async function render(
  stats?: { wordsLearned: number; dueToday: number; mastered: number },
  storeMock?: unknown,
  progressStats = vi.fn().mockReturnValue(of(stats)),
): Promise<ComponentFixture<ReviewPage>> {
  const mockApi = {
    progressStats,
  };

  await TestBed.configureTestingModule({
    imports: [ReviewPage],
    providers: [
      provideRouter([]),
      { provide: VocabularyNextApi, useValue: mockApi },
      { provide: StudyIdentity, useValue: { userId: () => 'user-test' } },
      {
        provide: SessionStudyStore,
        useValue: storeMock ?? { state: signal({ phase: 'IDLE' as const }), create: () => undefined },
      },
      provideTransloco({
        config: { availableLangs: ['en'], defaultLang: 'en', prodMode: true },
        loader: Loader,
      }),
    ],
  }).compileComponents();

  const fixture = TestBed.createComponent(ReviewPage);
  fixture.detectChanges();
  return fixture;
}
