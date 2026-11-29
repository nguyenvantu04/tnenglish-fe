import {
  ChangeDetectionStrategy,
  Component,
  HostListener,
  Injector,
  OnDestroy,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { LearnerHeader } from '../../../shared/components/learner-header/learner-header';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { combineLatest, firstValueFrom, of } from 'rxjs';
import { catchError, filter, map, take, timeout } from 'rxjs/operators';
import { TranslocoDirective } from '@jsverse/transloco';
import { ButtonModule } from 'primeng/button';
import { StrokeIcon } from '../../../shared/components/stroke-icon/stroke-icon';
import { StudyAudio } from '../audio/study-audio';
import { SessionProgress } from '../components/session-progress';
import { SessionQuestion } from '../components/session-question';
import { SessionRating } from '../components/session-rating';
import { SessionSummary } from '../components/session-summary';
import { SessionLeaveDialog } from '../components/session-leave-dialog';
import { parseCountSummary } from '../session/session-reducer';
import { StudyIdentity } from '../auth/study-identity';
import { SessionStudyStore } from '../session/session-study.store';
import { ActiveStudyTracker } from '../../home/services/active-study-tracker';

@Component({
  selector: 'app-vocab-player',
  standalone: true,
  providers: [ActiveStudyTracker],
  imports: [
    LearnerHeader,
    RouterLink,
    TranslocoDirective,
    ButtonModule,
    StrokeIcon,
    SessionProgress,
    SessionQuestion,
    SessionRating,
    SessionSummary,
    SessionLeaveDialog,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section
      class="vocab-page study-player flex min-h-[70vh] flex-col pb-[max(1.5rem,env(safe-area-inset-bottom))]"
      *transloco="let t"
      [attr.data-phase]="store.state().phase"
    >
      <p class="sr-only" aria-live="polite">
        {{ t('vocabNext.player.phase.' + store.state().phase) }}
      </p>
      <app-learner-header>
        <button
          learnerBack
          pButton
          [text]="true"
          type="button"
          size="small"
          class="min-h-10 gap-2"
          (click)="requestLeave()"
        >
          <app-stroke-icon name="arrow-left" />{{ t('vocabNext.common.back') }}
        </button>
        @if (view(); as current) {
          <span learnerMeta class="text-sm text-[var(--color-on-surface-muted)]">{{
            t(current.intent === 'SRS' ? 'vocabNext.setup.srs' : 'vocabNext.setup.cram')
          }}</span>
        }
      </app-learner-header>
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
        <button type="button" pButton class=" mt-3 min-h-11" (click)="store.retry()">
          {{ t('vocabNext.player.retry') }}
        </button>
      }
      @if (store.state().phase === 'CONFLICT') {
        <p class="banner-error mt-4" role="alert">{{ t('vocabNext.player.conflict') }}</p>
        <button type="button" pButton class=" mt-3 min-h-11" (click)="store.reload()">
          {{ t('vocabNext.player.reload') }}
        </button>
      }
      @if (store.state().phase === 'ERROR') {
        <p class="banner-error mt-4" role="alert">{{ t('vocabNext.errors.generic') }}</p>
        <button type="button" pButton class=" mt-3 min-h-11" (click)="store.retry()">
          {{ t('vocabNext.player.retry') }}
        </button>
      }
      @if (store.state().phase === 'EXPIRED') {
        <p class="mt-4">{{ t('vocabNext.player.expired') }}</p>
      }
      @if (view(); as card) {
        <app-session-progress
          [completed]="card.uniqueCompleted"
          [count]="card.uniqueTotal"
          [queue]="card.queueProgress ?? null"
        />
        @if (
          store.state().phase === 'QUESTION' ||
          store.state().phase === 'REVEALED' ||
          store.state().phase === 'SUBMITTING'
        ) {
          <app-session-question
            [card]="card"
            [revealed]="card.itemState === 'REVEALED'"
            [typedInput]="typedInput()"
            [disabled]="pending() || leaveDialogOpen()"
            (typedInputChange)="typedInput.set($event)"
            (check)="submitCheck()"
            (reveal)="revealCard()"
            [audioError]="audio.listeningError()"
            (listen)="playListening()"
            (play)="audio.play($event)"
          />
        }
        @if (store.state().phase === 'COMPLETED') {
          @if (summary(); as counts) {
            <app-session-summary [counts]="counts" [scheduled]="card.intent === 'SRS'" />
          }
        }
      }
      <div class="flex flex-wrap justify-center gap-3 pt-6">
        @if (store.state().phase === 'QUESTION') {
          @if (isTypingMode(view()?.itemMode ?? view()?.mode)) {
            <button
              type="button"
              pButton
              class="min-h-11"
              data-check
              [disabled]="!typedInput().trim() || pending()"
              (click)="submitCheck()"
            >
              {{ t('vocabNext.player.check') }}
            </button>
          }
          @if (isTypingMode(view()?.itemMode ?? view()?.mode)) {
            <button
              pButton
              severity="secondary"
              [outlined]="true"
              type="button"
              class="min-h-11"
              data-reveal
              [disabled]="pending() || leaveDialogOpen()"
              (click)="revealCard()"
            >
              {{ t('vocabNext.player.reveal') }}
            </button>
          }
        }
        @if (view()?.status === 'ACTIVE' && view()?.itemState === 'REVEALED') {
          <p class="w-full text-center text-sm font-medium text-[var(--color-on-surface-muted)]">
            {{ t('vocabNext.player.rateRecall') }}
          </p>
          <app-session-rating
            class="w-full"
            [disabled]="!revealed() || pending() || leaveDialogOpen()"
            [scheduled]="view()?.intent === 'SRS'"
            [previews]="view()?.ratingPreviews ?? []"
            (rate)="store.rate($event)"
          />
        }
        @if (store.state().phase === 'READY_TO_COMPLETE') {
          <p class="w-full text-center text-sm text-[var(--color-on-surface-muted)]">
            {{ t('vocabNext.player.queueFinished') }}
          </p>
          <button pButton type="button" class="min-h-11" (click)="store.complete()">
            {{ t('vocabNext.player.complete') }}
          </button>
        }

        <button
          type="button"
          pButton
          [outlined]="true"
          severity="secondary"
          size="small"
          class="relative mt-2 h-8 px-3 text-sm before:absolute before:-inset-2 before:content-['']"
          (click)="requestLeave()"
        >
          {{ t('vocabNext.player.leave') }}
        </button>
      </div>
      <app-session-leave-dialog [visible]="leaveDialogOpen()" (decided)="decideLeave($event)" />
    </section>
  `,
})
export class PlayerPage implements OnDestroy {
  private readonly studyTracker = inject(ActiveStudyTracker);
  readonly store = inject(SessionStudyStore);
  readonly audio = inject(StudyAudio);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly identity = inject(StudyIdentity);
  private readonly injector = inject(Injector);
  readonly leaveDialogOpen = signal(false);
  private leaveDecision: ((allowed: boolean) => void) | null = null;
  private leavePromise: Promise<boolean> | null = null;
  private cancelLeave: (() => void) | null = null;
  private destroyed = false;
  private leaving = false;
  private lastOccurrence: string | null = null;
  private lastAutoPlayed: string | null = null;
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
      const sessionId = this.store.state().snapshot?.sessionId;
      if (sessionId)
        this.studyTracker.bind(
          'VOCABULARY',
          sessionId,
          ['QUESTION', 'REVEALED', 'CHECKED'].includes(phase) && !this.leaveDialogOpen(),
        );
      const card = this.store.state().snapshot;
      const occurrence = card?.occurrenceId ?? null;
      const leaveOpen = this.leaveDialogOpen();
      if (occurrence !== this.lastOccurrence) {
        this.typedInput.set('');
      }
      if (
        occurrence !== this.lastOccurrence ||
        leaveOpen ||
        !['QUESTION', 'REVEALED'].includes(phase)
      )
        this.audio.stop();
      this.lastOccurrence = occurrence;
      if (
        phase === 'QUESTION' &&
        !leaveOpen &&
        card?.status === 'ACTIVE' &&
        occurrence &&
        (card.itemMode ?? card.mode) === 'LISTENING'
      ) {
        const playbackKey = card.sessionId + ':' + occurrence;
        // Only a new question occurrence auto-plays, not typing, reveal or retries.
        if (playbackKey !== this.lastAutoPlayed) {
          this.lastAutoPlayed = playbackKey;
          untracked(() => this.audio.playListening(card.audioUrl, card.listeningText));
        }
      }
    });
  }

  revealCard(): void {
    if (this.pending() || this.leaveDialogOpen() || this.store.state().phase !== 'QUESTION') return;
    this.store.reveal();
  }

  playListening(): void {
    const card = this.view();
    if (
      !card ||
      this.pending() ||
      this.leaveDialogOpen() ||
      !['QUESTION', 'REVEALED'].includes(this.store.state().phase) ||
      (card.itemMode ?? card.mode) !== 'LISTENING'
    )
      return;
    this.audio.playListening(card.audioUrl, card.listeningText);
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    this.cancelLeave?.();
    this.audio.stop();
    this.store.reset();
  }

  requestLeave(): void {
    void this.confirmLeave().then((allowed) => {
      if (allowed) void this.router.navigate(['/vocab']);
    });
  }

  confirmLeave(): Promise<boolean> {
    if (this.destroyed) return Promise.resolve(false);
    if (this.leaving) return Promise.resolve(true);
    if (this.leavePromise) return this.leavePromise;
    const { phase, pending, userId, boundSessionId } = this.store.state();
    const requiresConfirmation =
      !!pending || isActiveStudyPhase(phase) || phase === 'SUBMITTING' || phase === 'RETRY_PENDING';
    if (!requiresConfirmation) return Promise.resolve(true);

    const confirmation = new Promise<boolean>((resolve) => {
      let settled = false;
      const finish = (allowed: boolean) => {
        if (settled) return;
        settled = true;
        this.leaveDialogOpen.set(false);
        this.leaveDecision = null;
        this.cancelLeave = null;
        this.leavePromise = null;
        this.leaving = allowed && !this.destroyed;
        resolve(this.leaving);
      };
      this.leaveDecision = (allowed) => {
        const current = this.store.state();
        if (!allowed || current.userId !== userId || current.boundSessionId !== boundSessionId) {
          finish(false);
          return;
        }

        if (!current.pending && isActiveStudyPhase(current.phase)) {
          void this.abandonAndWait().then(finish, () => finish(false));
          return;
        }

        finish(true);
      };
      this.cancelLeave = () => finish(false);
    });
    this.leavePromise = confirmation;
    this.leaveDialogOpen.set(true);
    return confirmation;
  }

  decideLeave(allowed: boolean): void {
    const decision = this.leaveDecision;
    this.leaveDecision = null;
    this.leaveDialogOpen.set(false);
    decision?.(allowed);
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
    if (
      !val ||
      this.pending() ||
      this.leaveDialogOpen() ||
      this.store.state().phase !== 'QUESTION' ||
      !this.isTypingMode(this.view()?.itemMode ?? this.view()?.mode)
    )
      return;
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
    if (shouldIgnoreShortcut(event) || this.pending() || this.leaveDialogOpen()) return;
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
  if (
    event.isComposing ||
    event.defaultPrevented ||
    event.repeat ||
    event.ctrlKey ||
    event.metaKey ||
    event.altKey ||
    event.shiftKey
  )
    return true;
  const target = event.target;
  if (!(target instanceof HTMLElement)) return false;
  return (
    target.isContentEditable ||
    !!target.closest(
      'input, textarea, select, button, a, [role="button"], [role="textbox"], [contenteditable]:not([contenteditable="false"])',
    )
  );
}
