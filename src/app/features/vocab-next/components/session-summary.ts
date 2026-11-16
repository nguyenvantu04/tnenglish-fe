import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslocoDirective } from '@jsverse/transloco';
import { ButtonModule } from 'primeng/button';

@Component({
  selector: 'app-session-summary',
  standalone: true,
  imports: [RouterLink, TranslocoDirective, ButtonModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="app-card mt-6 rounded-[12px] p-6 sm:p-8" *transloco="let t" aria-labelledby="session-summary-title">
      <h2 id="session-summary-title" class="font-display text-2xl font-bold text-[var(--color-on-surface)]">{{ t('vocabNext.player.completed') }}</h2>
      <p class="mt-3 tabular-nums text-[var(--color-on-surface-muted)]">{{ t('vocabNext.player.summary', counts()) }}</p>
      <p class="mt-3 text-sm leading-6 text-[var(--color-on-surface-muted)]">{{ t(scheduled() ? 'vocabNext.player.summaryScheduled' : 'vocabNext.player.summaryPractice') }}</p>
      <div class="mt-6 flex flex-wrap gap-3">
        <a pButton class="min-h-11" routerLink="/vocab/learned">{{ t('vocabNext.player.viewProgress') }}</a>
        <a pButton [outlined]="true" class="min-h-11" routerLink="/vocab">{{ t('vocabNext.player.backToLibrary') }}</a>
      </div>
    </section>
  `,
})
export class SessionSummary {
  readonly counts = input.required<{ completed: number; total: number; reinforcement: number }>();
  readonly scheduled = input(false);
}
