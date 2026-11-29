import { DOCUMENT } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  DestroyRef,
  HostListener,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import { Router, RouterLink } from '@angular/router';
import { DialogModule } from 'primeng/dialog';
import { ButtonModule } from 'primeng/button';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subscription } from 'rxjs';
import { StrokeIcon } from '../../../shared/components/stroke-icon/stroke-icon';
import { VocabularyNextApi } from '../api/vocabulary-next.api';
import {
  CreateSessionBody,
  SessionAvailabilityDto,
  VocabularyApiError,
  WordSetDto,
} from '../api/vocabulary-next.models';
import { StudyIdentity } from '../auth/study-identity';
import { SessionStudyStore } from '../session/session-study.store';

import { STUDY_MODES, StudySessionAdapter } from '../session/study-configuration';

type Mode = CreateSessionBody['mode'];
type Intent = CreateSessionBody['intent'];
const MODES = STUDY_MODES;

@Component({
  selector: 'app-study-session-dialog',
  standalone: true,
  imports: [TranslocoDirective, RouterLink, DialogModule, ButtonModule, StrokeIcon],
  providers: [SessionStudyStore],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class.daily-review]': 'dailyReview()' },
  templateUrl: './study-session-dialog.html',
  styleUrl: './study-session-dialog.css',
})
export class StudySessionDialog {
  readonly visible = input(false);
  readonly adapter = input<StudySessionAdapter | null>(null);
  readonly initialLimit = input<number | null>(null);
  readonly learningOnly = signal(true);
  private readonly adapterBusy = signal(false);
  readonly startError = signal<VocabularyApiError | null>(null);
  private readonly destroyRef = inject(DestroyRef);
  private startRequest?: Subscription;
  readonly unit = input<WordSetDto | null>(null);
  readonly source = input<CreateSessionBody['source']>('WORD_SET');
  readonly returnFocusTo = input<HTMLElement | null>(null);
  readonly dailyReview = computed(() => this.source() === 'DAILY_DUE');
  readonly sessionIntent = computed<Intent>(() => (this.dailyReview() ? 'SRS' : this.intent()));
  readonly closed = output<void>();
  readonly store = inject(SessionStudyStore);
  readonly identity = inject(StudyIdentity);
  private readonly api = inject(VocabularyNextApi);
  private readonly document = inject(DOCUMENT);
  private readonly router = inject(Router);
  readonly dialogStyle = {
    width: 'var(--study-dialog-width)',
    maxWidth: 'var(--study-dialog-max-width)',
    height: 'var(--study-dialog-height)',
    maxHeight: 'var(--study-dialog-max-height)',
    borderRadius: 'var(--study-dialog-radius)',
  };
  private readonly heading = viewChild<ElementRef<HTMLElement>>('heading');
  private returnFocus: HTMLElement | null = null;
  private rememberedCount: number | null = null;
  private rememberedCustom = false;
  readonly modes = MODES;
  readonly intents: Intent[] = ['SRS', 'CRAM'];
  readonly mode = signal<Mode>('FLASHCARD');
  readonly intent = signal<Intent>('SRS');
  readonly custom = signal(false);
  readonly countText = signal('10');
  readonly availability = signal<SessionAvailabilityDto | null>(null);
  readonly loading = signal(false);
  readonly error = signal<VocabularyApiError | null>(null);
  private readonly refresh = signal(0);
  readonly hasAvailableWords = computed(() =>
    MODES.some(({ value }) => (this.availability()?.counts[value] ?? 0) > 0),
  );
  readonly available = computed(() => this.availability()?.counts[this.mode()] ?? 0);
  readonly max = computed(() =>
    Math.min(this.available(), this.availability()?.maxSessionWords ?? 0),
  );
  readonly quickSizes = computed(() => {
    const max = this.max();
    return max > 0
      ? [...new Set([5, 10, 15, 20].filter((n) => n <= max).concat(max > 0 ? [max] : []))].sort(
          (a, b) => a - b,
        )
      : [];
  });
  readonly count = computed(() =>
    /^\d+$/.test(this.countText()) ? Number(this.countText()) : NaN,
  );
  readonly validCount = computed(
    () => Number.isSafeInteger(this.count()) && this.count() >= 1 && this.count() <= this.max(),
  );
  readonly busy = computed(
    () =>
      this.adapterBusy() ||
      this.store.state().phase === 'SUBMITTING' ||
      !!this.store.state().snapshot,
  );
  readonly canStart = computed(
    () =>
      !!this.identity.userId() &&
      !this.loading() &&
      !this.error() &&
      !this.busy() &&
      this.validCount(),
  );
  readonly failureKey = computed(() => {
    switch (this.store.state().phase) {
      case 'MAINTENANCE':
        return 'vocabNext.errors.writesDisabled';
      case 'UNAUTHORIZED':
        return 'vocabNext.errors.login';
      case 'PAYWALL':
        return 'vocabNext.errors.premium';
      case 'ACCOUNT_BLOCKED':
        return 'vocabNext.errors.account';
      case 'VALIDATION':
        return this.store.state().domainCode === 'INSUFFICIENT_ELIGIBLE_WORDS'
          ? 'vocabNext.setup.availabilityChanged'
          : 'vocabNext.errors.validation';
      case 'DEPENDENCY':
        return 'vocabNext.errors.dependency';
      case 'ERROR':
      case 'CONFLICT':
        return 'vocabNext.errors.generic';
      default:
        return null;
    }
  });

