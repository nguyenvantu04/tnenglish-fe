import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, OnInit, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { NavigationEnd, Router, RouterLink } from '@angular/router';
import { filter } from 'rxjs/operators';
import { TranslocoDirective } from '@jsverse/transloco';

import { HomeSidebarComponent } from '../../../home/components/home-sidebar/home-sidebar';
import { CategoryService } from '../../services/category.service';
import { VocabularySetService } from '../../services/vocabulary-set.service';
import { VocabProgressService } from '../../services/vocab-progress.service';
import { VocabAccessUiService } from '../../services/vocab-access-ui.service';
import { CategoryResponse } from '../../dto/category.dto';
import { VocabularySetResponse } from '../../dto/vocabulary-set.dto';
import { VocabProgressStatsResponse } from '../../dto/vocab-progress-stats.dto';
import { SpinnerComponent } from '../../../../shared/components/spinner/spinner.component';
import { API_CONFIG } from '../../../../core/config/api.config';

@Component({
    selector: 'app-vocab-practice-page',
    standalone: true,
    imports: [HomeSidebarComponent, TranslocoDirective, RouterLink, SpinnerComponent],
    templateUrl: './vocab-practice-page.html',
    styleUrl: './vocab-practice-page.css',
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class VocabPracticePageComponent implements OnInit {
    private readonly router = inject(Router);
    private readonly destroyRef = inject(DestroyRef);
    private readonly categoryService = inject(CategoryService);
    private readonly vocabSetService = inject(VocabularySetService);
    private readonly progressService = inject(VocabProgressService);
    private readonly vocabAccessUi = inject(VocabAccessUiService);

    readonly drawerOpen = signal(false);
    readonly categories = signal<CategoryResponse[]>([]);
    readonly vocabSets = signal<VocabularySetResponse[]>([]);
    readonly stats = signal<VocabProgressStatsResponse>({ wordsLearned: 0, dueToday: 0, mastered: 0 });
    readonly activeCategory = signal<number | null>(null);
    readonly loading = signal(false);
    readonly statsRequireLogin = signal(false);

    readonly filteredSets = computed(() => {
        const catId = this.activeCategory();
        const sets = this.vocabSets();
        if (catId === null) return sets;
        return sets.filter(s => s.categories.some(c => c.id === catId));
    });

    constructor() {
        const sub = this.router.events
            .pipe(filter((e) => e instanceof NavigationEnd))
            .subscribe(() => this.drawerOpen.set(false));
        this.destroyRef.onDestroy(() => sub.unsubscribe());
    }

    ngOnInit(): void {
        this.loadCategories();
        this.loadVocabSets();
        this.loadStats();
    }

    selectCategory(categoryId: number | null): void {
        this.activeCategory.set(categoryId);
    }

    openDrawer(): void {
        this.drawerOpen.set(true);
    }

    closeDrawer(): void {
        this.drawerOpen.set(false);
    }

    loginToTrackProgress(): void {
        this.vocabAccessUi.redirectToLogin(this.router.url || '/vocab');
    }

    fullUrl(path: string | null): string {
        if (!path) return '';
        if (path.startsWith('http')) return path;
        return `${API_CONFIG.baseUrl}${path}`;
    }

    private loadCategories(): void {
        this.categoryService.getAll({ size: 50 }).subscribe({
            next: (res) => {
                if (res.data) this.categories.set(res.data.items);
            },
        });
    }

    private loadVocabSets(): void {
        this.loading.set(true);
        this.vocabSetService.getAll({ size: 50 }).subscribe({
            next: (res) => {
                if (res.data) this.vocabSets.set(res.data.items);
                this.loading.set(false);
            },
            error: () => this.loading.set(false),
        });
    }

    private loadStats(): void {
        this.progressService.getStats().subscribe({
            next: (res) => {
                this.statsRequireLogin.set(false);
                if (res.data) this.stats.set(res.data);
            },
            error: (err: HttpErrorResponse) => {
                if (err.status === 401) {
                    this.statsRequireLogin.set(true);
                }
            },
        });
    }
}
