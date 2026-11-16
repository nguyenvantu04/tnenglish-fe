import { ComponentFixture, TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { provideRouter } from '@angular/router';
import { provideTransloco, TranslocoLoader } from '@jsverse/transloco';
import { of, Subject, throwError } from 'rxjs';
import { ProgressStatsDto } from '../api/vocabulary-next.models';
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
        errors: { generic: 'Could not load. You can retry.', login: 'Sign in' },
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
        modes: { FLASHCARD: 'Flashcard', REVERSE: 'Reverse', TYPING: 'Typing' },
        hub: { learned: 'Learned' },
      },
    });
  }
}

describe('ReviewPage', () => {
  it('shows sign-in with a return path instead of completion for guests', async () => {
    const progressStats = vi.fn().mockReturnValue(of({ wordsLearned: 0, dueToday: 0, mastered: 0 }));
    const fixture = await render(undefined, undefined, progressStats, signal<string | null>(null));
    expect(progressStats).not.toHaveBeenCalled();
    expect(fixture.nativeElement.textContent).not.toContain('All caught up!');
    const login = fixture.nativeElement.querySelector('a[href^="/auth"]') as HTMLAnchorElement;
    expect(login).not.toBeNull();
    expect(new URL(login.href).searchParams.get('next')).toBe('/vocab/review');
  });

  it('drops visible stats when the identity signs out', async () => {
    const userId = signal<string | null>('user-test');
    const fixture = await render({ wordsLearned: 10, dueToday: 3, mastered: 2 }, undefined, undefined, userId);
    expect(fixture.nativeElement.textContent).toContain('3 words due today');
    userId.set(null);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).not.toContain('3 words due today');
    expect(fixture.componentInstance.stats()).toBeNull();
  });

  it('cancels the previous identity request and ignores its late result', async () => {
    const first = new Subject<ProgressStatsDto>();
    const second = new Subject<ProgressStatsDto>();
    const progressStats = vi.fn().mockReturnValueOnce(first).mockReturnValueOnce(second);
    const userId = signal<string | null>('first-user');
    const fixture = await render(undefined, undefined, progressStats, userId);
    expect(first.observed).toBe(true);
    userId.set('second-user');
    fixture.detectChanges();
    expect(first.observed).toBe(false);
    expect(second.observed).toBe(true);
    expect(fixture.componentInstance.stats()).toBeNull();
    first.next({ wordsLearned: 100, dueToday: 99, mastered: 1 });
    expect(fixture.componentInstance.stats()).toBeNull();
    second.next({ wordsLearned: 5, dueToday: 2, mastered: 1 });
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('2 words due today');
    expect(fixture.nativeElement.textContent).not.toContain('99 words due today');
    fixture.destroy();
    expect(second.observed).toBe(false);
  });

  it('offers sign-in with the review return path on unauthorized stats', async () => {
    const progressStats = vi.fn().mockReturnValue(throwError(() => ({
      status: 401, domainCode: 'UNAUTHORIZED', message: '',
    })));
    const fixture = await render(undefined, undefined, progressStats);
    const login = fixture.nativeElement.querySelector('a[href^="/auth"]') as HTMLAnchorElement;
    expect(login).not.toBeNull();
    expect(new URL(login.href).searchParams.get('next')).toBe('/vocab/review');
    expect(fixture.nativeElement.textContent).not.toContain('All caught up!');
    expect(fixture.nativeElement.querySelector('[data-start-review]')).toBeNull();
  });

  it('selects reverse through the library radio and starts the same SRS contract', async () => {
    const create = vi.fn();
    const fixture = await render({ wordsLearned: 10, dueToday: 3, mastered: 2 }, {
      state: signal({ phase: 'IDLE' as const }), create,
    });
    const radios = fixture.nativeElement.querySelectorAll('p-radiobutton input');
    expect(radios).toHaveLength(2);
    (radios[1] as HTMLInputElement).click();
    fixture.detectChanges();
    await fixture.whenStable();
    (fixture.nativeElement.querySelector('[data-start-review]') as HTMLButtonElement).click();
    expect(create).toHaveBeenCalledWith(expect.objectContaining({
      source: 'DAILY_DUE', sourceId: null, intent: 'SRS', mode: 'REVERSE', limit: 20,
    }));
  });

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
  userId = signal<string | null>('user-test'),
): Promise<ComponentFixture<ReviewPage>> {
  const mockApi = {
    progressStats,
  };

  await TestBed.configureTestingModule({
    imports: [ReviewPage],
    providers: [
      provideRouter([]),
      { provide: VocabularyNextApi, useValue: mockApi },
      { provide: StudyIdentity, useValue: { userId } },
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
