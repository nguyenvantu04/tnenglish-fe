import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { DatePipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { PlanMembership } from '../../components/plan-membership';
import { PlanAccessStore } from '../../services/plan-access.store';
import { LearnerNavigation } from '../../../../shared/components/learner-header/learner-header';
import { StrokeIcon } from '../../../../shared/components/stroke-icon/stroke-icon';
import { PlanUsageRow } from '../../services/plan-usage.api';
import { PageScrollDirective } from '../../../../core/navigation/page-scroll.directive';

@Component({
  selector: 'app-plan-usage-page',
  imports: [TranslocoDirective, RouterLink, DatePipe, StrokeIcon, PlanMembership, PageScrollDirective],
  templateUrl: './plan-usage-page.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PlanUsagePage {
  readonly access = inject(PlanAccessStore);
  readonly navigation = inject(LearnerNavigation);
  readonly language = inject(TranslocoService);
  readonly data = this.access.usage;
  readonly loading = this.access.loading;
  readonly error = this.access.error;
  readonly links: Record<string, string> = {
    'speaking.practice': '/home/speaking',
    'writing.grading': '/home/writing',
    'reading.explanation': '/home/reading',
    'vocabulary.context-reading': '/home/wordlist',
    'vocabulary.word-lookup': '/home/wordlist',
  };

  constructor() {
    this.access.ensure();
  }

  load(): void {
    this.access.refresh();
  }

  value(row: PlanUsageRow, value: number | null): string {
    if (value === null || !Number.isFinite(value)) return '—';
    const number = new Intl.NumberFormat(
      this.language.getActiveLang() === 'en' ? 'en-US' : 'vi-VN',
    );
    if (row.feature !== 'speaking.practice') return number.format(value);
    return this.language.translate('planUsage.minutesSeconds', {
      minutes: number.format(Math.floor(value / 60)),
      seconds: number.format(value % 60),
    });
  }

  percent(row: PlanUsageRow): number {
    if (row.used === null || row.limit === null || row.limit <= 0) return 0;
    return Math.min(100, Math.max(0, (row.used * 100) / row.limit));
  }
}
