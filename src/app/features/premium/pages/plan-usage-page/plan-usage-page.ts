import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subscription } from 'rxjs';
import { LearnerNavigation } from '../../../../shared/components/learner-header/learner-header';
import { StrokeIcon } from '../../../../shared/components/stroke-icon/stroke-icon';
import { PlanUsage, PlanUsageApi, PlanUsageRow } from '../../services/plan-usage.api';

@Component({
  selector: 'app-plan-usage-page',
  imports: [TranslocoDirective, RouterLink, DatePipe, StrokeIcon],
  templateUrl: './plan-usage-page.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PlanUsagePage {
  private readonly api = inject(PlanUsageApi);
  private readonly destroy = inject(DestroyRef);
  readonly navigation = inject(LearnerNavigation);
  readonly language = inject(TranslocoService);
  readonly data = signal<PlanUsage | null>(null);
  readonly loading = signal(false);
  readonly error = signal(false);
  private read?: Subscription;
  private restoreRetryFocus = false;
  readonly links: Record<string, string> = {
    'speaking.practice': '/home/speaking',
    'writing.grading': '/home/writing',
    'reading.explanation': '/home/reading',
    'vocabulary.context-reading': '/home/wordlist',
    'vocabulary.word-lookup': '/home/wordlist',
  };

  constructor() { this.load(); }

  load(): void {
    const active = document.activeElement;
    this.restoreRetryFocus = active instanceof HTMLElement && active.dataset['usageRetry'] === 'true';
    this.read?.unsubscribe();
    this.data.set(null); this.loading.set(true); this.error.set(false);
    this.read = this.api.usage().pipe(takeUntilDestroyed(this.destroy)).subscribe({
      next: data => {
        if (!data || !['FREE', 'PREMIUM'].includes(data.plan) || !Array.isArray(data.features) || data.features.length !== 5) {
          this.showError(); return;
        }
        this.data.set(data); this.loading.set(false);
      },
      error: () => this.showError(),
    });
  }

  private showError(): void {
    this.error.set(true); this.loading.set(false);
    if (this.restoreRetryFocus) requestAnimationFrame(() => document.querySelector<HTMLButtonElement>('[data-usage-retry="true"]')?.focus());
  }

  value(row: PlanUsageRow, value: number | null): string {
    if (value === null || !Number.isFinite(value)) return '—';
    const number = new Intl.NumberFormat(this.language.getActiveLang() === 'en' ? 'en-US' : 'vi-VN');
    if (row.feature !== 'speaking.practice') return number.format(value);
    return this.language.translate('planUsage.minutesSeconds', {
      minutes: number.format(Math.floor(value / 60)), seconds: number.format(value % 60),
    });
  }

  percent(row: PlanUsageRow): number {
    if (row.used === null || row.limit === null || row.limit <= 0) return 0;
    return Math.min(100, Math.max(0, row.used * 100 / row.limit));
  }
}
