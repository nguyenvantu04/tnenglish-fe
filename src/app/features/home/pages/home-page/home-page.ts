import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import { filter } from 'rxjs/operators';

import { HomeSidebarComponent } from '../../components/home-sidebar/home-sidebar';
import { HomeHeaderComponent } from '../../components/home-header/home-header';
import { StatsRowComponent } from '../../components/stats-row/stats-row';
import { PracticeChartComponent } from '../../components/practice-chart/practice-chart';
import { ThisWeekComponent } from '../../components/this-week/this-week';
import { RankingCardComponent } from '../../components/ranking-card/ranking-card';
import { VocabCtaComponent } from '../../components/vocab-cta/vocab-cta';
import { RecommendationSectionComponent } from '../../components/recommendation-section/recommendation-section';

@Component({
    selector: 'app-home-page',
    standalone: true,
    imports: [
        HomeSidebarComponent,
        HomeHeaderComponent,
        StatsRowComponent,
        PracticeChartComponent,
        ThisWeekComponent,
        RankingCardComponent,
        VocabCtaComponent,
        RecommendationSectionComponent,
    ],
    templateUrl: './home-page.html',
    styleUrl: './home-page.css',
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HomePageComponent {
    private readonly router = inject(Router);
    private readonly destroyRef = inject(DestroyRef);

    /** Trạng thái mở drawer mobile (chỉ áp dụng dưới breakpoint lg) */
    readonly drawerOpen = signal<boolean>(false);

    constructor() {
        // Tự đóng drawer mỗi khi điều hướng để menu không che nội dung trang mới
        const sub = this.router.events
            .pipe(filter((e) => e instanceof NavigationEnd))
            .subscribe(() => this.drawerOpen.set(false));
        this.destroyRef.onDestroy(() => sub.unsubscribe());
    }

    openDrawer(): void {
        this.drawerOpen.set(true);
    }

    closeDrawer(): void {
        this.drawerOpen.set(false);
    }
}
