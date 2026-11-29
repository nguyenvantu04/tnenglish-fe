import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslocoDirective } from '@jsverse/transloco';
import { ButtonModule } from 'primeng/button';
import { MascotComponent } from '../../../shared/components/mascot/mascot';

@Component({
  selector: 'app-session-summary',
  standalone: true,
  imports: [RouterLink, TranslocoDirective, ButtonModule, MascotComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section
      class="app-card mt-6 rounded-xl p-6 sm:p-8"
      *transloco="let t"
      aria-labelledby="session-summary-title"
    >
      <div class="flex flex-col items-start gap-5 sm:flex-row sm:items-center">
        <app-mascot mood="celebrate" size="lg" [interactive]="true" />
        <div class="min-w-0 flex-1">
          <h2
            id="session-summary-title"
            class="font-display text-2xl font-bold text-[var(--color-on-surface)]"
          >
            {{ t('vocabNext.player.completed') }}
          </h2>
          <p class="mt-3 tabular-nums text-[var(--color-on-surface-muted)]">
            {{ t('vocabNext.player.summary', counts()) }}
          </p>
          <p class="mt-3 text-sm leading-6 text-[var(--color-on-surface-muted)]">
            {{
              t(
                scheduled()
                  ? 'vocabNext.player.summaryScheduled'
                  : 'vocabNext.player.summaryPractice'
              )
            }}
          </p>
        </div>
      </div>
      <div class="mt-6 flex flex-wrap gap-3">
        <a pButton class="min-h-11" routerLink="/vocab/learned">{{
          t('vocabNext.player.viewProgress')
        }}</a>
        <a pButton [outlined]="true" class="min-h-11" routerLink="/vocab">{{
          t('vocabNext.player.backToLibrary')
        }}</a>
      </div>
    </section>
  `,
})
export class SessionSummary {
  readonly counts = input.required<{ completed: number; total: number; reinforcement: number }>();
  readonly scheduled = input(false);
}
