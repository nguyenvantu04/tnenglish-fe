import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  HostListener,
  Injector,
  OnDestroy,
  effect,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { combineLatest, firstValueFrom, of } from 'rxjs';
import { catchError, filter, map, take, timeout } from 'rxjs/operators';
import { TranslocoDirective } from '@jsverse/transloco';
import { StudyAudio } from '../audio/study-audio';
import { parseCountSummary } from '../session/session-reducer';
import { StudyIdentity } from '../auth/study-identity';
import { SessionStudyStore } from '../session/session-study.store';

@Component({
  selector: 'app-vocab-player',
  standalone: true,
  imports: [RouterLink, TranslocoDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section
      class="mx-auto flex min-h-[70vh] max-w-3xl flex-col px-4 py-6 pb-[max(1.5rem,env(safe-area-inset-bottom))]"
      *transloco="let t"
      [attr.data-phase]="store.state().phase"
    >
      <p class="sr-only" aria-live="polite">
        {{ t('vocabNext.player.phase.' + store.state().phase) }}
      </p>
      <button type="button" class="text-sm text-[var(--color-brand-600)]" (click)="requestLeave()">
        {{ t('vocabNext.common.back') }}
      </button>
      @if (store.state().phase === 'MAINTENANCE') {
        <p class="banner-error mt-4" role="alert">{{ t('vocabNext.errors.writesDisabled') }}</p>
      }
      @if (store.state().phase === 'UNAUTHORIZED') {
        <a
          class="mt-4 text-[var(--color-brand-600)]"
          routerLink="/auth"
          [queryParams]="{ next: store.loginNext() }"
          >{{ t('vocabNext.errors.login') }}</a
        >
      }
      @if (store.state().phase === 'PAYWALL') {
        <p class="banner-error mt-4" role="alert">{{ t('vocabNext.errors.premium') }}</p>
      }
      @if (store.state().phase === 'ACCOUNT_BLOCKED') {
        <p class="banner-error mt-4" role="alert">{{ t('vocabNext.errors.account') }}</p>
      }
      @if (store.state().phase === 'DEPENDENCY') {
        <p class="banner-error mt-4" role="alert">{{ t('vocabNext.errors.dependency') }}</p>
        <button type="button" class="btn-primary mt-3 min-h-11" (click)="store.retry()">
          {{ t('vocabNext.player.retry') }}
        </button>
      }
      @if (store.state().phase === 'CONFLICT') {
        <p class="banner-error mt-4" role="alert">{{ t('vocabNext.player.conflict') }}</p>
        <button type="button" class="btn-primary mt-3 min-h-11" (click)="store.reload()">
          {{ t('vocabNext.player.reload') }}
        </button>
      }
      @if (store.state().phase === 'ERROR') {
        <p class="banner-error mt-4" role="alert">{{ t('vocabNext.errors.generic') }}</p>
        <button type="button" class="btn-primary mt-3 min-h-11" (click)="store.retry()">
          {{ t('vocabNext.player.retry') }}
        </button>
      }
      @if (store.state().phase === 'EXPIRED') {
        <p class="mt-4">{{ t('vocabNext.player.expired') }}</p>
      }
      @if (view(); as card) {
        <p class="mt-4 tabular-nums text-sm text-[var(--color-on-surface-muted)]">
          {{ card.uniqueCompleted }}/{{ card.uniqueTotal }}
        </p>
        @if (store.state().phase === 'QUESTION' || store.state().phase === 'REVEALED') {
          <article class="app-card mt-4 rounded-[12px] p-6">
            @if (card.itemMode === 'LISTENING') {
              <div class="mb-4 flex items-center gap-3">
                <span class="text-sm font-medium">{{ t('vocabNext.player.listenPrompt') }}</span>
                @if (card.audioUrl) {
                  <button
                    type="button"
                    class="relative h-8 rounded-full border px-3 text-sm before:absolute before:-inset-2 before:content-['']"
                    (click)="audio.play(card.audioUrl)"
                  >
                    {{ t('vocabNext.player.play') }}
                  </button>
                }
              </div>
            } @else {
              <h1 class="font-display text-4xl">{{ card.prompt }}</h1>
              @if (card.mode !== 'REVERSE' && card.itemMode !== 'TYPING' && card.ipa) {
                <p class="font-ipa mt-2 text-[var(--color-on-surface-muted)]">{{ card.ipa }}</p>
              }
            }

            @if (isTypingMode(card.itemMode)) {
              @if (!revealed()) {
                <form class="mt-4" (submit)="$event.preventDefault(); submitCheck()">
                  <div class="field flex min-h-11 items-center px-4">
                    <input
                      class="w-full border-none bg-transparent shadow-none outline-none"
                      [placeholder]="
                        card.itemMode === 'CLOZE'
                          ? t('vocabNext.player.clozePlaceholder')
                          : t('vocabNext.player.typePlaceholder')
                      "
                      [value]="typedInput()"
                      (input)="onInput($event)"
                      autocomplete="off"
                      autocapitalize="off"
                      spellcheck="false"
                    />
                  </div>
                </form>
              }
            }

            @if (revealed()) {
              @if (card.checkOutcome) {
                <div class="mt-4">
                  @if (card.checkOutcome === 'CORRECT') {
                    <p
                      class="rounded-lg bg-emerald-500/10 px-3 py-2 text-sm font-semibold text-emerald-600"
                    >
                      {{ t('vocabNext.player.checkCorrect') }}
                    </p>
                  } @else if (card.checkOutcome === 'INCORRECT') {
                    <div class="rounded-lg bg-rose-500/10 px-3 py-2 text-sm text-rose-600">
                      <p class="font-semibold">{{ t('vocabNext.player.checkIncorrect') }}</p>
                      @if (card.userAnswer) {
                        <p class="mt-1 text-xs">
                          {{ t('vocabNext.player.yourAnswer') }}{{ card.userAnswer }}
                        </p>
                      }
                    </div>
                  } @else if (card.checkOutcome === 'REVEALED') {
                    <p
                      class="rounded-lg bg-[var(--color-surface-container)] px-3 py-2 text-sm text-[var(--color-on-surface-muted)]"
                    >
                      {{ t('vocabNext.player.checkRevealed') }}
                    </p>
                  }
                </div>
              }

              <p class="mt-4 text-2xl font-bold" data-answer>{{ card.answer }}</p>
              @if (card.ipa && (card.mode === 'REVERSE' || isTypingMode(card.itemMode))) {
                <p class="font-ipa text-[var(--color-on-surface-muted)]">{{ card.ipa }}</p>
              }
              @if (card.example) {
                <p class="mt-2 text-sm">{{ card.example }}</p>
              }
              @if (card.imageUrl) {
                <div
                  class="mt-3 flex h-40 w-full items-center justify-center overflow-hidden rounded-[8px] bg-[var(--color-surface-container)]"
                >
                  <img class="max-h-36 max-w-full object-contain" [src]="card.imageUrl" alt="" />
                </div>
              }
              @if (card.audioUrl && card.itemMode !== 'LISTENING') {
                <button
                  type="button"
                  class="relative mt-3 h-8 rounded-full border px-3 text-sm before:absolute before:-inset-2 before:content-['']"
                  (click)="audio.play(card.audioUrl)"
                >
                  {{ t('vocabNext.player.play') }}
                </button>
              }
              @if (card.intent === 'SRS') {
                <ul class="mt-4 space-y-1 text-sm tabular-nums">
                  @for (preview of card.ratingPreviews; track preview.rating) {
                    <li>{{ preview.rating }} · {{ preview.intervalDays }}</li>
                  }
                </ul>
              }
            }
          </article>
        }
        @if (summary(); as counts) {
          <p class="mt-4 tabular-nums">{{ t('vocabNext.player.summary', counts) }}</p>
        }
      }
      <div class="mt-auto flex flex-wrap gap-2 pt-6">
        @if (store.state().phase === 'QUESTION') {
          @if (isTypingMode(view()?.itemMode)) {
            <button
              type="button"
              class="btn-primary min-h-11"
              data-check
              [disabled]="!typedInput().trim() || pending()"
              (click)="submitCheck()"
            >
              {{ t('vocabNext.player.check') }}
            </button>
          }
          <button type="button" class="btn-primary min-h-11" data-reveal (click)="store.reveal()">
            {{ t('vocabNext.player.reveal') }}
          </button>
        }
        @for (rating of ratings; track rating) {
          <button
            type="button"
            class="relative h-8 rounded-full border px-3 text-sm before:absolute before:-inset-2 before:content-['']"
            [disabled]="!revealed() || pending()"
            [attr.data-rating]="rating"
            (click)="store.rate(rating)"
          >
            {{ t('vocabNext.player.ratings.' + rating) }}
          </button>
        }
        @if (store.state().phase === 'READY_TO_COMPLETE') {
          <button type="button" class="btn-primary min-h-11" (click)="store.complete()">
            {{ t('vocabNext.player.complete') }}
          </button>
        }
        @if (store.state().phase === 'COMPLETED') {
          <p>{{ t('vocabNext.player.completed') }}</p>
        }
        <button
          type="button"
          class="relative h-8 px-3 text-sm before:absolute before:-inset-2 before:content-['']"
          (click)="requestLeave()"
        >
          {{ t('vocabNext.player.leave') }}
        </button>
      </div>
      <dialog
        #leaveDialog
        class="rounded-[12px] border border-[var(--color-outline)] bg-[var(--color-surface-bright)] p-4"
        aria-labelledby="leave-title"
      >
        <p id="leave-title">{{ t('vocabNext.player.leaveConfirm') }}</p>
        <form method="dialog" class="mt-3 flex gap-2">
          <button type="submit" class="btn-primary min-h-11" value="leave">
            {{ t('vocabNext.player.leaveYes') }}
          </button>
          <button
            type="submit"
            class="relative h-8 px-3 before:absolute before:-inset-2 before:content-['']"
            value="stay"
          >
            {{ t('vocabNext.player.leaveNo') }}
          </button>
        </form>
      </dialog>
    </section>
  `,
})
export class PlayerPage implements OnDestroy {
  readonly store = inject(SessionStudyStore);
  readonly audio = inject(StudyAudio);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly identity = inject(StudyIdentity);
  private readonly injector = inject(Injector);
  private readonly leaveDialog = viewChild<ElementRef<HTMLDialogElement>>('leaveDialog');
  private leavePromise: Promise<boolean> | null = null;
  private leaving = false;
  private lastOccurrence: string | null = null;
  readonly typedInput = signal('');
  readonly ratings = ['AGAIN', 'HARD', 'GOOD', 'EASY'] as const;

  constructor() {
    combineLatest([this.route.paramMap, toObservable(this.identity.userId)])
      .pipe(takeUntilDestroyed())
      .subscribe(([params, userId]) => {
        this.audio.stop();
        this.store.bindUser(userId);
        const id = params.get('sessionId');
        if (!userId || !id) return;
        this.store.open(id);
      });
    effect(() => {
      const phase = this.store.state().phase;
      const occurrence = this.store.state().snapshot?.occurrenceId ?? null;
      if (occurrence !== this.lastOccurrence) {
        this.typedInput.set('');
      }
      if (phase !== 'REVEALED' || occurrence !== this.lastOccurrence) this.audio.stop();
      this.lastOccurrence = phase === 'REVEALED' ? occurrence : null;
    });
  }

  ngOnDestroy(): void {
    this.audio.stop();
    this.store.reset();
  }

  requestLeave(): void {
    void this.confirmLeave().then((allowed) => {
      if (allowed) void this.router.navigate(['/vocab']);
    });
  }

  confirmLeave(): Promise<boolean> {
    if (this.leaving) return Promise.resolve(true);
    if (this.leavePromise) return this.leavePromise;
    const phase = this.store.state().phase;
    const requiresConfirmation =
      isActiveStudyPhase(phase) || phase === 'SUBMITTING' || phase === 'RETRY_PENDING';
    if (!requiresConfirmation) return Promise.resolve(true);
    const dialog = this.leaveDialog()?.nativeElement;
    if (!dialog) return Promise.resolve(false);
    dialog.returnValue = '';
    this.leavePromise = new Promise((resolve) => {
      dialog.addEventListener(
        'close',
        () => {
          const allowed = dialog.returnValue === 'leave';
          dialog.returnValue = '';
          if (!allowed) {
            this.leavePromise = null;
            resolve(false);
            return;
          }

          if (isActiveStudyPhase(phase)) {
            void this.abandonAndWait().then((abandoned) => {
              this.leaving = abandoned;
              this.leavePromise = null;
              resolve(abandoned);
            });
            return;
          }

          this.leaving = true;
          this.leavePromise = null;
          resolve(true);
        },
        { once: true },
      );
      dialog.showModal();
    });
    return this.leavePromise;
  }

  private abandonAndWait(): Promise<boolean> {
    const result = firstValueFrom(
      toObservable(this.store.state, { injector: this.injector }).pipe(
        filter(
          (state) =>
            state.phase === 'ABANDONED' ||
            (state.phase !== 'SUBMITTING' && state.phase !== 'RETRY_PENDING'),
        ),
        map((state) => state.phase === 'ABANDONED'),
        take(1),
        timeout({ first: 5000 }),
        catchError(() => of(false)),
      ),
    );
    this.store.abandon();
    return result;
  }

  isTypingMode(mode: string | null | undefined): boolean {
    return mode === 'TYPING' || mode === 'LISTENING' || mode === 'CLOZE';
  }

  onInput(event: Event): void {
    const target = event.target as HTMLInputElement | null;
    if (target) {
      this.typedInput.set(target.value);
    }
  }

  submitCheck(): void {
    const val = this.typedInput().trim();
    if (!val || this.pending()) return;
    this.store.check(val);
  }

  view() {
    return this.store.state().snapshot;
  }

  revealed(): boolean {
    return this.store.state().phase === 'REVEALED';
  }

  pending(): boolean {
    return this.store.state().phase === 'SUBMITTING';
  }

  summary() {
    return parseCountSummary(this.view()?.summary ?? null);
  }

  @HostListener('window:beforeunload', ['$event'])
  warnPending(event: BeforeUnloadEvent): void {
    const phase = this.store.state().phase;
    if (phase === 'SUBMITTING' || phase === 'RETRY_PENDING') event.preventDefault();
  }

  @HostListener('window:keydown', ['$event'])
  onKey(event: KeyboardEvent): void {
    if (shouldIgnoreShortcut(event) || this.pending()) return;
    if (event.code === 'Space' && this.store.state().phase === 'QUESTION') {
      event.preventDefault();
      this.store.reveal();
    }
    const index = ['Digit1', 'Digit2', 'Digit3', 'Digit4'].indexOf(event.code);
    if (index >= 0 && this.revealed()) {
      event.preventDefault();
      this.store.rate(this.ratings[index]);
    }
  }
}

function isActiveStudyPhase(phase: string): boolean {
  return phase === 'QUESTION' || phase === 'REVEALED' || phase === 'READY_TO_COMPLETE';
}

export function shouldIgnoreShortcut(event: KeyboardEvent): boolean {
  if (event.isComposing) return true;
  const target = event.target as HTMLElement | null;
  if (!target) return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
}
