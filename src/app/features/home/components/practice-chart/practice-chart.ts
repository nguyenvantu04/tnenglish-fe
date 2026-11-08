import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  signal,
} from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';

import { HomeOverviewService } from '../../services/home-overview.service';
import { DayPoint } from '../../models/home.model';

interface PracticeDayPoint extends DayPoint {
  readonly isoDate: string;
}

@Component({
  selector: 'app-practice-chart',
  standalone: true,
  imports: [TranslocoDirective],
  templateUrl: './practice-chart.html',
  styleUrl: './practice-chart.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PracticeChartComponent {
  private readonly homeOverviewService = inject(HomeOverviewService);
  private readonly destroyRef = inject(DestroyRef);

  readonly data = signal<ReadonlyArray<DayPoint>>(this.buildEmptyWeek());

  readonly hasData = computed(() => this.data().some((point) => point.minutes > 0));

  readonly maxValue = computed(() => {
    const values = this.data().map((point) => point.minutes);
    return Math.max(10, ...values);
  });

  readonly yAxisValues = computed(() => {
    const maxValue = this.maxValue();
    return [0, 0.25, 0.5, 0.75, 1].map((ratio) => Math.round(maxValue * ratio));
  });

  readonly chartGeometry = computed(() => {
    const points = this.data();
    const w = 600;
    const h = 220;
    const padX = 40;
    const padY = 30;
    const innerW = w - padX * 2;
    const innerH = h - padY * 2;
    const stepX = points.length > 1 ? innerW / (points.length - 1) : 0;
    const maxValue = this.maxValue();

    const coords = points.map((p, i) => {
      const x = padX + stepX * i;
      const y = padY + innerH - (p.minutes / maxValue) * innerH;
      return { x, y };
    });

    const linePath = coords
      .map((c, i) => (i === 0 ? `M ${c.x} ${c.y}` : `L ${c.x} ${c.y}`))
      .join(' ');
    const areaPath = `${linePath} L ${coords[coords.length - 1].x} ${padY + innerH} L ${coords[0].x} ${padY + innerH} Z`;

    return { coords, linePath, areaPath, width: w, height: h, padX, padY, innerH, maxValue };
  });

  ngOnInit(): void {
    const sub = this.homeOverviewService.getOverview().subscribe({
      next: (overview) => {
        const historyMap = new Map(
          overview.history.map((item) => [item.activityDate, item.studyMinutes || 0]),
        );
        this.data.set(
          this.buildEmptyWeek().map((day) => ({
            ...day,
            minutes: historyMap.get(day.isoDate) ?? 0,
          })),
        );
      },
    });

    this.destroyRef.onDestroy(() => sub.unsubscribe());
  }

  private buildEmptyWeek(): ReadonlyArray<PracticeDayPoint> {
    return Array.from({ length: 7 }, (_, index) => {
      const date = new Date();
      date.setDate(date.getDate() - (6 - index));
      const isoDate = this.toDateOnly(date);
      return {
        day: this.getWeekdayLetter(date),
        date: `${String(date.getDate()).padStart(2, '0')}/${String(date.getMonth() + 1).padStart(2, '0')}`,
        minutes: 0,
        isoDate,
      };
    });
  }

  private getWeekdayLetter(date: Date): string {
    return ['S', 'M', 'T', 'W', 'T', 'F', 'S'][date.getDay()] ?? 'S';
  }

  private toDateOnly(value: Date): string {
    const year = value.getFullYear();
    const month = String(value.getMonth() + 1).padStart(2, '0');
    const day = String(value.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }
}
