import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';

/** Learning goals are independent of the CEFR badge and the lesson's task objectives. */
@Component({
  selector: 'app-content-goal-badges',
  standalone: true,
  imports: [TranslocoDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <span *transloco="let t" class="flex flex-wrap gap-2">
      @for (code of codes(); track code) {
        <span class="rounded-lg bg-[var(--color-surface-muted)] px-2 py-1 text-xs text-[var(--color-on-surface-muted)]">{{ t('classification.goal.' + code) }}</span>
      }
    </span>
  `,
})
export class ContentGoalBadges {
  readonly codes = input<readonly string[]>([]);
}
