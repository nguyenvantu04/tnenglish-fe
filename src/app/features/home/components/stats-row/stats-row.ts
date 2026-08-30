import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';

import { HomeOverviewService } from '../../services/home-overview.service';

interface StatItem {
  readonly icon: 'flame' | 'time' | 'book' | 'xp';
  readonly value: string;
  readonly unitKey?: string;
  readonly labelKey: string;
  readonly progress?: number;
  readonly progressCurrent?: number;
  readonly progressGoal?: number;
}

@Component({
  selector: 'app-stats-row',
  standalone: true,
  imports: [TranslocoDirective],
  templateUrl: './stats-row.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class StatsRowComponent {
  private readonly homeOverviewService = inject(HomeOverviewService);
  private readonly destroyRef = inject(DestroyRef);

  readonly stats = signal<ReadonlyArray<StatItem>>([
    { icon: 'flame', value: '0', unitKey: 'statsRow.days', labelKey: 'statsRow.currentStreak' },
    { icon: 'time', value: '0', unitKey: 'statsRow.minutes', labelKey: 'statsRow.practiceToday' },
    { icon: 'book', value: '0', labelKey: 'statsRow.wordsLearned' },
    { icon: 'xp', value: '0', labelKey: 'statsRow.masteredWords' },
  ]);

  ngOnInit(): void {
    const sub = this.homeOverviewService.getOverview().subscribe({
      next: (overview) => {
        const dailyGoal = Math.max(overview.today.dailyGoalMinutes || 0, 1);
        const studyMinutes = overview.today.studyMinutes || 0;
        const progressPercent = Math.min(100, Math.round((studyMinutes / dailyGoal) * 100));

        this.stats.set([
          {
            icon: 'flame',
            value: String(overview.streak.currentStreak ?? 0),
            unitKey: 'statsRow.days',
            labelKey: 'statsRow.currentStreak',
          },
          {
            icon: 'time',
            value: String(studyMinutes),
            unitKey: 'statsRow.minutes',
            labelKey: 'statsRow.practiceToday',
            progress: progressPercent,
            progressCurrent: studyMinutes,
            progressGoal: dailyGoal,
          },
          {
            icon: 'book',
            value: String(overview.progress.wordsLearned ?? 0),
            labelKey: 'statsRow.wordsLearned',
          },
          {
            icon: 'xp',
            value: String(overview.progress.mastered ?? 0),
            labelKey: 'statsRow.masteredWords',
          },
        ]);
      },
    });

    this.destroyRef.onDestroy(() => sub.unsubscribe());
  }
}