  constructor() {
    effect(() => {
      const visible = this.visible();
      const user = this.identity.userId();
      const unit = this.unit();
      const source = this.adapter()?.preferenceSource ?? this.source();
      const initialLimit = this.initialLimit();
      untracked(() => {
        this.startRequest?.unsubscribe();
        this.adapterBusy.set(false);
        this.store.bindUser(user);
        this.store.reset();
        this.store.bindUser(user);
        if (!visible) return;
        const active = this.document.activeElement;
        this.returnFocus = active instanceof HTMLElement ? active : null;
        this.mode.set('FLASHCARD');
        this.intent.set('SRS');
        this.countText.set('10');
        this.custom.set(false);
        this.rememberedCount = null;
        this.rememberedCustom = false;
        this.learningOnly.set(true);
        this.startError.set(null);
        this.restorePreferences(user, source);
        if (initialLimit != null && Number.isSafeInteger(initialLimit) && initialLimit > 0) {
          this.rememberedCount = initialLimit;
          this.rememberedCustom = false;
          this.countText.set(String(initialLimit));
        }
        this.availability.set(null);
        // Reading these inputs here ensures a changed Unit never reuses the old projection.
        void unit;
      });
    });
    effect((onCleanup) => {
      const visible = this.visible();
      const user = this.identity.userId();
      const unit = this.unit();
      const source = this.source();
      const intent = this.sessionIntent();
      const adapter = this.adapter();
      const learningOnly = this.learningOnly();
      this.refresh();
      if (!visible || !user || (!adapter && source === 'WORD_SET' && !unit)) return;
      this.loading.set(true);
      this.error.set(null);
      const request = adapter
        ? adapter.availability(learningOnly)
        : this.api.sessionAvailability(source, source === 'WORD_SET' ? unit!.id : null, intent);
      const subscription = request.subscribe({
        next: (result) => {
          this.availability.set(result);
          this.loading.set(false);
          this.reconcileCount();
        },
        error: (error: VocabularyApiError) => {
          this.error.set(error);
          this.loading.set(false);
        },
      });
      onCleanup(() => subscription.unsubscribe());
    });
    effect(() => {
      if (this.store.state().domainCode === 'INSUFFICIENT_ELIGIBLE_WORDS') {
        untracked(() => this.reload());
      }
    });
  }

