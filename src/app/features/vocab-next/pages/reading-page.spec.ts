import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { provideTransloco, TranslocoLoader } from '@jsverse/transloco';
import { of, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { VocabularyNextApi } from '../api/vocabulary-next.api';
import { ReadingExerciseDto } from '../api/vocabulary-next.models';
import { ReadingPage } from './reading-page';

class MemoryLoader implements TranslocoLoader {
  getTranslation() {
    return of({
      vocabNext: {
        common: { back: 'Back', loading: 'Loading' },
        errors: {
          generic: 'Could not load. You can retry.',
          login: 'Sign in to study.',
          premium: 'Premium required.',
          rateLimit: 'Too many requests.',
          dependency: 'Service unavailable.',
        },
        player: { retry: 'Retry the same event' },
        reading: {
          title: 'Reading',
          introTitle: 'Context Reading',
          introDesc: 'AI writes a short passage',
          step1: 'Step 1',
          step2: 'Step 2',
          step3: 'Step 3',
          start: 'Start',
          cancel: 'Cancel',
          generating: 'Generating...',
          hints: 'Hints',
          hideHints: 'Hide hints',
          wordBank: 'Word bank',
          hideWordBank: 'Hide word bank',
          regenerate: 'New passage',
          answered: 'answered',
          cefr: 'CEFR',
          check: 'Check',
          completeTitle: 'Reading Complete!',
          accuracy: 'Accuracy',
          score: 'Score',
          tryAgain: 'Try again',
          reveal: 'Reveal',
          revealed: 'Revealed',
          correct: 'Correct',
          incorrect: 'Incorrect',
          notEnoughWords: 'Not enough words',
        },
      },
    });
  }
}

describe('ReadingPage', () => {
  const exercise: ReadingExerciseDto = {
    id: 'ex-123',
    title: 'A Weekend of Friendly Competition',
    topic: 'SPORTS HOBBIES',
    cefrLevel: 'B1',
    passage: 'Every weekend our team has a [___1___] who guides us. We tried to [___2___] our opponents.',
    blanks: [
      { id: 'blank_1', index: 1, vocabularyId: 10, hint: 'đội trưởng' },
      { id: 'blank_2', index: 2, vocabularyId: 20, hint: 'đánh bại' },
    ],
    wordBank: ['beat', 'captain'],
    status: 'READY',
  };

  it('renders INTRO modal first and transitions to READING after generatePassage', async () => {
    const fixture = await render(exercise);
    const component = fixture.componentInstance;
    expect(component.phase()).toBe('INTRO');
    expect(fixture.nativeElement.textContent).toContain('Context Reading');

    component.generatePassage();
    fixture.detectChanges();

    expect(component.phase()).toBe('READING');
    expect(component.exercise()).toEqual(exercise);
    expect(fixture.nativeElement.textContent).toContain('A Weekend of Friendly Competition');
    expect(component.segments().length).toBeGreaterThan(0);
  });

  it('shows a retryable error and preserves answers when grading fails', async () => {
    const fixture = await render(exercise, {
      gradeReadingExercise: vi
        .fn()
        .mockReturnValueOnce(throwError(() => ({ status: 503, domainCode: 'DEPENDENCY', message: '' })))
        .mockReturnValueOnce(of({
          exerciseId: exercise.id,
          score: 2,
          total: 2,
          accuracy: 100,
          results: [],
        })),
    });
    const component = fixture.componentInstance;
    component.generatePassage();
    component.userAnswers['blank_1'] = 'captain';
    component.revealBlank('blank_2');

    component.submitGrade();
    fixture.detectChanges();

    expect(component.phase()).toBe('READING');
    expect(component.userAnswers['blank_1']).toBe('captain');
    expect(component.isRevealed('blank_2')).toBe(true);
    expect(fixture.nativeElement.textContent).toContain('Service unavailable.');

    component.submitGrade();
    fixture.detectChanges();
    expect(component.phase()).toBe('GRADED');
  });

  it('allows answering blanks, revealing, and submitting for grade', async () => {
    const fixture = await render(exercise);
    const component = fixture.componentInstance;
    component.generatePassage();
    fixture.detectChanges();

    component.userAnswers['blank_1'] = 'captain';
    component.revealBlank('blank_2');

    expect(component.answeredCount()).toBe(1);
    expect(component.isRevealed('blank_2')).toBe(true);

    component.submitGrade();
    fixture.detectChanges();

    expect(component.phase()).toBe('GRADED');
    expect(component.gradeResult()?.score).toBe(1);
    expect(component.gradeResult()?.accuracy).toBe(50);
    expect(fixture.nativeElement.textContent).toContain('Reading Complete!');
  });
});

async function render(
  exercise: ReadingExerciseDto,
  apiOverrides: Partial<{
    createReadingJob: ReturnType<typeof vi.fn>;
    gradeReadingExercise: ReturnType<typeof vi.fn>;
  }> = {},
): Promise<ComponentFixture<ReadingPage>> {
  const mockApi = {
    createReadingJob: apiOverrides.createReadingJob ?? vi.fn().mockReturnValue(of(exercise)),
    gradeReadingExercise: apiOverrides.gradeReadingExercise ?? vi.fn().mockReturnValue(
      of({
        exerciseId: exercise.id,
        score: 1,
        total: 2,
        accuracy: 50,
        results: [
          { blankId: 'blank_1', correct: true, revealed: false, expectedWord: 'captain', userAnswer: 'captain' },
          { blankId: 'blank_2', correct: false, revealed: true, expectedWord: 'beat', userAnswer: '' },
        ],
      }),
    ),
  };

  await TestBed.configureTestingModule({
    imports: [ReadingPage],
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

  const fixture = TestBed.createComponent(ReadingPage);
  fixture.detectChanges();
  return fixture;
}
