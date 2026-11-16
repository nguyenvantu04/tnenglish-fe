import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { provideTransloco, TranslocoLoader } from '@jsverse/transloco';
import { signal } from '@angular/core';
import { BehaviorSubject, of, Subject, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { VocabularyNextApi } from '../api/vocabulary-next.api';
import { LearnedWordDto, PageDto } from '../api/vocabulary-next.models';
import { StudyIdentity } from '../auth/study-identity';
import { StudyAudio } from '../audio/study-audio';
import { LearnedPage } from './learned-page';

class Loader implements TranslocoLoader {
  getTranslation() {
    return of({
      vocabNext: {
        common: { back: 'Back', loading: 'Loading', prev: 'Prev', next: 'Next' },
        learned: {
          title: 'Learned Words',
          subtitle: 'You have learned {{count}} words',
          status: { ALL: 'All', LEARNING: 'Learning', REVIEWING: 'Reviewing', MASTERED: 'Mastered' },
          sort: { label: 'Sort by', recent: 'Recent', alphabetical: 'A-Z' },
          empty: { title: 'Empty', description: 'No words', cta: 'Explore' },
        },
        player: { play: 'Play' },
        errors: { generic: 'Error' },
      },
    });
  }
}

describe('LearnedPage', () => {
  const words: LearnedWordDto[] = [
    {
      progressId: 101,
      vocabularyId: 1,
      word: 'apple',
      meaning: 'qua tao',
      pronunciation: '/æpl/',
      partOfSpeech: 'noun',
      status: 'LEARNING',
      easeFactor: 2.5,
      intervalDays: 1,
      repetitions: 1,
      lastReviewedAt: '2026-11-01T00:00:00Z',
      nextReviewAt: '2026-11-02T00:00:00Z',
      collectionName: 'Destination B1',
      wordSetName: 'Unit 1',
      audioUrl: 'http://audio/apple.mp3',
    },
    {
      progressId: 102,
      vocabularyId: 2,
      word: 'banana',
      meaning: 'qua chuoi',
      pronunciation: '/bənænə/',
      partOfSpeech: 'noun',
      status: 'MASTERED',
      easeFactor: 2.6,
      intervalDays: 25,
      repetitions: 4,
      lastReviewedAt: '2026-10-20T00:00:00Z',
      nextReviewAt: '2026-11-15T00:00:00Z',
      collectionName: 'Destination B1',
      wordSetName: 'Unit 1',
      audioUrl: null,
    },
  ];

  it('does not fetch private progress for guests and preserves the login destination', async () => {
    const learnedWords = vi.fn().mockReturnValue(of(emptyPage()));
    const fixture = await render([], undefined, { learnedWords, userId: signal<string | null>(null) });
    expect(learnedWords).not.toHaveBeenCalled();
    const login = fixture.nativeElement.querySelector('a[href^="/auth"]') as HTMLAnchorElement;
    expect(login).not.toBeNull();
    expect(new URL(login.href).searchParams.get('next')).toBe('/vocab/learned');
    expect(fixture.nativeElement.textContent).not.toContain('Empty');
  });

  it('normalizes invalid query filters and pages before requesting progress', async () => {
    const params = new BehaviorSubject(convertToParamMap({ status: 'INVALID', sort: 'INVALID', page: '-4' }));
    const learnedWords = vi.fn().mockReturnValue(of(emptyPage()));
    const fixture = await render([], undefined, { learnedWords, params });
    expect(learnedWords).toHaveBeenLastCalledWith('ALL', 'RECENT', 0, 20);
    for (const page of ['NaN', '1.5', 'Infinity', '9007199254740992']) {
      params.next(convertToParamMap({ page }));
      fixture.detectChanges();
      expect(learnedWords).toHaveBeenLastCalledWith('ALL', 'RECENT', 0, 20);
    }
  });

  it('cancels obsolete filter requests so late data cannot replace the current page', async () => {
    const first = new Subject<PageDto<LearnedWordDto>>();
    const second = new Subject<PageDto<LearnedWordDto>>();
    const learnedWords = vi.fn().mockReturnValueOnce(first).mockReturnValueOnce(second);
    const params = new BehaviorSubject(convertToParamMap({}));
    const fixture = await render([], undefined, { learnedWords, params });
    params.next(convertToParamMap({ status: 'MASTERED', sort: 'ALPHABETICAL', page: '2' }));
    fixture.detectChanges();
    expect(learnedWords).toHaveBeenLastCalledWith('MASTERED', 'ALPHABETICAL', 2, 20);
    expect(first.observed).toBe(false);
    second.next({ ...emptyPage(), items: [words[1]], totalElements: 1 });
    first.next({ ...emptyPage(), items: [words[0]], totalElements: 1 });
    expect(fixture.componentInstance.words().map((word) => word.word)).toEqual(['banana']);
    fixture.destroy();
    expect(second.observed).toBe(false);
  });

  it('clears another account progress immediately on sign out', async () => {
    const userId = signal<string | null>('first-user');
    const fixture = await render(words, undefined, { userId });
    expect(fixture.nativeElement.textContent).toContain('apple');
    userId.set(null);
    fixture.detectChanges();
    expect(fixture.componentInstance.words()).toEqual([]);
    expect(fixture.componentInstance.totalWords()).toBe(0);
    expect(fixture.nativeElement.textContent).not.toContain('apple');
  });

  it('cancels pending progress on account switch and shows only the new account result', async () => {
    const first = new Subject<PageDto<LearnedWordDto>>();
    const second = new Subject<PageDto<LearnedWordDto>>();
    const learnedWords = vi.fn().mockReturnValueOnce(first).mockReturnValueOnce(second);
    const userId = signal<string | null>('first-user');
    const fixture = await render([], undefined, { learnedWords, userId });
    first.next({ ...emptyPage(), items: [words[0]], totalElements: 1 });
    userId.set('second-user');
    fixture.detectChanges();
    expect(first.observed).toBe(false);
    expect(fixture.componentInstance.words()).toEqual([]);
    expect(fixture.componentInstance.totalWords()).toBe(0);
    expect(fixture.componentInstance.loading()).toBe(true);
    first.next({ ...emptyPage(), items: [words[0]], totalElements: 99 });
    second.next({ ...emptyPage(), items: [words[1]], totalElements: 1 });
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('banana');
    expect(fixture.nativeElement.textContent).not.toContain('apple');
    expect(fixture.componentInstance.totalWords()).toBe(1);
  });

  it('offers sign-in instead of an empty list on unauthorized progress', async () => {
    const learnedWords = vi.fn().mockReturnValue(throwError(() => ({ status: 401 })));
    const fixture = await render([], undefined, { learnedWords });
    const login = fixture.nativeElement.querySelector('a[href^="/auth"]') as HTMLAnchorElement;
    expect(login).not.toBeNull();
    expect(new URL(login.href).searchParams.get('next')).toBe('/vocab/learned');
    expect(fixture.nativeElement.textContent).not.toContain('Empty');
    expect(fixture.nativeElement.querySelector('ng-select')).toBeNull();
  });

  it('renders learned words list with badges and counts', async () => {
    const fixture = await render(words);
    expect(fixture.nativeElement.textContent).toContain('apple');
    expect(fixture.nativeElement.textContent).toContain('banana');
    expect(fixture.nativeElement.textContent).toContain('Destination B1 › Unit 1');
    expect(fixture.nativeElement.textContent).toContain('Learning');
    expect(fixture.nativeElement.textContent).toContain('Mastered');
  });

  it('filters by status and plays audio', async () => {
    const playedUrls: (string | null)[] = [];
    const fixture = await render(words, playedUrls);
    const component = fixture.componentInstance;

    const filter = fixture.nativeElement.querySelector('button[aria-pressed]') as HTMLButtonElement;
    expect(filter.classList.contains('p-button')).toBe(true);
    const mastered = [...fixture.nativeElement.querySelectorAll('button[aria-pressed]')]
      .find((button) => button.textContent?.trim() === 'Mastered') as HTMLButtonElement;
    mastered.click();
    fixture.detectChanges();
    expect(component.filter()).toBe('MASTERED');
    expect(mastered.getAttribute('aria-pressed')).toBe('true');
    const combobox = fixture.nativeElement.querySelector('input[role="combobox"]') as HTMLInputElement;
    expect(combobox.id).toBe('learned-sort');
    const audio = [...fixture.nativeElement.querySelectorAll('button')]
      .find((button) => button.textContent?.trim() === 'Play') as HTMLButtonElement;
    expect(audio.classList.contains('p-button-outlined')).toBe(true);
    audio.click();
    expect(playedUrls).toContain('http://audio/apple.mp3');
  });
});

async function render(
  items: LearnedWordDto[],
  playedList?: (string | null)[],
  options: {
    learnedWords?: ReturnType<typeof vi.fn>;
    userId?: ReturnType<typeof signal<string | null>>;
    params?: BehaviorSubject<ReturnType<typeof convertToParamMap>>;
  } = {},
): Promise<ComponentFixture<LearnedPage>> {
  const mockApi = {
    learnedWords: options.learnedWords ?? vi.fn().mockReturnValue(
      of({
        items,
        page: 0,
        size: 20,
        totalElements: items.length,
        totalPages: 1,
        hasNext: false,
        hasPrevious: false,
      }),
    ),
  };

  await TestBed.configureTestingModule({
    imports: [LearnedPage],
    providers: [
      provideRouter([]),
      {
        provide: ActivatedRoute,
        useValue: {
          queryParamMap: options.params ?? of(convertToParamMap({})),
          snapshot: { queryParamMap: convertToParamMap({}) },
        },
      },
      { provide: VocabularyNextApi, useValue: mockApi },
      { provide: StudyIdentity, useValue: { userId: options.userId ?? signal<string | null>('user-test') } },
      {
        provide: StudyAudio,
        useValue: {
          play: (url: string | null) => playedList?.push(url),
          stop: () => undefined,
        },
      },
      provideTransloco({
        config: { availableLangs: ['en'], defaultLang: 'en', prodMode: true },
        loader: Loader,
      }),
    ],
  }).compileComponents();

  const fixture = TestBed.createComponent(LearnedPage);
  fixture.detectChanges();
  return fixture;
}

function emptyPage(): PageDto<LearnedWordDto> {
  return { items: [], page: 0, size: 20, totalElements: 0, totalPages: 0, hasNext: false, hasPrevious: false };
}
