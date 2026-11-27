import { DOCUMENT } from '@angular/common';
import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  HostListener,
  inject,
  input,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { defer, map, tap, timeout } from 'rxjs';
import { TranslocoDirective } from '@jsverse/transloco';
import { DialogModule } from 'primeng/dialog';
import { ButtonModule } from 'primeng/button';
import { AuthService } from '../../../core/services/auth.service';
import { StrokeIcon } from '../../../shared/components/stroke-icon/stroke-icon';
import { StudyAudio } from '../../vocab-next/audio/study-audio';
import { SessionViewDto } from '../../vocab-next/api/vocabulary-next.models';
import { StudySessionDialog } from '../../vocab-next/components/study-session-dialog';
import { SessionQuestion } from '../../vocab-next/components/session-question';
import {
  normalizeStudyAnswer,
  StudySessionAdapter,
} from '../../vocab-next/session/study-configuration';
import { WordlistApi, WordlistPracticeItem } from '../api/wordlist.api';
import { WordlistCounts } from '../api/wordlist.models';
import { wordImageUrl } from '../services/word-image-url';

type Phase = 'setup' | 'question' | 'revealed' | 'done';

/** Personal-word progress adapter; configuration and questions are shared with vocabulary study. */
@Component({
  selector: 'app-wordlist-practice-dialog',
  standalone: true,
  imports: [
    TranslocoDirective,
    DialogModule,
    ButtonModule,
    StrokeIcon,
    StudySessionDialog,
    SessionQuestion,
  ],
  providers: [StudyAudio],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './wordlist-practice-dialog.html',
  styleUrl: './wordlist-practice-dialog.css',
})
export class WordlistPracticeDialog {
  readonly visible = input(false);
  readonly setId = input<number | null>(null);
  readonly counts = input<WordlistCounts | null>(null);
  readonly closed = output<void>();
  readonly reviewed = output<void>();
  private readonly api = inject(WordlistApi);
  readonly audio = inject(StudyAudio);
  private readonly auth = inject(AuthService);
  private readonly destroy = inject(DestroyRef);
  private readonly document = inject(DOCUMENT);
  readonly heading = viewChild<ElementRef<HTMLElement>>('heading');
  readonly questionHost = viewChild<ElementRef<HTMLElement>>('questionHost');
  private returnFocus: HTMLElement | null = null;
  private sessionKey = '';
  readonly phase = signal<Phase>('setup');
  readonly items = signal<WordlistPracticeItem[]>([]);
  readonly index = signal(0);
  readonly correctCount = signal(0);
  readonly typed = signal('');
  readonly outcome = signal<string | null>(null);
  readonly pending = signal(false);
  readonly syncError = signal(false);
  readonly unsavedCount = signal(0);
  private answeredCorrect = false;
  private changed = false;
  private revision = 0;
  readonly current = computed(() => this.items()[this.index()] ?? null);
  readonly typing = computed(() =>
    ['TYPING', 'LISTENING', 'CLOZE'].includes(this.current()?.itemMode ?? ''),
  );
  readonly accuracy = computed(() =>
    this.items().length ? Math.round((this.correctCount() / this.items().length) * 100) : 0,
  );
  readonly card = computed<SessionViewDto | null>(() => {
    const item = this.current();
    if (!item) return null;
    const word = item.word;
    const revealed = this.phase() === 'revealed';
    const mode = item.itemMode;
    return {
      sessionId: this.sessionKey,
      revision: this.index(),
      status: 'ACTIVE',
      intent: 'WORDLIST',
      source: 'WORDLIST',
      mode,
      itemMode: mode,
      occurrenceId: `${this.sessionKey}:${this.index()}`,
      vocabularyId: null,
      itemState: revealed ? 'REVEALED' : 'QUESTION',
      expectedProgressRevision: null,
      prompt:
        mode === 'CLOZE'
          ? item.clozePrompt
          : mode === 'LISTENING'
            ? null
            : mode === 'FLASHCARD'
              ? word.word
              : word.meaning,
      answer: revealed ? (mode === 'FLASHCARD' ? word.meaning : word.word) : null,
      ipa: revealed || mode === 'FLASHCARD' ? word.pronunciation : null,
      example: revealed ? word.contextSentence : null,
      imageUrl: revealed ? wordImageUrl(word.imageUrl) : null,
      audioUrl: word.audioUrl,
      ratingPreviews: [],
      uniqueTotal: this.items().length,
      uniqueCompleted: this.index(),
      reinforcementCount: 0,
      againRequeued: false,
      againPolicy: 'NONE',
      scheduleImpact: 'WORDLIST',
      expiresAt: '',
      summary: null,
      previewAsOf: null,
      asOf: '',
      clozePrompt: mode === 'CLOZE' ? item.clozePrompt : null,
      checkOutcome: this.outcome(),
      userAnswer: revealed ? this.typed() : null,
      listeningText: mode === 'LISTENING' ? word.word : null,
    };
  });
  readonly adapter: StudySessionAdapter = {
    preferenceSource: 'WORDLIST',
    titleKey: 'wordlist.practice.title',
    subtitleKey: 'wordlist.practice.sharedSubtitle',
    availability: (learningOnly) => this.api.practiceAvailability(learningOnly, this.setId()),
    start: (config) =>
      defer(() => {
        const revision = this.auth.authRevision();
        return this.api
          .practicePlan(config.mode, config.count, config.learningOnly, this.setId())
          .pipe(
            timeout(15000),
            tap((items) => {
              if (revision !== this.auth.authRevision() || !this.visible())
                throw new Error('Study context changed');
              if (!items.length) throw new Error('Empty practice plan');
              this.sessionKey = crypto.randomUUID();
              this.items.set(items);
              this.index.set(0);
              this.correctCount.set(0);
              this.unsavedCount.set(0);
              this.enterQuestion();
            }),
            map(() => undefined),
          );
      }),
  };
  readonly dialogStyle = {
    width: 'var(--practice-width)',
    maxWidth: 'var(--practice-max-width)',
    height: 'var(--practice-height)',
    maxHeight: 'var(--practice-max-height)',
    borderRadius: 'var(--practice-radius)',
  };

