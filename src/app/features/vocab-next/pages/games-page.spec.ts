import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { provideTransloco, TranslocoLoader } from '@jsverse/transloco';
import { of, throwError } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { VocabularyNextApi } from '../api/vocabulary-next.api';
import { WordDto } from '../api/vocabulary-next.models';
import { StudyAudio } from '../audio/study-audio';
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
          comboHint: 'Streak multiplier, from x1 up to x5. A miss resets it to x1.',
          playNow: 'Play',
          howToPlay: 'How to play',
          closeGuide: 'Close',
          badges: { featured: 'Featured', new: 'New' },
          playAgainNamed: 'Play {{game}} again',
          keyboardHint: 'Cloze and missiles: keys 1-4.',
          keyboardHintGames: 'Scramble: type letters.',
          feedback: {
            correct: 'Correct: {{answer}}. +{{points}} · combo x{{combo}}',
            correctDetail: 'Correct: {{answer}}. +{{points}} · combo x{{combo}}. {{detail}}',
            wrong: 'Not quite. Correct answer: {{answer}}',
            wrongDetail: 'Not quite. Correct answer: {{answer}}. {{detail}}',
            timeout: "Time's up. Correct answer: {{answer}}",
            timeoutDetail: "Time's up. Correct answer: {{answer}}. {{detail}}",
            match: 'Matched {{word}} — {{meaning}}. Combo x{{combo}}',
            mismatch: 'Not a pair: {{word}} / {{meaning}}. Try again.',
            scrambleWrong: 'Not quite. The word is {{answer}}.',
          },
          summary: {
            needsReviewTitle: 'Words to review',
            noMissed: 'No misses this round.',
            reviewMissed: 'Review missed words ({{count}})',
            correctTag: 'Correct',
            reviewTag: 'Needs review',
          },
          time: 'Time',
          lives: 'Lives',
          playAgain: 'Play again',
          changeGame: 'Change game',
          gameComplete: 'Game complete!',
          yourScore: 'Your score:',
          accuracy: 'Accuracy:',
          notEnoughWords: 'Not enough words',
          exit: 'Exit',
          bestScore: 'Best',
          shooter: {
            title: 'Word Shooter',
            desc: 'Shoot asteroids',
            blurb: 'Type the falling word.',
            meta: 'Typing',
            steps: { 1: 'Read the clue.', 2: 'Type the word.', 3: 'Keep the combo.' },
            missFeedback: 'Impact! Correct word: {{answer}}',
            hitFeedback: 'Destroyed: {{word}}! +{{points}} · combo x{{combo}}',
            configTitle: 'Prepare',
            configLead: 'Choose settings.',
            customizeTitle: 'Customize',
            customizeDone: 'Done',
            understood: 'Got it',
            configSummary: '{{count}} words · {{direction}}',
            start: 'Start',
            go: 'Go',
            pause: 'Pause',
            paused: 'Paused',
            pausedBackground: 'Paused because the tab was hidden',
            resume: 'Resume',
            exitTitle: 'Leave this round?',
            exitBody: 'Current score will not be saved.',
            keepPlaying: 'Keep playing',
            confirmExit: 'Back to lobby',
            turretLabel: 'Type a word to fire',
            asteroidLabel: 'Shoot asteroid. Clue: {{clue}}',
            livesLabel: '{{count}} lives left',
            modeLabel: 'Game mode',
            howToLead: 'Choose a practice style.',
            poolReady: 'This set has {{count}} words.',
            meaning: {
              name: 'Meaning blast',
              steps: {
                1: 'Read the English word.',
                2: 'Choose the meaning.',
                3: 'Reach the level target.',
              },
              answerCount: 'Answer count',
              speed: 'Speed',
              slow: 'Slow',
              medium: 'Medium',
              fast: 'Fast',
              duration: 'Level length',
              notEnoughMeanings: 'Needs {{count}} meanings, has {{available}}.',
              level: 'Level',
              levelReached: 'Level reached',
              levelTime: 'Seconds left',
              streak: 'Streak',
              promptLabel: 'Target word',
              targetTimer: 'Target time',
              arenaLabel: 'Meaning meteor arena',
              dangerLine: 'Defense line',
              choiceLabel: 'Answer {{index}}: {{text}}',
              correct: 'Correct: {{word}}. +{{points}}',
              wrong: 'Not quite. Correct meaning: {{answer}}. -{{points}}',
              timeout: 'Target timed out. Correct meaning: {{answer}}. -{{points}}',
              levelPassed: 'Level {{level}} cleared.',
            },
            typing: {
              name: 'Typing defense',
              steps: { 1: 'Read the meaning.', 2: 'Type the word.', 3: 'Keep the combo.' },
            },
            summary: {
              meaning: 'Meaning blast · level {{level}} · {{result}}',
              typing: 'Typing defense',
              passed: 'target reached',
              failed: 'target missed',
            },
          },
          typingDefense: {
            title: 'Vocabulary Frontline',
            blurb: 'Type the English word before impact.',
            meta: 'Keyboard survival',
            steps: { 1: 'Lock a target.', 2: 'Type the word.', 3: 'Protect the ship.' },
            commandTitle: 'Typing command deck',
            lockedTarget: 'Locked target',
            lockHint: 'Type a first letter.',
            cancelTarget: 'cancel target',
            correctLetter: 'correct a character',
            inputPlaceholder: 'Type to fire',
            softMiss: 'Wrong character.',
            desktopLabel: 'keyboard optimized',
            characterAccuracy: 'Character accuracy',
            perfectWords: 'Perfect words',
            recallLead: 'Recall the English word from its meaning.',
            desktopOnly: 'Physical keyboard recommended',
            recallSteps: { 1: 'Read the meaning.', 2: 'Recall and type.', 3: 'Review misses.' },
            resultLead: 'Recall-first results.',
            recallAccuracy: 'Recall accuracy',
            clueLabel: 'Meaning clue',
            impactFeedback: 'Answer: {{word}}',
            correctFeedback: 'Correct: {{word}}',
            modeLabel: 'Practice mode',
            practiceMode: 'Practice',
            survivalMode: 'Survival',
            practiceDescription: 'No lives.',
            survivalDescription: 'Three lives.',
            notEnoughData: 'Not enough data',
            independentRecall: 'Independent recall',
            needsReviewCount: 'Needs review',
            hintsUsed: 'Hints used',
            tutorialTitle: 'Guided first word',
            tutorialLock: 'Type the first letter.',
            tutorialType: 'Keep typing.',
            answerReveal: 'Answer to remember',
            continueIn: 'Continue in {{count}}',
            hint: 'Hint',
            answerProgress: 'Spelling progress',
            inputAria: 'Type the English word',
            meteorLabel: 'Lock meteor: {{meaning}}',
            compactHowTo: 'Read, recall, lock, and spell.',
          },
          quiz: {
            title: 'Speed Quiz',
            desc: 'Pick the right answer',
            blurb: 'Fill the missing word.',
            meta: 'Multiple choice',
            steps: { 1: 'Read the sentence.', 2: 'Press 1-4.', 3: 'Change the pace.' },
            timeLeft: 'Time left',
            noTimer: 'Practice \u2014 no time limit',
            paceLabel: 'Quiz pace',
            pacePractice: 'Practice',
            paceChallenge8: 'Challenge 8s',
            paceChallenge12: 'Challenge 12s',
            chooseMeaning: 'Choose the meaning of the English word',
            chooseWord: 'Choose the English word that matches the meaning',
            targetWord: 'Target word:',
            meaningPrompt: 'Meaning clue:',
            answerHint: 'Choose one answer · press keys 1–4',
            questionCount: 'Question {{current}} / {{total}}',
            roundProgress: 'Round progress',
            showPronunciation: 'Show pronunciation help',
            hidePronunciation: 'Hide pronunciation help',
            showHint: 'Show meaning hint',
            hideHint: 'Hide meaning hint',
          },
          matching: {
            title: 'Matching Pairs',
            desc: 'Match pairs',
            blurb: 'Pair words and meanings.',
            meta: 'Pairs',
            steps: { 1: 'Pick a word.', 2: 'Pick a meaning.', 3: 'Keep matching.' },
          },
          dragDrop: {
            title: 'Drag & Drop',
            desc: 'Drag words',
            blurb: 'Rebuild the letters.',
            meta: 'Letters',
            steps: { 1: 'Read the meaning.', 2: 'Type letters.', 3: 'Confirm the word.' },
          },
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
    expect(fixture.nativeElement.textContent).toContain('Vocabulary Frontline');
    expect(fixture.nativeElement.textContent).toContain('Speed Quiz');
    expect(fixture.nativeElement.textContent).toContain('Matching Pairs');
    expect(fixture.nativeElement.textContent).toContain('Drag & Drop');
    expect(fixture.nativeElement.textContent).toContain('Featured');
    // Games remain available without permanent promotional "New" badges.
    expect(fixture.nativeElement.textContent).not.toContain('New');
    const plays = [...fixture.nativeElement.querySelectorAll('button')].filter(
      (button) => button.textContent?.trim() === 'Play',
    );
    // Meaning Blast and Typing Defense are separate public games alongside the three drills.
    expect(componentGameKinds(fixture)).toEqual(['SHOOTER', 'TYPING', 'QUIZ', 'MATCHING', 'DRAG_DROP']);
    expect(plays).toHaveLength(5);
  });

  it('opens a how-to dialog and returns focus when it closes', async () => {
    const fixture = await render(words);
    const howTo = [...fixture.nativeElement.querySelectorAll('button')].find((button) =>
      button.textContent?.includes('How to play'),
    ) as HTMLButtonElement;
    howTo.focus();
    howTo.click();
    fixture.detectChanges();
    await fixture.whenStable();
    const dialog = fixture.nativeElement.querySelector('dialog') as HTMLDialogElement;
    expect(dialog).toBeTruthy();
    expect(dialog.textContent).toContain('Read the clue.');
    fixture.componentInstance.closeHowTo();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('dialog')).toBeNull();
    expect(document.activeElement).toBe(howTo);
  });

  it('renders a retryable error separately from an empty pool', async () => {
    const fixture = await render(words, {
      wordSetGamePool: vi
        .fn()
        .mockReturnValue(
          throwError(() => ({ status: 503, domainCode: 'DEPENDENCY', message: '' })),
        ),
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
    expect(component.quizFeedbackKind()).toBe('correct');
    expect(component.quizFeedbackText()).toContain(q.correctAnswer);
    expect(component.quizFeedbackText()).toContain('+100');
    expect(component.quizSecondsLeft()).toBe(8);
    expect(component.quizUnlimited()).toBe(false);
    expect(component.quizTimeLimitSeconds()).toBe(8);
  });

  it('always asks for an English word with an optional meaning hint, regardless of direction', async () => {
    const fixture = await render(words);
    const component = fixture.componentInstance;
    component.direction = 'EN_VI';
    component.startQuiz();
    fixture.detectChanges();

    const article = fixture.nativeElement.querySelector('article') as HTMLElement;
    const instruction = article.querySelector('#quiz-instruction')!;
    const choices = article.querySelector('[role="group"]')!;
    const verdict = article.querySelector('[aria-live="assertive"]')!;
    expect(instruction.textContent).toContain('Choose the English word');
    for (const question of component.quizQuestions()) {
      expect(question.isEnVi).toBe(false);
      expect(question.correctAnswer).toBe(question.word.word);
      expect(question.choices.every((choice) => words.some((word) => word.word === choice))).toBe(
        true,
      );
    }
    expect(
      instruction.compareDocumentPosition(choices) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(verdict.classList.contains('sr-only')).toBe(true);
    const support = article.querySelector('[data-quiz-support]')!;
    expect(
      choices.compareDocumentPosition(support) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(support.classList.contains('h-20')).toBe(true);
    expect(support.classList.contains('border')).toBe(false);
    expect(support.classList.contains('bg-[var(--color-surface)]')).toBe(false);
    expect(article.textContent).toContain('8 s');
    expect(article.textContent).toContain('_______');
    expect(article.textContent).toContain('press keys 1–4');
    expect(article.querySelector('[data-quiz-pronunciation]')).toBeNull();
    const help = article.querySelector('[data-quiz-hint]') as HTMLDetailsElement;
    expect(help).toBeTruthy();
    expect(help.open).toBe(false);
    help.querySelector('summary')!.click();
    expect(help.open).toBe(true);
    expect(
      article.querySelector('[aria-label="Round progress"]')?.getAttribute('aria-valuenow'),
    ).toBe('0');

    const q = component.currentQuizQuestion()!;
    component.answerQuiz(q.correctAnswer, q.correctAnswer);
    fixture.detectChanges();
    expect(
      article.querySelector('[aria-label="Round progress"]')?.getAttribute('aria-valuenow'),
    ).toBe('1');
    expect(article.querySelector('[data-quiz-support]')).toBe(support);
    expect(support.classList.contains('h-20')).toBe(true);
    expect(
      fixture.nativeElement.querySelector('[data-quiz-score] .match-score-addition')?.textContent,
    ).toBe('+100');
    fixture.destroy();
  });

  it('keeps a cloze for meaning-to-word recall without exposing the target IPA before answering', async () => {
    const fixture = await render(words);
    const component = fixture.componentInstance;
    component.direction = 'VI_EN';
    component.startQuiz();
    fixture.detectChanges();

    const article = fixture.nativeElement.querySelector('article') as HTMLElement;
    expect(article.querySelector('#quiz-instruction')?.textContent).toContain(
      'Choose the English word',
    );
    expect(article.textContent).toContain('_______');
    expect(article.querySelector('.font-ipa')).toBeNull();
    expect(article.querySelector('[data-quiz-pronunciation]')).toBeNull();
    const q = component.currentQuizQuestion()!;
    component.answerQuiz(q.correctAnswer, q.correctAnswer);
    fixture.detectChanges();
    expect(article.textContent).not.toContain('_______');
    expect(article.querySelector('[data-quiz-pronunciation]')).toBeTruthy();
    fixture.destroy();
  });

  it.each(['correct', 'wrong', 'timeout'] as const)(
    'pronounces the correct word once after %s, never before answering',
    async (outcome) => {
      const fixture = await render(words);
      const component = fixture.componentInstance;
      component.autoSpeak.set(true);
      const speak = vi.spyOn(component, 'speakWord').mockImplementation(() => {});
      component.startQuiz();
      expect(speak).not.toHaveBeenCalled();
      const q = component.currentQuizQuestion()!;
      const choice =
        outcome === 'correct'
          ? q.correctAnswer
          : outcome === 'timeout'
            ? '__TIMEOUT__'
            : q.choices.find((item) => item !== q.correctAnswer)!;
      component.answerQuiz(choice, q.correctAnswer);
      component.answerQuiz(choice, q.correctAnswer);
      expect(speak).toHaveBeenCalledExactlyOnceWith(q.word);
      fixture.destroy();
    },
  );

  it('resets the meaning hint for each question and respects disabled auto pronunciation', async () => {
    vi.useFakeTimers();
    const fixture = await render(words);
    const component = fixture.componentInstance;
    component.autoSpeak.set(false);
    const speak = vi.spyOn(component, 'speakWord').mockImplementation(() => {});
    component.startQuiz();
    fixture.detectChanges();
    const help = fixture.nativeElement.querySelector('[data-quiz-hint]') as HTMLDetailsElement;
    help.open = true;
    const q = component.currentQuizQuestion()!;
    component.answerQuiz(q.correctAnswer, q.correctAnswer);
    fixture.detectChanges();
    expect(speak).not.toHaveBeenCalled();
    expect(fixture.nativeElement.querySelector('[data-quiz-hint]')).toBeNull();
    expect(fixture.nativeElement.querySelector('.font-ipa')).toBeTruthy();
    vi.advanceTimersByTime(3000);
    fixture.detectChanges();
    expect(
      (fixture.nativeElement.querySelector('[data-quiz-hint]') as HTMLDetailsElement).open,
    ).toBe(false);
    fixture.destroy();
  });

  it('does not start a countdown in practice and uses 12s in the longer challenge', async () => {
    vi.useFakeTimers();
    const fixture = await render(words);
    const component = fixture.componentInstance;
    component.direction = 'EN_VI';

    component.quizPace = 'practice';
    component.startQuiz();
    fixture.detectChanges();
    expect(component.quizUnlimited()).toBe(true);
    expect(fixture.nativeElement.textContent).toContain('Practice');
    vi.advanceTimersByTime(9000);
    expect(component.quizSelectedChoice()).toBeNull();
    expect(component.quizIndex()).toBe(0);

    component.quizPace = 'challenge12';
    component.startQuiz();
    fixture.detectChanges();
    expect(component.quizSecondsLeft()).toBe(12);
    expect(component.quizTimeLimitSeconds()).toBe(12);
    vi.advanceTimersByTime(12000);
    expect(component.quizFeedbackKind()).toBe('timeout');
    expect(component.quizSelectedChoice()).toBe('__TIMEOUT__');
  });

  it('shows the correct answer and keeps the quiz prompt readable after a miss', async () => {
    vi.useFakeTimers();
    const fixture = await render(words);
    const component = fixture.componentInstance;
    component.direction = 'EN_VI';
    component.startQuiz();
    fixture.detectChanges();

    const q = component.currentQuizQuestion()!;
    const wrongChoice = q.choices.find((choice) => choice !== q.correctAnswer)!;
    component.answerQuiz(wrongChoice, q.correctAnswer);
    fixture.detectChanges();

    expect(component.quizFeedbackKind()).toBe('wrong');
    expect(fixture.nativeElement.textContent).toContain(`Correct answer: ${q.correctAnswer}`);
    expect(fixture.nativeElement.querySelector('[aria-live="assertive"]')).toBeTruthy();
    expect(component.quizIndex()).toBe(0);

    vi.advanceTimersByTime(1100);
    expect(component.quizIndex()).toBe(0);
    vi.advanceTimersByTime(700);
    expect(component.quizIndex()).toBe(1);
    expect(component.quizFeedbackText()).toBe('');
  });

  it('shares matching row tracks across both columns and exposes selection without heavy borders', async () => {
    const fixture = await render(words);
    const component = fixture.componentInstance;
    component.startMatching();
    fixture.detectChanges();
    const board = fixture.nativeElement.querySelector('[data-match-board]') as HTMLElement;
    const columns = [...board.querySelectorAll('[data-match-column]')] as HTMLElement[];
    expect(columns).toHaveLength(2);
    for (const column of columns) {
      expect(column.classList.contains('grid-rows-subgrid')).toBe(true);
      expect(column.style.gridRowEnd).toBe('span 5');
      for (const button of column.querySelectorAll('button')) {
        expect(button.classList.contains('border-b-4')).toBe(false);
        expect(button.getAttribute('aria-pressed')).toBe('false');
      }
    }
    const wordCard = component.visibleWordCards()[0];
    component.clickMatchCard(wordCard);
    fixture.detectChanges();
    expect(columns[0].querySelector('button')?.getAttribute('aria-pressed')).toBe('true');
    fixture.destroy();
  });

  it('shows an out-of-flow score addition instead of a feedback banner', async () => {
    const fixture = await render(words);
    const component = fixture.componentInstance;
    component.startMatching();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[data-match-feedback-slot]')).toBeNull();
    expect(fixture.nativeElement.querySelector('.match-score-addition')).toBeNull();
    const word = component.visibleWordCards()[0];
    const meaning = component.visibleMeaningCards().find((card) => card.pairId === word.pairId)!;
    component.clickMatchCard(word);
    component.clickMatchCard(meaning);
    fixture.detectChanges();
    const addition = fixture.nativeElement.querySelector(
      '[data-match-score] .match-score-addition',
    ) as HTMLElement;
    expect(addition.textContent).toBe('+100');
    expect(addition.classList.contains('absolute')).toBe(true);
    const region = fixture.nativeElement.querySelector('[role="status"]') as HTMLElement;
    expect(region.classList.contains('sr-only')).toBe(true);
    expect(region.textContent).toContain(word.text);
    component.matchFeedbackKind.set(null);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.match-score-addition')).toBeNull();
    fixture.destroy();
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
    expect(component.matchFeedbackKind()).toBe('correct');
    expect(component.matchFeedbackText()).toContain('apple');
    expect(component.matchFeedbackText()).toContain('qua tao');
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

  it('pauses, confirms exit, and replays the same shooter config without a stale callback', async () => {
    vi.useFakeTimers();
    const fixture = await render(words);
    const component = fixture.componentInstance;
    component.wordsPerGame = 10;
    component.direction = 'EN_VI';
    component.startShooter('TYPING_DEFENSE');
    component.beginShooterCountdown();
    await vi.advanceTimersByTimeAsync(3400);
    const elapsed = component.elapsedSeconds();
    component.pauseShooter('USER');
    await vi.advanceTimersByTimeAsync(2000);
    expect(component.shooterPhase()).toBe('PAUSED');
    expect(component.elapsedSeconds()).toBe(elapsed);
    component.resumeShooter();

    component.requestShooterExit();
    expect(component.shooterPhase()).toBe('EXIT_CONFIRM');
    component.cancelShooterExit();
    expect(component.shooterPhase()).toBe('PLAYING');
    component.requestShooterExit();
    component.confirmShooterExit();
    expect(component.gameKind()).toBe('MENU');

    component.wordsPerGame = 30;
    component.direction = 'VI_EN';
    component.restartCurrentGame();
    expect(component.wordsPerGame).toBe(10);
    expect(component.direction).toBe('EN_VI');
    expect(component.score()).toBe(0);
    await vi.advanceTimersByTimeAsync(5000);
    expect(component.shooterPhase()).toBe('PLAYING');
    expect(component.gameKind()).toBe('TYPING');
  });

  it('restarts the same game from the summary and names it on the replay button', async () => {
    const fixture = await render(words);
    const component = fixture.componentInstance;
    component.startQuiz();
    component['finishGame']();
    fixture.detectChanges();

    expect(component.gameKind()).toBe('SUMMARY');
    expect(fixture.nativeElement.textContent).toContain('Play again');
    expect(component.playAgainLabel()).toContain('Speed Quiz');

    component.restartCurrentGame();
    expect(component.gameKind()).toBe('QUIZ');
    expect(component.score()).toBe(0);
    expect(component.quizIndex()).toBe(0);
  });

  it('reviews only missed quiz words and hides the action when nothing was missed', async () => {
    const fixture = await render(words);
    const component = fixture.componentInstance;
    component.direction = 'EN_VI';
    component.wordsPerGame = 4;
    component.startQuiz();

    const first = component.currentQuizQuestion()!;
    const wrong = first.choices.find((choice) => choice !== first.correctAnswer)!;
    component.answerQuiz(wrong, first.correctAnswer);
    const missedId = first.word.id;

    component['finishGame']();
    fixture.detectChanges();
    expect(component.missedWordCount()).toBe(1);
    expect(fixture.nativeElement.textContent).toContain('Words to review');
    expect(fixture.nativeElement.textContent).toContain('Needs review');
    expect(fixture.nativeElement.textContent).toContain('Review missed words (1)');

    component.reviewMissedWords();
    expect(component.gameKind()).toBe('QUIZ');
    expect(component.quizQuestions().map((q) => q.word.id)).toEqual([missedId]);
    expect(component.score()).toBe(0);

    component.answerQuiz(
      component.currentQuizQuestion()!.correctAnswer,
      component.currentQuizQuestion()!.correctAnswer,
    );
    component['finishGame']();
    fixture.detectChanges();
    expect(component.missedWordCount()).toBe(0);
    expect(fixture.nativeElement.textContent).toContain('No misses this round.');
    expect(fixture.nativeElement.textContent).not.toContain('Review missed words');
    component.reviewMissedWords();
    expect(component.gameKind()).toBe('SUMMARY');
  });

  it('builds words with 3D letter tiles and ghost slots in Word Scramble', async () => {
    const fixture = await render(words);
    const component = fixture.componentInstance;

    component.startDragDrop();
    expect(component.scrambleTiles().length).toBeGreaterThan(0);
    component.giveScrambleHint();
    expect(component.scrambleSelectedIndices().length).toBe(1);
    component.popScrambleLetter();
    expect(component.scrambleSelectedIndices().length).toBe(0);
  });

  it('plays meaning blast from its own config and keeps that config on replay', async () => {
    vi.useFakeTimers();
    const fixture = await render(words);
    const component = fixture.componentInstance;
    component.startShooter();
    component.setShooterMode('MEANING_BLAST');
    component.meaningAnswerCount = 3;
    component.meaningSpeed = 'SLOW';
    component.meaningDuration = 30;
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Read the English word.');

    component.beginShooterCountdown();
    await vi.advanceTimersByTimeAsync(3000);
    expect(component.shooterPhase()).toBe('PLAYING');
    expect(component.meaningChoices()).toHaveLength(3);
    expect(component.meaningChoices().filter((choice) => choice.correct)).toHaveLength(1);
    expect(component.fallingAsteroids()).toHaveLength(0);
    // No detectChanges after countdown: logical answers must work before the arena is painted.
    expect(Object.keys(component.meaningMeteorMotions())).toHaveLength(3);

    const correct = component.meaningChoices().find((choice) => choice.correct)!;
    component.selectMeaningOption(correct.id);
    expect(component.score()).toBe(5);
    expect(component.meaningStreak()).toBe(1);
    const staleId = correct.id;
    component.selectMeaningOption(staleId);
    expect(component.score()).toBe(5);

    component.pauseShooter('USER');
    const remaining = component.meaningRemainingMs();
    await vi.advanceTimersByTimeAsync(5000);
    expect(component.meaningRemainingMs()).toBe(remaining);
    expect(component.meaningResolving()).toBe(true);
    component.resumeShooter();
    expect(component.meaningResolving()).toBe(true);
    expect(component.meaningChoices()).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(800);
    expect(component.meaningResolving()).toBe(false);
    expect(component.meaningChoices().length).toBeGreaterThan(0);
    expect(component.shooterPhase()).toBe('PLAYING');

    component['finishShooterRun']('wrong');
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Meaning blast');
    expect(fixture.nativeElement.textContent).toContain('target missed');
    component.meaningAnswerCount = 7;
    component.restartCurrentGame();
    expect(component.shooterMode()).toBe('MEANING_BLAST');
    expect(component.meaningAnswerCount).toBe(3);
    expect(component.meaningSpeed).toBe('SLOW');
    expect(component.meaningDuration).toBe(30);

    component.bestScores.set({
      ...component.bestScores(),
      SHOOTER_MEANING_BLAST: 12,
      SHOOTER_TYPING_DEFENSE: 800,
    });
    expect(component.lobbyBest('SHOOTER')).toBe(12);
    component.setShooterMode('TYPING_DEFENSE');
    expect(component.lobbyBest('SHOOTER')).toBe(800);
  });

  it('exits to menu when exitGame is called or Escape is pressed', async () => {
    const fixture = await render(words);
    const component = fixture.componentInstance;

    component.startQuiz();
    expect(component.gameKind()).toBe('QUIZ');

    component.onKeyDown(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(component.gameKind()).toBe('MENU');
  });
});

afterEach(() => {
  vi.useRealTimers();
  TestBed.resetTestingModule();
});

function componentGameKinds(fixture: ComponentFixture<GamesPage>) {
  return fixture.componentInstance.gameCatalog.map((game) => game.kind);
}

async function render(
  words: WordDto[],
  apiOverrides: Partial<{
    wordSetGamePool: ReturnType<typeof vi.fn>;
    collectionBySlug: ReturnType<typeof vi.fn>;
    collectionGamePool: ReturnType<typeof vi.fn>;
  }> = {},
): Promise<ComponentFixture<GamesPage>> {
  const mockApi = {
    wordSetGamePool:
      apiOverrides.wordSetGamePool ??
      vi.fn().mockReturnValue(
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
      {
        provide: StudyAudio,
        useValue: { play: vi.fn(), speak: vi.fn(), stop: vi.fn() },
      },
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
