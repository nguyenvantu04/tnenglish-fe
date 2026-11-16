import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import { Message } from 'primeng/message';
import { StrokeIcon } from '../../../shared/components/stroke-icon/stroke-icon';

@Component({
  selector: 'app-session-feedback',
  standalone: true,
  imports: [TranslocoDirective, Message, StrokeIcon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="mt-4" *transloco="let t" role="status" aria-live="polite">
      @if (outcome() === 'CORRECT') {
        <p-message severity="success" [motionOptions]="{ disabled: true }">
          {{ t('vocabNext.player.checkCorrect') }}
        </p-message>
      } @else if (outcome() === 'INCORRECT') {
        <p-message severity="error" [dt]="incorrectTokens" [motionOptions]="{ disabled: true }">
          <div class="flex min-w-0 items-start gap-3 text-sm leading-6">
            <span class="mt-0.5 shrink-0 text-[var(--color-danger-600)]">
              <app-stroke-icon name="x" iconClass="h-5 w-5" />
            </span>
            <div class="min-w-0">
              <p class="font-medium text-[var(--color-danger-600)]">{{ t('vocabNext.player.checkIncorrect') }}</p>
              @if (answer()) {
                <p class="mt-1 font-normal text-[var(--color-on-surface-muted)] [overflow-wrap:anywhere]">
                  {{ t('vocabNext.player.yourAnswer') }}<span class="font-medium text-[var(--color-on-surface)]">{{ answer() }}</span>
                </p>
              }
            </div>
          </div>
        </p-message>
      } @else if (outcome() === 'REVEALED') {
        <p-message severity="secondary" [motionOptions]="{ disabled: true }">
          {{ t('vocabNext.player.checkRevealed') }}
        </p-message>
      }
    </div>
  `,
})
export class SessionFeedback {
  // Learning feedback is not a system failure: reserve semantic red for the cue,
  // not the entire learner response. Scope tokens to this Message instance only.
  readonly incorrectTokens = {
    root: { borderRadius: 'var(--radius-token)' },
    content: { padding: '0.875rem 1rem' },
    text: { fontSize: '0.875rem', fontWeight: '400' },
    colorScheme: { light: { error: {
      background: 'var(--color-surface)', borderColor: 'var(--hairline-strong)',
      color: 'var(--color-on-surface)', shadow: 'none',
    } } },
  };
  readonly outcome = input<string | null>(null);
  readonly answer = input<string | null>(null);
}
