import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';

import { ToastService } from '../../../../shared/services/toast.service';
import { DailyActivityService } from '../../services/daily-activity.service';
import { HomeOverviewService } from '../../services/home-overview.service';

interface WeekDay {
  readonly letter: string;
  readonly subLetter: string;
  readonly checked: boolean;
}

@Component({
  selector: 'app-this-week',
  standalone: true,
  imports: [TranslocoDirective],
  templateUrl: './this-week.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ThisWeekComponent {
  private readonly dailyActivityService = inject(DailyActivityService);
  private readonly homeOverviewService = inject(HomeOverviewService);
  private readonly toast = inject(ToastService);
  private readonly transloco = inject(TranslocoService);
  private readonly destroyRef = inject(DestroyRef);

  readonly days = signal<ReadonlyArray<WeekDay>>(this.buildEmptyWeek());
  readonly reachedDays = signal(0);
  readonly todayStudyMinutes = signal(0);
  readonly todayGoalMinutes = signal(0);
  readonly checkedInToday = signal(false);
  readonly checkingIn = signal(false);

  readonly canCheckIn = computed(() =>
    this.todayStudyMinutes() >= this.todayGoalMinutes() &&
    this.todayGoalMinutes() > 0 &&
    !this.checkedInToday(),
  );


  ngOnInit(): void {
    this.loadOverview();
  }

  checkInToday(): void {
    if (!this.canCheckIn() || this.checkingIn()) {
      return;
    }

    this.checkingIn.set(true);
    const sub = this.dailyActivityService.checkInToday().subscribe({
      next: () => {
        this.checkingIn.set(false);
        this.toast.success(this.transloco.translate('home.checkInSuccess'));
        this.loadOverview(true);
      },
      error: (err) => {
        this.checkingIn.set(false);
        this.toast.error(err?.error?.message ?? this.transloco.translate('home.checkInError'));
      },
    });

    this.destroyRef.onDestroy(() => sub.unsubscribe());
  }


  private loadOverview(forceRefresh = false): void {
    const sub = this.homeOverviewService.getOverview(forceRefresh).subscribe({
      next: (overview) => {
        const historyMap = new Map(
          overview.history.map((item) => [item.activityDate, Boolean(item.checkedIn)]),
        );
        const days = this.buildEmptyWeek().map((day) => ({
          ...day,
          checked: historyMap.get(day.isoDate) ?? false,
        }));
        this.days.set(days);
        this.reachedDays.set(days.filter((day) => day.checked).length);
        this.todayStudyMinutes.set(overview.today.studyMinutes || 0);
        this.todayGoalMinutes.set(overview.today.dailyGoalMinutes || 0);
        this.checkedInToday.set(Boolean(overview.today.checkedIn));
      },
    });

    this.destroyRef.onDestroy(() => sub.unsubscribe());
  }

  private buildEmptyWeek(): Array<WeekDay & { isoDate: string }> {
    return Array.from({ length: 7 }, (_, index) => {
      const date = new Date();
      date.setDate(date.getDate() - (6 - index));
      const letter = ['S', 'M', 'T', 'W', 'T', 'F', 'S'][date.getDay()] ?? 'S';
      return {
        letter,
        subLetter: letter,
        checked: false,
        isoDate: this.toDateOnly(date),
      };
    });
  }

  private toDateOnly(value: Date): string {
    const year = value.getFullYear();
    const month = String(value.getMonth() + 1).padStart(2, '0');
    const day = String(value.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }
}