  selectMode(mode: Mode): void {
    if (this.busy() || this.loading() || !this.availability()?.counts[mode]) return;
    this.mode.set(mode);
    this.reconcileCount();
  }
  selectScope(learningOnly: boolean): void {
    if (this.busy() || this.learningOnly() === learningOnly) return;
    this.loading.set(true);
    this.learningOnly.set(learningOnly);
  }
  selectIntent(intent: Intent): void {
    if (this.dailyReview() || this.busy() || this.intent() === intent) return;
    // Block creation immediately, before the availability effect starts its request.
    this.loading.set(true);
    this.intent.set(intent);
  }
  selectSize(size: number): void {
    this.custom.set(false);
    this.countText.set(String(size));
  }
  enableCustom(): void {
    this.custom.set(true);
  }
  inputCount(event: Event): void {
    this.countText.set((event.target as HTMLInputElement).value);
  }
  step(delta: number): void {
    const value = Number.isSafeInteger(this.count()) ? this.count() : Math.min(10, this.max());
    this.countText.set(String(Math.max(1, Math.min(this.max(), value + delta))));
  }
  reload(): void {
    this.refresh.update((n) => n + 1);
  }
  close(): void {
    if (!this.busy()) this.closed.emit();
  }
  @HostListener('document:keydown.escape', ['$event'])
  onEscape(event: Event): void {
    if (!this.visible()) return;
    event.preventDefault();
    event.stopPropagation();
    this.close();
  }
  loginNext(): string {
    return this.dailyReview() ? '/vocab/review' : this.router.url;
  }
  focusHeading(): void {
    this.heading()?.nativeElement.focus({ preventScroll: true });
  }
  restoreFocus(): void {
    if (this.visible()) return;
    const target = this.returnFocusTo() ?? this.returnFocus;
    if (target?.isConnected) target.focus({ preventScroll: true });
    this.returnFocus = null;
  }
  start(): void {
    if (!this.canStart()) return;
    const user = this.identity.userId()!;
    const adapter = this.adapter();
    if (adapter) {
      const configuration = {
        mode: this.mode(),
        count: this.count(),
        learningOnly: this.learningOnly(),
      };
      const custom = this.custom();
      this.adapterBusy.set(true);
      this.startError.set(null);
      this.startRequest = adapter
        .start(configuration)
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe({
          next: () => {
            this.adapterBusy.set(false);
            try {
              localStorage.setItem(
                this.preferenceKey(user, adapter.preferenceSource),
                JSON.stringify({ ...configuration, custom }),
              );
            } catch {
              /* Study does not depend on storage. */
            }
          },
          error: (error: VocabularyApiError) => {
            this.adapterBusy.set(false);
            this.startError.set(error);
            if (error.domainCode === 'INSUFFICIENT_ELIGIBLE_WORDS') this.reload();
          },
        });
      return;
    }
    const source = this.source();
    const body: CreateSessionBody = {
      source,
      sourceId: source === 'WORD_SET' ? this.unit()!.id : null,
      mode: this.mode(),
      intent: this.sessionIntent(),
      limit: this.count(),
      seed: 1,
    };
    const custom = this.custom();
    this.store.create(body, () => {
      try {
        localStorage.setItem(
          this.preferenceKey(user, source),
          JSON.stringify({
            mode: body.mode,
            intent: body.intent,
            count: body.limit,
            custom,
          }),
        );
      } catch {
        /* Storage may be disabled; session creation must still succeed. */
      }
    });
  }
  unavailableKey(mode: Mode): string {
    if (this.adapter()) {
      if (!this.hasAvailableWords()) return 'wordlist.practice.noStudyWords';
      return mode === 'CLOZE'
        ? 'wordlist.practice.noCloze'
        : mode === 'LISTENING'
          ? 'vocabNext.setup.noAudio'
          : 'wordlist.practice.noMeaning';
    }
    if (this.dailyReview()) {
      if (!this.hasAvailableWords()) return 'vocabNext.review.noDueAvailable';
      return mode === 'LISTENING'
        ? 'vocabNext.review.noListeningWords'
        : mode === 'CLOZE'
          ? 'vocabNext.review.noClozeWords'
          : 'vocabNext.review.noModeWords';
    }
    return mode === 'LISTENING'
      ? 'vocabNext.setup.noAudio'
      : mode === 'CLOZE'
        ? 'vocabNext.setup.noExamples'
        : 'vocabNext.setup.noEligible';
  }
  private reconcileCount(): void {
    const max = this.max();
    if (this.rememberedCount != null) {
      const remembered = this.rememberedCount;
      this.rememberedCount = null;
      const target = Math.max(1, Math.min(remembered, max));
      if (target >= 1 && target <= max) {
        this.countText.set(String(target));
        this.custom.set(this.rememberedCustom || !this.quickSizes().includes(target));
        return;
      }
    }
    if (!this.validCount()) {
      this.countText.set(max > 0 ? String(Math.min(10, max)) : '');
      this.custom.set(false);
    } else if (!this.custom() && !this.quickSizes().includes(this.count())) {
      this.custom.set(true);
    }
  }
  private preferenceKey(user: string, source: string): string {
    return `vocab:study-config:v1:${user}:${source}`;
  }
  private restorePreferences(user: string | null, source: string): void {
    if (!user) return;
    try {
      const saved = JSON.parse(localStorage.getItem(this.preferenceKey(user, source)) ?? 'null');
      if (!saved) return;
      if (MODES.some((m) => m.value === saved.mode)) this.mode.set(saved.mode);
      if (source === 'WORD_SET' && (saved.intent === 'SRS' || saved.intent === 'CRAM')) {
        this.intent.set(saved.intent);
      }
      if (Number.isSafeInteger(saved.count) && saved.count >= 1) this.rememberedCount = saved.count;
      this.rememberedCustom = saved.custom === true;
      if (this.adapter() && typeof saved.learningOnly === 'boolean') {
        this.learningOnly.set(saved.learningOnly);
      }
    } catch {
      /* Ignore malformed or inaccessible preferences. */
    }
  }
}
