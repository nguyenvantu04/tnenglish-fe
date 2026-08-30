import { inject, Injectable } from '@angular/core';
import { forkJoin, Observable } from 'rxjs';
import { map, shareReplay } from 'rxjs/operators';

import { DailyActivityResponse, StreakResponse } from '../dto/daily-activity.dto';
import { WeeklyLeaderboardResponse } from '../dto/leaderboard.dto';
import { DailyActivityService } from './daily-activity.service';
import { HomeOverviewCacheService } from './home-overview-cache.service';
import { LeaderboardService } from './leaderboard.service';
import { VocabProgressService } from '../../vocab/services/vocab-progress.service';
import { VocabProgressStatsResponse } from '../../vocab/dto/vocab-progress-stats.dto';

export interface HomeOverviewResponse {
  today: DailyActivityResponse;
  streak: StreakResponse;
  history: DailyActivityResponse[];
  progress: VocabProgressStatsResponse;
  leaderboard: WeeklyLeaderboardResponse;
}

@Injectable({ providedIn: 'root' })
export class HomeOverviewService {
  private readonly dailyActivityService = inject(DailyActivityService);
  private readonly leaderboardService = inject(LeaderboardService);
  private readonly overviewCache = inject(HomeOverviewCacheService);
  private readonly vocabProgressService = inject(VocabProgressService);
  private overviewRequest$: Observable<HomeOverviewResponse> | null = null;
  private requestVersion = -1;
  private cachedToDate = '';

  getOverview(forceRefresh = false): Observable<HomeOverviewResponse> {
    const currentVersion = this.overviewCache.currentVersion();
    const range = this.buildRecentRange();
    if (
      forceRefresh ||
      !this.overviewRequest$ ||
      this.requestVersion !== currentVersion ||
      this.cachedToDate !== range.to
    ) {
      this.requestVersion = currentVersion;
      this.cachedToDate = range.to;
      this.overviewRequest$ = forkJoin({
        today: this.dailyActivityService.getToday().pipe(
          map((res) => res.data ?? this.createEmptyToday(range.to)),
        ),
        streak: this.dailyActivityService.getStreak().pipe(
          map((res) => res.data ?? { currentStreak: 0 }),
        ),
        history: this.dailyActivityService.getHistory(range.from, range.to).pipe(
          map((res) => res.data ?? []),
        ),
        progress: this.vocabProgressService.getStats().pipe(
          map((res) => res.data ?? { wordsLearned: 0, dueToday: 0, mastered: 0 }),
        ),
        leaderboard: this.leaderboardService.getWeekly(5).pipe(
          map((res) => res.data ?? {
            from: range.from,
            to: range.to,
            topUsers: [],
            currentUser: {
              rank: null,
              userId: '',
              userName: '',
              avatarUrl: null,
              totalStudyMinutes: 0,
              currentUser: true,
            },
          }),
        ),
      }).pipe(shareReplay(1));
    }

    return this.overviewRequest$;
  }

  clearCache(): void {
    this.overviewCache.invalidate();
    this.overviewRequest$ = null;
  }

  private createEmptyToday(activityDate: string): DailyActivityResponse {
    return {
      activityDate,
      newWordsLearned: 0,
      wordsReviewed: 0,
      studyMinutes: 0,
      goalReached: false,
      dailyGoalMinutes: 0,
      checkedIn: false,
    };
  }

  private buildRecentRange(): { from: string; to: string } {
    const today = new Date();
    const from = new Date(today);
    from.setDate(today.getDate() - 6);
    return {
      from: this.toDateOnly(from),
      to: this.toDateOnly(today),
    };
  }

  private toDateOnly(value: Date): string {
    const year = value.getFullYear();
    const month = String(value.getMonth() + 1).padStart(2, '0');
    const day = String(value.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }
}
