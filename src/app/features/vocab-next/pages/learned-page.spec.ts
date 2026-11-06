import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { provideTransloco, TranslocoLoader } from '@jsverse/transloco';
import { of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { VocabularyNextApi } from '../api/vocabulary-next.api';
import { LearnedWordDto } from '../api/vocabulary-next.models';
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

    component.setFilter('MASTERED');
    expect(component.filter()).toBe('MASTERED');

    component.playAudio('http://audio/apple.mp3');
    expect(playedUrls).toContain('http://audio/apple.mp3');
  });
});

async function render(
  items: LearnedWordDto[],
  playedList?: (string | null)[],
): Promise<ComponentFixture<LearnedPage>> {
  const mockApi = {
    learnedWords: vi.fn().mockReturnValue(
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
          queryParamMap: of(convertToParamMap({})),
        },
      },
      { provide: VocabularyNextApi, useValue: mockApi },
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