  constructor() {
    // Track account changes and visibility; never carry another account's questions forward.
    afterRenderEffect(() => {
      const visible = this.visible();
      const revision = this.auth.authRevision();
      untracked(() => {
        if (revision !== this.revision || !visible) {
          this.audio.stop();
          this.items.set([]);
          this.phase.set('setup');
          this.pending.set(false);
        }
        this.revision = revision;
        if (visible && this.phase() === 'setup') {
          const active = this.document.activeElement;
          if (active instanceof HTMLElement && !active.closest('[role="dialog"]'))
            this.returnFocus = active;
        }
      });
    });
    afterRenderEffect(() => {
      const host = this.questionHost()?.nativeElement;
      const phase = this.phase();
      if (host && phase === 'question') {
        const target = host.querySelector<HTMLElement>('input:not(:disabled), [data-reveal]');
        target?.focus({ preventScroll: true });
      } else if (host && phase === 'revealed' && this.typing()) {
        host
          .closest('[role="dialog"]')
          ?.querySelector<HTMLElement>('[data-continue]')
          ?.focus({ preventScroll: true });
      }
    });
    this.destroy.onDestroy(() => this.audio.stop());
  }

  private enterQuestion(): void {
    this.audio.stop();
    this.typed.set('');
    this.outcome.set(null);
    this.syncError.set(false);
    this.phase.set('question');
    if (this.current()?.itemMode === 'LISTENING') this.play();
  }

  @HostListener('document:keydown', ['$event'])
  onKeyDown(event: Event): void {
    const key = event as KeyboardEvent;
    if (
      !this.visible() ||
      this.phase() === 'setup' ||
      this.pending() ||
      key.repeat ||
      key.isComposing
    )
      return;
    if (key.key === 'Escape') {
      key.preventDefault();
      this.close();
      return;
    }
    const target = key.target as HTMLElement | null;
    if (target?.closest('input, textarea, [contenteditable="true"]')) return;
    if (
      this.phase() === 'revealed' &&
      !this.typing() &&
      !this.syncError() &&
      (key.key === '1' || key.key === '2')
    ) {
      key.preventDefault();
      this.saveReview(key.key === '2');
      return;
    }
    // Native controls already own Enter/Space; do not also invoke a document action.
    if (target?.closest('button, a, [role="button"]')) return;
    if (this.phase() === 'question' && !this.typing() && [' ', 'Enter'].includes(key.key)) {
      key.preventDefault();
      this.reveal();
    }
  }
  reveal(): void {
    if (this.phase() !== 'question' || this.pending()) return;
    this.outcome.set('REVEALED');
    this.phase.set('revealed');
    this.play();
  }
  check(): void {
    const current = this.current();
    if (!current || this.phase() !== 'question' || !this.typed().trim() || this.pending()) return;
    this.answeredCorrect =
      normalizeStudyAnswer(this.typed()) === normalizeStudyAnswer(current.word.word);
    this.outcome.set(this.answeredCorrect ? 'CORRECT' : 'INCORRECT');
    this.phase.set('revealed');
    this.play();
  }
  continueChecked(): void {
    this.saveReview(this.answeredCorrect);
  }
  saveReview(correct: boolean): void {
    const current = this.current();
    if (!current || this.phase() !== 'revealed' || this.pending() || this.syncError()) return;
    this.answeredCorrect = correct;
    this.pending.set(true);
    const revision = this.auth.authRevision();
    this.api
      .review(current.word.id, correct)
      .pipe(timeout(15000), takeUntilDestroyed(this.destroy))
      .subscribe({
        next: () => {
          if (revision !== this.auth.authRevision()) return;
          this.pending.set(false);
          this.changed = true;
          this.advance(correct);
        },
        error: () => {
          if (revision !== this.auth.authRevision()) return;
          this.pending.set(false);
          this.syncError.set(true);
        },
      });
  }
  skipUnsaved(): void {
    if (!this.syncError() || this.pending()) return;
    this.unsavedCount.update((n) => n + 1);
    this.advance(this.answeredCorrect);
  }
  private advance(correct: boolean): void {
    if (correct) this.correctCount.update((n) => n + 1);
    this.audio.stop();
    if (this.index() + 1 >= this.items().length) {
      this.phase.set('done');
      this.heading()?.nativeElement.focus({ preventScroll: true });
      this.reviewed.emit();
    } else {
      this.index.update((n) => n + 1);
      this.enterQuestion();
    }
  }
  play(): void {
    const word = this.current()?.word;
    if (word) this.audio.playListening(word.audioUrl, word.word);
  }
  again(): void {
    this.audio.stop();
    this.items.set([]);
    this.phase.set('setup');
  }
  close(): void {
    if (this.pending()) return;
    this.audio.stop();
    if (this.changed) this.reviewed.emit();
    this.changed = false;
    this.closed.emit();
    this.returnFocus?.focus({ preventScroll: true });
  }
  focusPlayer(): void {
    const questionTarget =
      this.phase() === 'question'
        ? this.questionHost()?.nativeElement.querySelector<HTMLElement>(
            'input:not(:disabled), [data-reveal]',
          )
        : null;
    (questionTarget ?? this.heading()?.nativeElement)?.focus({ preventScroll: true });
  }
  restoreFocus(): void {
    if (!this.visible()) this.returnFocus?.focus({ preventScroll: true });
  }
}
