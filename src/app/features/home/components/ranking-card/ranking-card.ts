import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';

import { WeeklyLeaderboardEntryResponse } from '../../dto/leaderboard.dto';
import { HomeOverviewService } from '../../services/home-overview.service';

@Component({
    selector: 'app-ranking-card',
    standalone: true,
    imports: [TranslocoDirective],
    templateUrl: './ranking-card.html',
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RankingCardComponent {
    private readonly homeOverviewService = inject(HomeOverviewService);
    private readonly transloco = inject(TranslocoService);
    private readonly destroyRef = inject(DestroyRef);

    readonly loading = signal(true);
    readonly topUsers = signal<ReadonlyArray<WeeklyLeaderboardEntryResponse>>([]);
    readonly currentUser = signal<WeeklyLeaderboardEntryResponse | null>(null);

    readonly hasLeaderboard = computed(() => this.topUsers().length > 0);
    readonly showCurrentUserFooter = computed(() => {
        const currentUser = this.currentUser();
        if (!currentUser || currentUser.rank == null) {
            return false;
        }
        return !this.topUsers().some((entry) => entry.userId === currentUser.userId);
    });

    ngOnInit(): void {
        const sub = this.homeOverviewService.getOverview().subscribe({
            next: (overview) => {
                this.topUsers.set(overview.leaderboard.topUsers ?? []);
                this.currentUser.set(overview.leaderboard.currentUser ?? null);
                this.loading.set(false);
            },
            error: () => {
                this.topUsers.set([]);
                this.currentUser.set(null);
                this.loading.set(false);
            },
        });

        this.destroyRef.onDestroy(() => sub.unsubscribe());
    }

    getDisplayName(entry: WeeklyLeaderboardEntryResponse): string {
        if (entry.currentUser && !entry.userName) {
            return this.transloco.translate('ranking.you');
        }
        return entry.userName;
    }

    getInitials(entry: WeeklyLeaderboardEntryResponse): string {
        const name = this.getDisplayName(entry).trim();
        if (!name) {
            return '?';
        }
        const parts = name.split(/\s+/);
        const first = parts[0]?.[0] ?? '';
        const last = parts.length > 1 ? parts[parts.length - 1][0] : '';
        return (first + last).toUpperCase();
    }

    getMetric(entry: WeeklyLeaderboardEntryResponse): string {
        return `${entry.totalStudyMinutes} ${this.transloco.translate('statsRow.minutes')}`;
    }
}
