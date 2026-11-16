import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import { ButtonModule } from 'primeng/button';
import { RatingPreviewDto } from '../api/vocabulary-next.models';
import { StrokeIcon, StrokeIconName } from '../../../shared/components/stroke-icon/stroke-icon';

@Component({
  selector: 'app-session-rating',
  standalone: true,
  imports: [TranslocoDirective, ButtonModule, StrokeIcon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="grid w-full grid-cols-2 gap-3 sm:grid-cols-4" role="group" *transloco="let t"
      [attr.aria-label]="t('vocabNext.player.rateRecall')">
      @for (rating of ratings; track rating; let index = $index) {
        <button pButton type="button" severity="secondary" [dt]="ratingTokens"
          class="relative min-h-28 flex-col justify-center gap-2 rounded-[12px] px-3 py-4 text-sm"
          [disabled]="disabled()" [attr.data-rating]="rating" [attr.aria-keyshortcuts]="index + 1"
          (click)="choose(rating)">
          <span [class]="iconColors[rating]">
            <app-stroke-icon [name]="icons[rating]" iconClass="h-5 w-5" />
          </span>
          <span class="font-medium leading-5">{{ t('vocabNext.player.ratings.' + rating) }}</span>
          @if (!disabled() && scheduled()) {
            @if (preview(rating); as item) {
              <span class="tabular-nums text-xs font-normal leading-4 text-[var(--color-on-surface-muted)]">{{ t('vocabNext.player.reviewDays', { count: item.intervalDays }) }}</span>
            }
          }
          <kbd class="absolute right-2 top-2 hidden text-[10px] font-normal leading-none text-[var(--color-on-surface-muted)] sm:inline" aria-hidden="true">{{ index + 1 }}</kbd>
        </button>
      }
    </div>
  `,
})
export class SessionRating {
  readonly disabled = input(true);
  readonly scheduled = input(false);
  readonly previews = input<RatingPreviewDto[]>([]);
  readonly rate = output<string>();
  readonly ratings = ['AGAIN', 'HARD', 'GOOD', 'EASY'] as const;

  readonly icons: Record<string, StrokeIconName> = { AGAIN: 'x', HARD: 'layers', GOOD: 'check', EASY: 'sparkles' };
  readonly iconColors: Record<string, string> = {
    AGAIN: 'text-[var(--color-danger-600)]', HARD: 'text-[var(--color-gold-600)]',
    GOOD: 'text-[var(--color-emerald-700)]', EASY: 'text-[var(--color-blue-600)]',
  };
  // RemNote-inspired review controls: neutral surfaces, semantic icon accents only.
  readonly ratingTokens = { colorScheme: { light: { root: { secondary: {
    background: 'var(--color-surface-bright)', hoverBackground: 'var(--color-surface)',
    activeBackground: 'var(--color-brand-50)', borderColor: 'var(--hairline-strong)',
    hoverBorderColor: 'var(--color-outline)', activeBorderColor: 'var(--color-outline)',
    color: 'var(--color-on-surface)', hoverColor: 'var(--color-on-surface)', activeColor: 'var(--color-on-surface)',
    focusRing: { color: 'var(--color-brand-500)', shadow: 'none' },
  } } } } };

  choose(rating: string): void {
    if (!this.disabled()) this.rate.emit(rating);
  }

  preview(rating: string): RatingPreviewDto | undefined {
    return this.previews().find((item) => item.rating === rating);
  }
}
