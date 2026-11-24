import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  effect,
  untracked,
  computed,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Subscription } from 'rxjs';
import { RadioButton } from 'primeng/radiobutton';
import { ButtonModule } from 'primeng/button';
import { CardModule } from 'primeng/card';
import { StrokeIcon } from '../../../shared/components/stroke-icon/stroke-icon';
import { TranslocoDirective } from '@jsverse/transloco';
import { VocabularyNextApi } from '../api/vocabulary-next.api';
import { ProgressStatsDto, VocabularyApiError } from '../api/vocabulary-next.models';
import { StudyIdentity } from '../auth/study-identity';
import { SessionStudyStore } from '../session/session-study.store';

const REVIEW_MODES = ['FLASHCARD', 'REVERSE'] as const;

@Component({
  selector: 'app-vocab-review',
  standalone: true,
  providers: [SessionStudyStore],
  imports: [
    RouterLink,
    FormsModule,
    StrokeIcon,
    TranslocoDirective,
    RadioButton,
    ButtonModule,
    CardModule,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="vocab-page max-w-3xl" *transloco="let t">
      <header class="mb-6">
        <a class="text-sm text-[var(--color-brand-600)]" routerLink="/vocab">{{
          t('vocabNext.common.back')
        }}</a>
        <h1 class="mt-3 font-display text-3xl font-bold">{{ t('vocabNext.review.title') }}</h1>
      </header>

      @if (!identity.userId() || error()?.status === 401) {
        <a pButton class="min-h-11" routerLink="/auth" [queryParams]="{ next: '/vocab/review' }">
          {{ t('vocabNext.errors.login') }}
        </a>
      } @else if (loading()) {
        <p role="status">{{ t('vocabNext.common.loading') }}</p>
      } @else if (error()) {
        <div class="banner-error mt-4" role="alert">
          <p>{{ t('vocabNext.errors.generic') }}</p>
          <button pButton type="button" class="mt-3 min-h-11" (click)="loadStats()">
            {{ t('vocabNext.player.retry') }}
          </button>
        </div>
      } @else if (stats(); as st) {
        @if (st.dueToday > 0) {
          <p-card styleClass="text-center">
            <app-stroke-icon name="clock" iconClass="h-10 w-10 text-[var(--color-brand-600)]" />
            <h2
              class="mt-3 font-display text-2xl font-bold tabular-nums text-[var(--color-on-surface)]"
            >
              {{ t('vocabNext.review.dueCount', { count: st.dueToday }) }}
            </h2>
            <p class="mt-1 text-sm text-[var(--color-on-surface-muted)]">
              {{ t('vocabNext.review.subtitle') }}
            </p>

            <fieldset class="my-6 text-left">
              <legend class="font-display text-base font-semibold">
                {{ t('vocabNext.setup.mode') }}
              </legend>
              <div class="mt-3 grid gap-2 sm:grid-cols-2">
                @for (m of modes; track m) {
                  <label
                    class="flex cursor-pointer items-center gap-3 rounded-lg border border-[var(--hairline-strong)] p-4 has-checked:border-[var(--color-brand-600)] has-checked:bg-[var(--color-brand-50)]"
                  >
                    <p-radiobutton
                      name="reviewMode"
                      [value]="m"
                      [(ngModel)]="selectedMode"
                      [ariaLabel]="t('vocabNext.modes.' + m)"
                    />
                    <span>
                      <span class="block text-sm font-medium">{{ t('vocabNext.modes.' + m) }}</span>
                      <span class="mt-1 block text-sm text-[var(--color-on-surface-muted)]">{{
                        t('vocabNext.setup.descriptions.' + m)
                      }}</span>
                    </span>
                  </label>
                }
              </div>
            </fieldset>

            <p class="mb-4 text-sm text-[var(--color-on-surface-muted)]">
              {{ t('vocabNext.setup.srsNote') }}
            </p>
            <button
              pButton
              data-start-review
              type="button"
              class="min-h-11 w-full sm:w-auto px-8"
              [disabled]="starting()"
              (click)="startReview()"
            >
              {{ t('vocabNext.review.startBtn') }}
            </button>
          </p-card>
        } @else {
          <p-card styleClass="mx-auto max-w-md text-center">
            <span
              class="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-[var(--color-success-50)] text-[var(--color-success-700)]"
              ><app-stroke-icon name="check" iconClass="h-7 w-7"
            /></span>
            <h2 class="mt-3 font-display text-2xl font-bold text-[var(--color-success-700)] ">
              {{ t('vocabNext.review.allCaughtUp') }}
            </h2>
            <p class="mt-2 text-sm text-[var(--color-on-surface-muted)]">
              {{ t('vocabNext.review.allCaughtUpSubtitle') }}
            </p>

            <div class="mt-6 flex flex-wrap justify-center gap-3">
              <a pButton class="min-h-11" routerLink="/vocab">
                {{ t('vocabNext.review.exploreBtn') }}
              </a>
              <a pButton [outlined]="true" class="min-h-11" routerLink="/vocab/learned">
                {{ t('vocabNext.hub.learned') }}
              </a>
            </div>
          </p-card>
        }

        @if (hasStartError()) {
          <div class="banner-error mt-4" role="alert">
            <p>{{ t(startErrorMessageKey()) }}</p>
            @if (canRetryStart()) {
              <button pButton type="button" class="mt-3 min-h-11" (click)="store.retry()">
                {{ t('vocabNext.player.retry') }}
              </button>
            }
          </div>
        }
      }
    </section>
  `,
})
export class ReviewPage {
  private readonly api = inject(VocabularyNextApi);
  readonly store = inject(SessionStudyStore);
  readonly identity = inject(StudyIdentity);
  private statsRequest?: Subscription;
  private readonly destroyRef = inject(DestroyRef);

  readonly modes = REVIEW_MODES;
  selectedMode: 'FLASHCARD' | 'REVERSE' = 'FLASHCARD';

  readonly stats = signal<ProgressStatsDto | null>(null);
  readonly loading = signal(true);
  readonly starting = computed(() => this.store.state().phase === 'SUBMITTING');
  readonly error = signal<VocabularyApiError | null>(null);

  constructor() {
    effect((onCleanup) => {
      this.identity.userId();
      untracked(() => this.loadStats());
      onCleanup(() => this.statsRequest?.unsubscribe());
    });
  }

  loadStats(): void {
    this.statsRequest?.unsubscribe();
    this.stats.set(null);
    this.error.set(null);
    const userId = this.identity.userId();
    if (!userId) {
      this.loading.set(false);
      return;
    }
    this.loading.set(true);
    this.statsRequest = this.api
      .progressStats()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (st) => {
          if (this.identity.userId() !== userId) return;
          this.stats.set(st);
          this.loading.set(false);
        },
        error: (error: VocabularyApiError) => {
          if (this.identity.userId() !== userId) return;
          this.stats.set(null);
          this.error.set(error);
          this.loading.set(false);
        },
      });
  }

  hasStartError(): boolean {
    return [
      'DEPENDENCY',
      'ERROR',
      'VALIDATION',
      'PAYWALL',
      'UNAUTHORIZED',
      'ACCOUNT_BLOCKED',
      'MAINTENANCE',
    ].includes(this.store.state().phase);
  }

  canRetryStart(): boolean {
    return ['DEPENDENCY', 'ERROR', 'VALIDATION'].includes(this.store.state().phase);
  }

  startErrorMessageKey(): string {
    switch (this.store.state().phase) {
      case 'UNAUTHORIZED':
        return 'vocabNext.errors.login';
      case 'PAYWALL':
        return 'vocabNext.errors.premium';
      case 'ACCOUNT_BLOCKED':
        return 'vocabNext.errors.account';
      case 'MAINTENANCE':
        return 'vocabNext.errors.writesDisabled';
      case 'VALIDATION':
        return 'vocabNext.errors.validation';
      case 'DEPENDENCY':
        return 'vocabNext.errors.dependency';
      default:
        return 'vocabNext.errors.generic';
    }
  }

  startReview(): void {
    if (this.starting() || !this.identity.userId()) return;
    this.store.create({
      source: 'DAILY_DUE',
      sourceId: null,
      intent: 'SRS',
      mode: this.selectedMode,
      limit: 20,
      seed: Date.now(),
    });
  }
}
