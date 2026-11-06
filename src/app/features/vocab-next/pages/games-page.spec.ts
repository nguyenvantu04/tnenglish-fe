import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { provideTransloco, TranslocoLoader } from '@jsverse/transloco';
import { of, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { VocabularyNextApi } from '../api/vocabulary-next.api';
import { WordDto } from '../api/vocabulary-next.models';
import { GamesPage } from './games-page';

class MemoryLoader implements TranslocoLoader {
  getTranslation() {
    return of({
      vocabNext: {
        common: { back: 'Back', loading: 'Loading', secondsShort: 's', emptySlot: 'Choose a word' },
        errors: {
          generic: 'Could not load. You can retry.',
          login: 'Sign in to study.',
          premium: 'Premium required.',
          notFound: 'Not found.',
          rateLimit: 'Too many requests.',
          dependency: 'Service unavailable.',
        },
        player: { retry: 'Retry the same event' },
        games: {
          title: 'Games',
          subtitle: 'Arcade games',
          wordCount: 'Word count',
          direction: 'Direction',
          directionRandom: 'Random',
          directionEnVi: 'Word to Meaning',
          directionViEn: 'Meaning to Word',
          score: 'Score',
          combo: 'Combo',
          time: 'Time',
          lives: 'Lives',
          playAgain: 'Play again',
          changeGame: 'Change game',
          gameComplete: 'Game complete!',
          yourScore: 'Your score:',
          accuracy: 'Accuracy:',
          notEnoughWords: 'Not enough words',
          exit: 'Exit',
          shooter: { title: 'Word Shooter', desc: 'Shoot asteroids' },
          quiz: { title: 'Speed Quiz', desc: 'Pick the right answer' },
          matching: { title: 'Matching Pairs', desc: 'Match pairs' },
          dragDrop: { title: 'Drag & Drop', desc: 'Drag words' },
        },
      },
    });
  }
}

describe('GamesPage', () => {
  const words: WordDto[] = [
    {
      id: 1,
      word: 'apple',
      meaning: 'qua tao',
      pronunciation: '/æpl/',
      exampleSentence: 'An apple a day.',
      audioUrl: 'http://audio/apple.mp3',
      imageUrl: null,
      partOfSpeech: 'noun',
      level: 'A1',
      wordSetId: 10,
      pronunciationUs: null,
      pronunciationUk: null,
      audioUsUrl: null,
      audioUkUrl: null,
      definitionEn: null,
    },
    {
      id: 2,
      word: 'banana',
      meaning: 'qua chuoi',
      pronunciation: '/bənænə/',
      exampleSentence: 'Yellow banana.',
      audioUrl: 'http://audio/banana.mp3',
      imageUrl: null,
      partOfSpeech: 'noun',
      level: 'A1',
      wordSetId: 10,
      pronunciationUs: null,
      pronunciationUk: null,
      audioUsUrl: null,
      audioUkUrl: null,
      definitionEn: null,
    },
    {
      id: 3,
      word: 'cat',
      meaning: 'con meo',
      pronunciation: '/kæt/',
      exampleSentence: 'Cute cat.',
      audioUrl: null,
      imageUrl: null,
      partOfSpeech: 'noun',
      level: 'A1',
      wordSetId: 10,
      pronunciationUs: null,
      pronunciationUk: null,
      audioUsUrl: null,
      audioUkUrl: null,
      definitionEn: null,
    },
    {
      id: 4,
      word: 'dog',
      meaning: 'con cho',
      pronunciation: '/dɒɡ/',
      exampleSentence: 'Loyal dog.',
      audioUrl: null,
      imageUrl: null,
      partOfSpeech: 'noun',
      level: 'A1',
      wordSetId: 10,
      pronunciationUs: null,
      pronunciationUk: null,
      audioUsUrl: null,
      audioUkUrl: null,
      definitionEn: null,
    },
  ];

  it('renders game menu cards when pool has at least 4 words', async () => {
    const fixture = await render(words);
    expect(fixture.nativeElement.textContent).toContain('Word Shooter');
    expect(fixture.nativeElement.textContent).toContain('Speed Quiz');
    expect(fixture.nativeElement.textContent).toContain('Matching Pairs');
    expect(fixture.nativeElement.textContent).toContain('Drag & Drop');
  });

  it('renders a retryable error separately from an empty pool', async () => {
    const fixture = await render(words, {
      wordSetGamePool: vi.fn().mockReturnValue(throwError(() => ({ status: 503, domainCode: 'DEPENDENCY', message: '' }))),
    });

    expect(fixture.nativeElement.textContent).toContain('Service unavailable.');
    expect(fixture.nativeElement.textContent).toContain('Retry the same event');
  });

  it('starts Speed Quiz and updates score on correct answer', async () => {
    const fixture = await render(words);
    const component = fixture.componentInstance;
    component.direction = 'EN_VI';
    component.startQuiz();
    fixture.detectChanges();

    expect(component.gameKind()).toBe('QUIZ');
    expect(component.quizQuestions().length).toBe(4);

    const q = component.currentQuizQuestion()!;
    component.answerQuiz(q.correctAnswer, q.correctAnswer);
    expect(component.score()).toBe(100);
    expect(component.combo()).toBe(2);
  });

  it('starts Matching Pairs and matches cards successfully', async () => {
    const fixture = await render(words);
    const component = fixture.componentInstance;
    component.startMatching();
    fixture.detectChanges();

    expect(component.gameKind()).toBe('MATCHING');
    const cards = component.matchCards();
    expect(cards.length).toBe(8); // 4 pairs * 2

    const wordCard = cards.find((c) => c.pairId === 1 && c.type === 'word')!;
    const meaningCard = cards.find((c) => c.pairId === 1 && c.type === 'meaning')!;

    component.clickMatchCard(wordCard);
    component.clickMatchCard(meaningCard);

    expect(component.score()).toBe(100);
    expect(component.matchCards().filter((c) => c.matched).length).toBe(2);
  });

  it('starts Drag & Drop and places chips into slots', async () => {
    const fixture = await render(words);
    const component = fixture.componentInstance;
    component.startDragDrop();
    fixture.detectChanges();

    expect(component.gameKind()).toBe('DRAG_DROP');
    const chip = component.dragChips().find((c) => c.pairId === 1)!;
    const slot = component.dragSlots().find((s) => s.pairId === 1)!;

    component.selectChip(chip);
    component.placeChipInSlot(slot);

    expect(component.score()).toBe(100);
    const updatedSlot = component.dragSlots().find((s) => s.pairId === 1)!;
    expect(updatedSlot.placedText).toBe(chip.text);
  });

  it('starts Word Shooter and updates lives on mistake', async () => {
    const fixture = await render(words);
    const component = fixture.componentInstance;
    component.startShooter();
    fixture.detectChanges();

    expect(component.gameKind()).toBe('SHOOTER');
    expect(component.lives()).toBe(3);

    const target = component.currentShooterQuestion()!;
    const wrongChoice = target.choices.find((c) => c !== target.correctAnswer)!;
    component.shootAsteroid(wrongChoice, target.correctAnswer);
    expect(component.lives()).toBe(2);
  });
});

async function render(
  words: WordDto[],
  apiOverrides: Partial<{
    wordSetGamePool: ReturnType<typeof vi.fn>;
    collectionBySlug: ReturnType<typeof vi.fn>;
    collectionGamePool: ReturnType<typeof vi.fn>;
  }> = {},
): Promise<ComponentFixture<GamesPage>> {
  const mockApi = {
    wordSetGamePool: apiOverrides.wordSetGamePool ?? vi.fn().mockReturnValue(
      of({
        items: words,
        page: 0,
        size: 50,
        totalElements: words.length,
        totalPages: 1,
        hasNext: false,
        hasPrevious: false,
      }),
    ),
    collectionBySlug: apiOverrides.collectionBySlug ?? vi.fn(),
    collectionGamePool: apiOverrides.collectionGamePool ?? vi.fn(),
  };

  await TestBed.configureTestingModule({
    imports: [GamesPage],
    providers: [
      provideRouter([]),
      {
        provide: ActivatedRoute,
        useValue: {
          snapshot: {
            paramMap: convertToParamMap({ slug: 'dest-b1', wordSetId: '10' }),
          },
        },
      },
      { provide: VocabularyNextApi, useValue: mockApi },
      provideTransloco({
        config: { availableLangs: ['en'], defaultLang: 'en', prodMode: true },
        loader: MemoryLoader,
      }),
    ],
  }).compileComponents();

  const fixture = TestBed.createComponent(GamesPage);
  fixture.detectChanges();
  return fixture;
}
