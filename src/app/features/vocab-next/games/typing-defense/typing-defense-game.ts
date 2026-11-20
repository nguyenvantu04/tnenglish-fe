import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  HostListener,
  OnDestroy,
  computed,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { DropdownDefaultsDirective } from '../../../../shared/directives/dropdown-defaults';
import { FormsModule } from '@angular/forms';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { NgSelectComponent } from '@ng-select/ng-select';
import { StrokeIcon } from '../../../../shared/components/stroke-icon/stroke-icon';
import { ArcadeMeteor } from '../space-assets/arcade-meteor';
import { ArcadeShip } from '../space-assets/arcade-ship';
import { WordDto } from '../../api/vocabulary-next.models';
import { StudyAudio } from '../../audio/study-audio';

interface TypingMeteor {
  id: string;
  word: WordDto;
  x: number;
  y: number;
  speed: number;
  progress: number;
  mistakes: number;
  hints: number;
  status: 'ACTIVE' | 'EXPLODING';
}

interface RecallResult {
  word: WordDto;
  correct: boolean;
  mistakes: number;
  hints: number;
}

type Screen = 'CONFIG' | 'COUNTDOWN' | 'PLAYING' | 'PAUSED' | 'EXIT_CONFIRM' | 'REVEAL' | 'RESULT';
type Pace = 'SLOW' | 'MEDIUM' | 'FAST';
type RecallMode = 'PRACTICE' | 'SURVIVAL';

