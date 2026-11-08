import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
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
  imports: [RouterLink, FormsModule, StrokeIcon, TranslocoDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="mx-auto max-w-3xl px-4 py-8" *transloco="let t">
      <header class="mb-6">
        <a class="text-sm text-[var(--color-brand-600)]" routerLink="/vocab">{{
          t('vocabNext.common.back')
        }}</a>
        <h1 class="mt-3 font-display text-3xl font-bold">{{ t('vocabNext.review.title') }}</h1>
      </header>

      @if (loading()) {
        <p>{{ t('vocabNext.common.loading') }}...</p>
      } @else if (error()) {
        <div class="banner-error mt-4" role="alert">
          <p>{{ t('vocabNext.errors.generic') }}</p>
          <button type="button" class="btn-primary mt-3 min-h-11" (click)="loadStats()">
            {{ t('vocabNext.player.retry') }}
          </button>
        </div>
      } @else if (stats(); as st) {
        @if (st.dueToday > 0) {
          <article class="app-card rounded-[12px] p-6 text-center">
            <app-stroke-icon name="clock" iconClass="h-10 w-10 text-amber-700" />
            <h2 class="mt-3 font-display text-2xl font-bold text-amber-700">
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
                    class="flex min-h-11 items-center gap-3 rounded-[10px] border border-[var(--color-outline)] p-3 cursor-pointer"
                  >
                    <input type="radio" name="reviewMode" [value]="m" [(ngModel)]="selectedMode" />
                    <span class="text-sm font-medium">{{ t('vocabNext.modes.' + m) }}</span>
                  </label>
                }
              </div>
            </fieldset>

            <button
              type="button"
              class="btn-primary min-h-11 w-full sm:w-auto px-8"
              [disabled]="starting()"
              (click)="startReview()"
            >
              {{ t('vocabNext.review.startBtn') }}
            </button>
          </article>
        } @else {
          <article
            class="app-card mx-auto max-w-md rounded-[12px] border-emerald-500/30 bg-emerald-500/5 p-8 text-center"
          >
            <span class="text-4xl">🎉</span>
            <h2 class="mt-3 font-display text-2xl font-bold text-emerald-700 ">
              {{ t('vocabNext.review.allCaughtUp') }}
            </h2>
            <p class="mt-2 text-sm text-[var(--color-on-surface-muted)]">
              {{ t('vocabNext.review.allCaughtUpSubtitle') }}
            </p>

            <div class="mt-6 flex justify-center gap-3">
              <a class="btn-primary min-h-11 inline-flex items-center" routerLink="/vocab">
                {{ t('vocabNext.review.exploreBtn') }}
              </a>
              <a
                class="inline-flex min-h-11 items-center rounded-[12px] border border-[var(--color-outline)] bg-[var(--color-surface-bright)] px-4 text-sm font-medium"
                routerLink="/vocab/learned"
              >
                {{ t('vocabNext.hub.learned') }}
              </a>
            </div>
          </article>
        }

        @if (hasStartError()) {
          <div class="banner-error mt-4" role="alert">
            <p>{{ t(startErrorMessageKey()) }}</p>
            @if (canRetryStart()) {
              <button type="button" class="btn-primary mt-3 min-h-11" (click)="store.retry()">
                {{ t('vocabNext.player.retry') }}
              </button>
            }
          </div>
        }
      }
    </section>
  `,
})
export class ReviewPage implements OnInit {
  private readonly api = inject(VocabularyNextApi);
  readonly store = inject(SessionStudyStore);
  private readonly identity = inject(StudyIdentity);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  readonly modes = REVIEW_MODES;
  selectedMode: 'FLASHCARD' | 'REVERSE' = 'FLASHCARD';

  readonly stats = signal<ProgressStatsDto | null>(null);
  readonly loading = signal(true);
  readonly starting = computed(() => this.store.state().phase === 'SUBMITTING');
  readonly error = signal<VocabularyApiError | null>(null);

  ngOnInit(): void {
    this.loadStats();
  }

  loadStats(): void {
    this.loading.set(true);
    this.error.set(null);
    this.api
      .progressStats()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (st) => {
          this.stats.set(st);
          this.loading.set(false);
        },
        error: (error: VocabularyApiError) => {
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
