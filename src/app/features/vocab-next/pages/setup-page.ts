import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { TranslocoDirective } from '@jsverse/transloco';
import { ButtonModule } from 'primeng/button';
import { StudySessionDialog } from '../components/study-session-dialog';

/** Compatibility entry for saved daily-review links; configuration has one implementation. */
@Component({
  selector: 'app-vocab-setup',
  standalone: true,
  imports: [RouterLink, TranslocoDirective, ButtonModule, StudySessionDialog],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="vocab-page space-y-4" *transloco="let t">
      <a class="text-sm text-[var(--color-brand-600)]" routerLink="/vocab/review">{{
        t('vocabNext.common.back')
      }}</a>
      <h1 class="font-display text-2xl font-semibold">{{ t('vocabNext.setup.dailySubtitle') }}</h1>
      <button pButton type="button" (click)="open.set(true)">
        {{ t('vocabNext.setup.dailyOpen') }}
      </button>
    </section>
    <app-study-session-dialog [visible]="open()" source="DAILY_DUE" (closed)="close()" />
  `,
})
export class SetupPage {
  private readonly router = inject(Router);
  readonly open = signal(true);
  close(): void {
    this.open.set(false);
    void this.router.navigate(['/vocab/review'], { replaceUrl: true });
  }
}