@Component({
  selector: 'app-typing-defense-game',
  standalone: true,
  imports: [
    DropdownDefaultsDirective,
    FormsModule,
    TranslocoDirective,
    NgSelectComponent,
    StrokeIcon,
    ArcadeMeteor,
    ArcadeShip,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './typing-defense-game.html',
})
export class TypingDefenseGame implements OnDestroy {
  readonly words = input.required<WordDto[]>();
  readonly leave = output<void>();
  readonly finished = output<number>();

  private readonly audio = inject(StudyAudio);
  private readonly transloco = inject(TranslocoService);
  private readonly typingInput = viewChild<ElementRef<HTMLInputElement>>('typingInput');
  private readonly activeLang = toSignal(this.transloco.langChanges$, {
    initialValue: this.transloco.getActiveLang(),
  });

  readonly wordCountOptions = [
    { value: 10, label: '10' },
    { value: 20, label: '20' },
    { value: 30, label: '30' },
  ];

  readonly paceOptions = computed(() => {
    this.activeLang();
    return [
      {
        value: 'SLOW' as Pace,
        label: this.transloco.translate('vocabNext.games.shooter.meaning.slow'),
      },
      {
        value: 'MEDIUM' as Pace,
        label: this.transloco.translate('vocabNext.games.shooter.meaning.medium'),
      },
      {
        value: 'FAST' as Pace,
        label: this.transloco.translate('vocabNext.games.shooter.meaning.fast'),
      },
    ];
  });

  readonly screen = signal<Screen>('CONFIG');
  readonly exitReturnScreen = signal<'PLAYING' | 'PAUSED'>('PLAYING');
  readonly wordCount = signal(10);
  readonly pace = signal<Pace>('SLOW');
  readonly mode = signal<RecallMode>('PRACTICE');
  readonly lives = signal(3);
  readonly score = signal(0);
  readonly combo = signal(0);
  readonly maxCombo = signal(0);
  readonly countdown = signal(3);
  readonly meteors = signal<TypingMeteor[]>([]);
  readonly lockedId = signal<string | null>(null);
  readonly feedback = signal<'CORRECT' | 'MISS' | 'IMPACT' | null>(null);
  readonly feedbackWord = signal('');
  readonly shot = signal<{ id: number; x: number; y: number; hit: boolean } | null>(null);
  readonly results = signal<RecallResult[]>([]);
  readonly characterCorrect = signal(0);
  readonly characterMistakes = signal(0);
  readonly perfectWords = signal(0);
  readonly elapsedMs = signal(0);
  readonly destroyed = signal(0);
  readonly hintsUsed = signal(0);
  readonly tutorialActive = signal(true);
  readonly tutorialCompleted = signal(false);
  readonly impactReveal = signal<WordDto | null>(null);
  readonly impactCountdown = signal(0);
  readonly hintLevel = signal(0);
  readonly lockAssistUntil = signal(0);
  readonly howToOpen = signal(false);

  readonly lockedMeteor = computed(
    () =>
      this.meteors().find(
        (meteor) => meteor.id === this.lockedId() && meteor.status === 'ACTIVE',
      ) ?? null,
  );
  readonly shipAngle = computed(() => {
    const active = this.meteors().filter((meteor) => meteor.status === 'ACTIVE');
    const nearest = [...active].sort((a, b) => b.y - a.y)[0] ?? null;
    const target = this.lockedMeteor() ?? this.shot() ?? nearest;
    if (!target) return 0;
    const dx = (target.x - 50) * 1.65;
    const dy = Math.max(8, 90 - target.y);
    return Math.round(Math.max(-58, Math.min(58, (Math.atan2(dx, dy) * 180) / Math.PI)));
  });
  readonly typedAnswer = computed(() => {
    const meteor = this.lockedMeteor();
    return meteor ? meteor.word.word.slice(0, meteor.progress) : '';
  });
  readonly answerMask = computed(() => {
    const meteor = this.lockedMeteor();
    if (!meteor) return '';
    const typed = meteor.word.word.slice(0, meteor.progress);
    return `${typed}${Array.from({ length: meteor.word.word.length - meteor.progress }, () => '_').join(' ')}`;
  });
  readonly typedCharacterCount = computed(() => this.characterCorrect() + this.characterMistakes());
  readonly characterAccuracy = computed(() => {
    const total = this.typedCharacterCount();
    return total > 0 ? Math.round((this.characterCorrect() / total) * 100) : null;
  });
  readonly recallAccuracy = computed(() => {
    const total = this.results().length;
    const independent = this.results().filter(
      (result) => result.correct && result.hints === 0,
    ).length;
    return total > 0 ? Math.round((independent / total) * 100) : null;
  });
  readonly wpm = computed(() => {
    if (this.characterCorrect() < 10 || this.elapsedMs() < 5000) return null;
    const minutes = this.elapsedMs() / 60000;
    return Math.round(this.characterCorrect() / 5 / minutes);
  });
  readonly missedWords = computed(() => this.results().filter((result) => !result.correct));
  readonly reviewWords = computed(() =>
    this.results().filter((result) => !result.correct || result.hints > 0),
  );
  readonly recalledWords = computed(() => this.results().filter((result) => result.correct));
  readonly independentRecallCount = computed(
    () => this.results().filter((result) => result.correct && result.hints === 0).length,
  );
  readonly hintedWordCount = computed(
    () => this.results().filter((result) => result.hints > 0).length,
  );
  readonly hintText = computed(() => {
    const meteor = this.lockedMeteor();
    if (!meteor || this.hintLevel() === 0) return '';
    const word = meteor.word.word;
    if (this.hintLevel() === 3) return word;
    const extra = this.hintLevel() === 1 ? 1 : Math.max(2, Math.ceil(word.length / 3));
    const visibleUntil = Math.min(word.length, meteor.progress + extra);
    return Array.from(word, (char, index) => {
      if (!/[a-zA-Z]/.test(char)) return char;
      return index < visibleUntil ? char : '_';
    }).join('');
  });

  private queue: WordDto[] = [];
  private frame: number | null = null;
  private lastFrameAt = 0;
  private spawnElapsed = 0;
  private activeStartedAt = 0;
  private activeAccumulatedMs = 0;
  private uid = 0;
  private revealTimer: number | null = null;
  private countdownTimer: number | null = null;

  setWordCount(value: string | number): void {
    this.wordCount.set(Number(value));
  }

  setPace(value: string): void {
    if (value === 'SLOW' || value === 'MEDIUM' || value === 'FAST') this.pace.set(value);
  }

  setMode(value: RecallMode): void {
    this.mode.set(value);
  }

  openHowTo(): void {
    this.howToOpen.set(true);
  }

  closeHowTo(): void {
    this.howToOpen.set(false);
  }

  start(): void {
    const candidates = this.shuffle(
      this.words().filter((word) => word.word.trim() && word.meaning?.trim()),
    ).slice(0, this.wordCount());
    if (candidates.length < 4) return;
    this.stopLoop();
    this.clearTimers();
    this.queue = candidates;
    this.lives.set(this.mode() === 'PRACTICE' ? 0 : 3);
    this.score.set(0);
    this.combo.set(0);
    this.maxCombo.set(0);
    this.results.set([]);
    this.characterCorrect.set(0);
    this.characterMistakes.set(0);
    this.perfectWords.set(0);
    this.destroyed.set(0);
    this.hintsUsed.set(0);
    this.hintLevel.set(0);
    this.tutorialActive.set(true);
    this.tutorialCompleted.set(false);
    this.impactReveal.set(null);
    this.elapsedMs.set(0);
    this.activeAccumulatedMs = 0;
    this.meteors.set([]);
    this.lockedId.set(null);
    this.countdown.set(3);
    this.screen.set('COUNTDOWN');
    this.runCountdown();
  }

  requestLeave(): void {
    if (this.screen() === 'CONFIG' || this.screen() === 'RESULT' || this.screen() === 'REVEAL') {
      this.leave.emit();
      return;
    }
    if (this.screen() === 'PLAYING') {
      this.activeAccumulatedMs += Math.max(0, performance.now() - this.activeStartedAt);
      this.elapsedMs.set(this.activeAccumulatedMs);
      this.stopLoop();
      this.exitReturnScreen.set('PLAYING');
    } else {
      this.exitReturnScreen.set('PAUSED');
    }
    this.screen.set('EXIT_CONFIRM');
    this.audio.stop();
  }

  cancelLeave(): void {
    if (this.screen() !== 'EXIT_CONFIRM') return;
    if (this.exitReturnScreen() === 'PAUSED') {
      this.screen.set('PAUSED');
      return;
    }
    this.screen.set('PLAYING');
    this.activeStartedAt = performance.now();
    this.lastFrameAt = this.activeStartedAt;
    this.startLoop();
    queueMicrotask(() => this.typingInput()?.nativeElement.focus());
  }

  confirmLeave(): void {
    this.stopLoop();
    this.clearTimers();
    this.audio.stop();
    this.leave.emit();
  }

  pause(): void {
    if (this.screen() !== 'PLAYING') return;
    this.activeAccumulatedMs += Math.max(0, performance.now() - this.activeStartedAt);
    this.elapsedMs.set(this.activeAccumulatedMs);
    this.screen.set('PAUSED');
    this.stopLoop();
    this.audio.stop();
  }

  resume(): void {
    if (this.screen() !== 'PAUSED') return;
    this.screen.set('PLAYING');
    this.activeStartedAt = performance.now();
    this.lastFrameAt = this.activeStartedAt;
    this.startLoop();
    queueMicrotask(() => this.typingInput()?.nativeElement.focus());
  }

  lockMeteor(id: string): void {
    if (this.screen() !== 'PLAYING') return;
    const meteor = this.meteors().find((item) => item.id === id && item.status === 'ACTIVE');
    if (!meteor) return;
    this.lockedId.set(id);
    this.hintLevel.set(meteor.hints);
    this.lockAssistUntil.set(performance.now() + 700);
    this.feedback.set(null);
    queueMicrotask(() => this.typingInput()?.nativeElement.focus());
  }

  useHint(): void {
    const meteor = this.lockedMeteor();
    if (!meteor || this.screen() !== 'PLAYING') return;
    const nextLevel = Math.min(3, this.hintLevel() + 1);
    if (nextLevel === this.hintLevel()) return;
    this.hintLevel.set(nextLevel);
    this.meteors.update((items) =>
      items.map((item) => (item.id === meteor.id ? { ...item, hints: nextLevel } : item)),
    );
    this.hintsUsed.update((value) => value + 1);
    this.combo.set(0);
    if (nextLevel === 2) this.audio.speak(meteor.word.word, 'en-US');
    if (nextLevel === 3) {
      this.results.update((items) => [
        ...items,
        { word: meteor.word, correct: false, mistakes: meteor.mistakes, hints: nextLevel },
      ]);
      this.feedback.set('IMPACT');
      this.feedbackWord.set(meteor.word.word);
      this.meteors.update((items) => items.filter((item) => item.id !== meteor.id));
      this.lockedId.set(null);
      this.hintLevel.set(0);
      if (this.tutorialActive()) {
        this.tutorialActive.set(false);
        this.tutorialCompleted.set(true);
      }
      this.pauseForReveal(meteor.word);
    }
  }

  cancelLock(): void {
    const id = this.lockedId();
    if (!id) return;
    this.meteors.update((items) =>
      items.map((meteor) => (meteor.id === id ? { ...meteor, progress: 0 } : meteor)),
    );
    this.lockedId.set(null);
    this.hintLevel.set(0);
    this.feedback.set(null);
  }

  backspace(): void {
    const id = this.lockedId();
    if (!id) return;
    this.meteors.update((items) =>
      items.map((meteor) =>
        meteor.id === id && meteor.progress > 0
          ? { ...meteor, progress: meteor.progress - 1 }
          : meteor,
      ),
    );
  }

  meteorMask(meteor: TypingMeteor): string {
    return Array.from(meteor.word.word.slice(meteor.progress), (char) =>
      /[a-zA-Z]/.test(char) ? '_' : char,
    ).join('');
  }

  meteorSeed(id: string): number {
    let hash = 0;
    for (const character of id) hash = (hash * 31 + character.charCodeAt(0)) % 10007;
    return hash;
  }

  meteorVariant(id: string): 0 | 1 | 2 {
    return (this.meteorSeed(id) % 3) as 0 | 1 | 2;
  }

  onInputKeydown(event: KeyboardEvent): void {
    event.stopPropagation();
    this.handleKey(event);
  }

  @HostListener('window:keydown', ['$event'])
  onWindowKeydown(event: KeyboardEvent): void {
    this.handleKey(event);
  }

  private handleKey(event: KeyboardEvent): void {
    if (event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      if (this.howToOpen()) {
        this.closeHowTo();
        return;
      }
      if (this.lockedId()) this.cancelLock();
      else if (this.screen() === 'PLAYING') this.pause();
      else if (this.screen() === 'PAUSED') this.resume();
      return;
    }
    if (event.key === 'Backspace' && this.screen() === 'PLAYING') {
      event.preventDefault();
      this.backspace();
      return;
    }
    if (event.key === 'Enter' && this.screen() === 'CONFIG') {
      event.preventDefault();
      this.start();
      return;
    }
    if (this.screen() !== 'PLAYING' || event.key.length !== 1 || !/[a-zA-Z]/.test(event.key)) {
      return;
    }
    event.preventDefault();
    this.typeCharacter(event.key.toLowerCase());
  }

  private typeCharacter(char: string): void {
    let target = this.lockedMeteor();
    if (!target) {
      target = [...this.meteors()]
        .filter(
          (meteor) =>
            meteor.status === 'ACTIVE' &&
            meteor.progress === 0 &&
            meteor.word.word[0]?.toLowerCase() === char,
        )
        .sort((a, b) => b.y - a.y)[0];
      if (!target) {
        this.registerSoftMiss('');
        return;
      }
      this.lockedId.set(target.id);
    }

    const answer = target.word.word;
    const expectedIndex = this.skipSeparators(answer, target.progress);
    const expected = answer[expectedIndex]?.toLowerCase();
    if (char !== expected) {
      this.meteors.update((items) =>
        items.map((meteor) =>
          meteor.id === target!.id ? { ...meteor, mistakes: meteor.mistakes + 1 } : meteor,
        ),
      );
      this.registerSoftMiss(target.word.word);
      return;
    }

    this.characterCorrect.update((value) => value + 1);
    const nextProgress = this.skipSeparators(answer, expectedIndex + 1);
    this.fireAt(target, true);
    if (nextProgress >= target.word.word.length) {
      this.completeWord(target);
      return;
    }
    this.meteors.update((items) =>
      items.map((meteor) =>
        meteor.id === target!.id ? { ...meteor, progress: nextProgress } : meteor,
      ),
    );
    this.feedback.set(null);
  }

  private registerSoftMiss(word: string): void {
    if (!word) return;
    this.characterMistakes.update((value) => value + 1);
    this.combo.set(0);
    this.feedback.set('MISS');
    this.feedbackWord.set(word);
    this.fireAt(this.lockedMeteor(), false);
  }

  private completeWord(target: TypingMeteor): void {
    const urgency = Math.max(0, Math.round((82 - target.y) * 0.4));
    const perfect = target.mistakes === 0 && target.hints === 0;
    const nextCombo = this.combo() + 1;
    const multiplier = 1 + Math.min(Math.max(nextCombo - 1, 0), 10) * 0.1;
    const hintPenalty = target.hints === 0 ? 0 : target.hints === 1 ? 15 : 35;
    const points = Math.max(
      0,
      Math.round(
        (20 + target.word.word.length * 5 + urgency + (perfect ? 25 : 0)) * multiplier -
          hintPenalty,
      ),
    );
    this.score.update((value) => value + points);
    this.combo.set(nextCombo);
    this.maxCombo.update((value) => Math.max(value, nextCombo));
    this.destroyed.update((value) => value + 1);
    if (perfect) this.perfectWords.update((value) => value + 1);
    this.results.update((items) => [
      ...items,
      {
        word: target.word,
        correct: true,
        mistakes: target.mistakes,
        hints: target.hints,
      },
    ]);
    this.feedback.set('CORRECT');
    this.feedbackWord.set(target.word.word);
    this.meteors.update((items) =>
      items.map((meteor) =>
        meteor.id === target.id
          ? { ...meteor, progress: target.word.word.length, status: 'EXPLODING' }
          : meteor,
      ),
    );
    this.lockedId.set(null);
    this.hintLevel.set(0);
    if (this.tutorialActive()) {
      this.tutorialActive.set(false);
      this.tutorialCompleted.set(true);
    }
    this.audio.speak(target.word.word, 'en-US');
    setTimeout(() => {
      this.meteors.update((items) => items.filter((meteor) => meteor.id !== target.id));
      this.spawnIfNeeded();
      this.finishIfDone();
    }, 280);
  }

  private fireAt(target: TypingMeteor | null, hit: boolean): void {
    if (!target) return;
    this.shot.set({ id: ++this.uid, x: target.x, y: target.y, hit });
    const shotId = this.uid;
    setTimeout(() => {
      if (this.shot()?.id === shotId) this.shot.set(null);
    }, 180);
  }

  private runCountdown(): void {
    if (this.countdownTimer) clearInterval(this.countdownTimer);
    this.countdownTimer = window.setInterval(() => {
      const next = this.countdown() - 1;
      this.countdown.set(next);
      if (next > 0) return;
      if (this.countdownTimer) clearInterval(this.countdownTimer);
      this.countdownTimer = null;
      this.screen.set('PLAYING');
      this.activeStartedAt = performance.now();
      this.spawnElapsed = 0;
      this.spawnIfNeeded(true);
      this.lastFrameAt = performance.now();
      this.startLoop();
      queueMicrotask(() => this.typingInput()?.nativeElement.focus());
    }, 800);
  }

  private startLoop(): void {
    this.stopLoop();
    const tick = (now: number) => {
      if (this.screen() !== 'PLAYING') {
        this.frame = null;
        return;
      }
      const delta = Math.min(0.05, Math.max(0, (now - this.lastFrameAt) / 1000));
      this.lastFrameAt = now;
      this.elapsedMs.set(this.activeAccumulatedMs + (now - this.activeStartedAt));
      this.spawnElapsed += delta * 1000;
      const impacted: TypingMeteor[] = [];
      this.meteors.update((items) =>
        items.filter((meteor) => {
          if (meteor.status !== 'ACTIVE') return true;
          const focusAssist =
            meteor.id === this.lockedId() && now < this.lockAssistUntil() ? 0.28 : 1;
          meteor.y += meteor.speed * focusAssist * delta;
          if (meteor.y >= 84) {
            if (impacted.length === 0) {
              impacted.push(meteor);
              return false;
            }
            // Resolve one landed word at a time so each answer gets a readable reveal.
            meteor.y = 80;
          }
          return true;
        }),
      );
      for (const meteor of impacted) this.impact(meteor);
      if (!this.tutorialActive() && this.spawnElapsed >= this.spawnInterval()) {
        this.spawnElapsed = 0;
        this.spawnIfNeeded();
      }
      this.finishIfDone();
      if (this.screen() === 'PLAYING') this.frame = window.requestAnimationFrame(tick);
    };
    this.frame = window.requestAnimationFrame(tick);
  }

  private impact(meteor: TypingMeteor): void {
    if (this.tutorialActive()) {
      this.meteors.update((items) =>
        items.map((item) => (item.id === meteor.id ? { ...item, y: 28 } : item)),
      );
      return;
    }
    if (this.mode() === 'SURVIVAL') {
      this.lives.update((value) => Math.max(0, value - 1));
    }
    this.combo.set(0);
    this.results.update((items) => [
      ...items,
      {
        word: meteor.word,
        correct: false,
        mistakes: meteor.mistakes,
        hints: meteor.hints,
      },
    ]);
    this.feedback.set('IMPACT');
    this.feedbackWord.set(meteor.word.word);
    if (this.lockedId() === meteor.id) {
      this.lockedId.set(null);
      this.hintLevel.set(0);
    }
    this.pauseForReveal(meteor.word);
  }

  private pauseForReveal(word: WordDto): void {
    this.activeAccumulatedMs += Math.max(0, performance.now() - this.activeStartedAt);
    this.elapsedMs.set(this.activeAccumulatedMs);
    this.stopLoop();
    this.screen.set('REVEAL');
    this.impactReveal.set(word);
    this.impactCountdown.set(2);
    this.audio.speak(word.word, 'en-US');
    if (this.revealTimer) clearInterval(this.revealTimer);
    this.revealTimer = window.setInterval(() => {
      const next = this.impactCountdown() - 1;
      this.impactCountdown.set(next);
      if (next > 0) return;
      if (this.revealTimer) clearInterval(this.revealTimer);
      this.revealTimer = null;
      this.impactReveal.set(null);
      if (
        (this.mode() === 'SURVIVAL' && this.lives() <= 0) ||
        (this.queue.length === 0 && this.meteors().length === 0)
      ) {
        this.finishRun();
        return;
      }
      this.screen.set('PLAYING');
      this.activeStartedAt = performance.now();
      this.lastFrameAt = this.activeStartedAt;
      this.spawnElapsed = 0;
      this.spawnIfNeeded();
      this.startLoop();
      queueMicrotask(() => this.typingInput()?.nativeElement.focus());
    }, 600);
  }

  private spawnIfNeeded(initial = false): void {
    const completed = this.results().length;
    const paceLimit = this.pace() === 'FAST' ? 3 : 2;
    const progressionLimit = completed < 2 ? 1 : completed < 5 ? 2 : 3;
    const maxConcurrent = this.tutorialActive() ? 1 : Math.min(paceLimit, progressionLimit);
    let active = this.meteors().filter((meteor) => meteor.status === 'ACTIVE').length;
    const desired = initial ? 1 : maxConcurrent;
    while (active < desired && this.queue.length > 0) {
      const initials = new Set(
        this.meteors()
          .filter((meteor) => meteor.status === 'ACTIVE')
          .map((meteor) => meteor.word.word[0]?.toLowerCase()),
      );
      let index = this.queue.findIndex((word) => !initials.has(word.word[0]?.toLowerCase()));
      if (index < 0) index = 0;
      const [word] = this.queue.splice(index, 1);
      const lane = ((active % maxConcurrent) + 0.5) / maxConcurrent;
      const jitter = ((this.uid * 37) % 14) - 7;
      this.meteors.update((items) => [
        ...items,
        {
          id: `typing-${++this.uid}`,
          word,
          x: Math.max(12, Math.min(88, lane * 100 + jitter)),
          y: this.tutorialActive() ? 34 : 10 + (active % 2) * 7,
          speed: this.tutorialActive() ? 0 : this.meteorSpeed(),
          progress: 0,
          mistakes: 0,
          hints: 0,
          status: 'ACTIVE',
        },
      ]);
      active += 1;
    }
  }

  private finishIfDone(): void {
    if (this.screen() !== 'PLAYING') return;
    if (
      (this.mode() === 'SURVIVAL' && this.lives() <= 0) ||
      (this.queue.length === 0 && this.meteors().length === 0)
    ) {
      this.finishRun();
    }
  }

  private finishRun(): void {
    if (this.screen() === 'PLAYING') {
      this.activeAccumulatedMs += Math.max(0, performance.now() - this.activeStartedAt);
      this.elapsedMs.set(this.activeAccumulatedMs);
    }
    this.stopLoop();
    this.clearTimers();
    this.audio.stop();
    this.screen.set('RESULT');
    this.finished.emit(this.score());
  }

  private meteorSpeed(): number {
    // The playfield ends at 84%; these speeds yield roughly 18s / 12s / 8s of recall time.
    return this.pace() === 'SLOW' ? 4.1 : this.pace() === 'FAST' ? 9.2 : 6.2;
  }

  private spawnInterval(): number {
    return this.pace() === 'SLOW' ? 4200 : this.pace() === 'FAST' ? 2400 : 3200;
  }

  private skipSeparators(word: string, index: number): number {
    let next = index;
    while (next < word.length && !/[a-zA-Z]/.test(word[next])) next += 1;
    return next;
  }

  private clearTimers(): void {
    if (this.countdownTimer) clearInterval(this.countdownTimer);
    if (this.revealTimer) clearInterval(this.revealTimer);
    this.countdownTimer = null;
    this.revealTimer = null;
  }

  private stopLoop(): void {
    if (this.frame != null) window.cancelAnimationFrame(this.frame);
    this.frame = null;
  }

  private shuffle<T>(items: readonly T[]): T[] {
    const copy = [...items];
    for (let index = copy.length - 1; index > 0; index -= 1) {
      const target = Math.floor(Math.random() * (index + 1));
      [copy[index], copy[target]] = [copy[target], copy[index]];
    }
    return copy;
  }

  ngOnDestroy(): void {
    this.stopLoop();
    this.clearTimers();
    this.audio.stop();
  }
}
