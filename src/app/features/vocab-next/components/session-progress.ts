import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import { ProgressBar } from 'primeng/progressbar';
import { SessionQueueProgressDto } from '../api/vocabulary-next.models';

/** Presentation only: counts come from the server snapshot, never from answer clicks. */
@Component({
  selector: 'app-session-progress',
  standalone: true,
  imports: [TranslocoDirective, ProgressBar],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="mt-5" *transloco="let t">
      <div class="mb-2 flex items-center justify-between gap-3 text-sm text-[var(--color-on-surface-muted)]">
        <span>{{ t('vocabNext.player.progress') }}</span>
        <span class="tabular-nums font-semibold text-[var(--color-on-surface)]">{{ done() }}/{{ total() }}</span>
      </div>
      <p-progressbar [value]="percent()" [showValue]="false"
        [attr.aria-label]="t('vocabNext.player.progress')"
        [attr.aria-valuetext]="done() + '/' + total()"
        [dt]="{ height: '0.5rem', background: 'var(--color-brand-100)', value: { background: 'var(--color-brand-500)' } }" />
      @if (queue(); as progress) {
        <div class="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-[var(--color-on-surface-muted)]" role="status" aria-live="polite">
          <span class="tabular-nums">{{ t('vocabNext.player.turnsDone', { count: progress.completedTurns }) }}</span>
          <span class="tabular-nums">{{ t('vocabNext.player.turnsLeft', { count: progress.remainingTurns }) }}</span>
          <span class="tabular-nums">{{ t('vocabNext.player.repeatsLeft', { count: progress.repeatTurns }) }}</span>
          @if (progress.currentExposure > 0) {
            <span class="rounded-full bg-[var(--color-brand-50)] px-3 py-1 text-xs font-medium tabular-nums text-[var(--color-brand-700)]">
              {{ t('vocabNext.player.currentExposure', { count: progress.currentExposure, max: progress.maxExposures }) }}
            </span>
          }
        </div>
      }
      <p class="mt-3 text-xs leading-5 text-[var(--color-on-surface-muted)]">{{ t('vocabNext.player.repeatPolicy') }}</p>
    </div>
  `,
})
export class SessionProgress {
  readonly completed = input.required<number>();
  readonly count = input.required<number>();
  readonly queue = input<SessionQueueProgressDto | null>(null);
  readonly total = computed(() => Math.max(0, this.count()));
  readonly done = computed(() => Math.min(this.total(), Math.max(0, this.completed())));
  readonly percent = computed(() => this.total() > 0 ? this.done() / this.total() * 100 : 0);
}
