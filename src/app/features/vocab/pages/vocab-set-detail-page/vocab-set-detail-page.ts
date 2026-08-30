import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, OnInit, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { TranslocoDirective } from '@jsverse/transloco';

import { HomeSidebarComponent } from '../../../home/components/home-sidebar/home-sidebar';
import { SpinnerComponent } from '../../../../shared/components/spinner/spinner.component';
import { VocabularySetService } from '../../services/vocabulary-set.service';
import { WordSetService } from '../../services/word-set.service';
import { VocabAccessUiService } from '../../services/vocab-access-ui.service';
import { UserService } from '../../../user/services/user-service';
import { VocabularySetResponse } from '../../dto/vocabulary-set.dto';
import { WordSetResponse } from '../../dto/word-set.dto';
import { UserResponse } from '../../../user/dto/user.dto';
import { API_CONFIG } from '../../../../core/config/api.config';

@Component({
    selector: 'app-vocab-set-detail-page',
    standalone: true,
    imports: [HomeSidebarComponent, SpinnerComponent, TranslocoDirective, RouterLink],
    templateUrl: './vocab-set-detail-page.html',
    styleUrl: './vocab-set-detail-page.css',
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class VocabSetDetailPageComponent implements OnInit {
    private readonly route = inject(ActivatedRoute);
    private readonly router = inject(Router);
    private readonly destroyRef = inject(DestroyRef);
    private readonly vocabSetService = inject(VocabularySetService);
    private readonly wordSetService = inject(WordSetService);
    private readonly userService = inject(UserService);
    private readonly vocabAccessUi = inject(VocabAccessUiService);

    readonly drawerOpen = signal(false);
    readonly vocabSet = signal<VocabularySetResponse | null>(null);
    readonly wordSets = signal<WordSetResponse[]>([]);
    readonly user = signal<UserResponse | null>(null);
    readonly loading = signal(true);
    readonly activeWordSetId = signal<number | null>(null);
    readonly accessState = signal<'none' | 'login-required' | 'premium-required'>('none');

    readonly filteredWordSets = computed(() => {
        const id = this.activeWordSetId();
        const sets = this.wordSets();
        if (id === null) return sets;
        return sets.filter(ws => ws.id === id);
    });

    readonly showLoginBanner = computed(() => this.accessState() === 'login-required');
    readonly showPremiumBanner = computed(() => this.accessState() === 'premium-required');
    readonly canBrowseWordSets = computed(() => this.accessState() === 'none');

    ngOnInit(): void {
        const sub = this.route.params.subscribe((params) => {
            const slug = params['slug'];
            if (slug) this.loadVocabSet(slug);
        });
        this.destroyRef.onDestroy(() => sub.unsubscribe());
    }

    selectWordSet(id: number | null): void {
        this.activeWordSetId.set(id);
    }

    goToWordSet(ws: WordSetResponse): void {
        const slug = this.vocabSet()?.slug;
        if (slug) {
            this.router.navigate(['/vocab', slug, ws.id]);
        }
    }

    handleAccessCta(): void {
        if (this.accessState() === 'login-required') {
            this.vocabAccessUi.redirectToLogin(this.router.url || '/vocab');
            return;
        }

        this.vocabAccessUi.goToUpgrade();
    }

    fullUrl(path: string | null): string {
        if (!path) return '';
        if (path.startsWith('http')) return path;
        return `${API_CONFIG.baseUrl}${path}`;
    }

    openDrawer(): void { this.drawerOpen.set(true); }
    closeDrawer(): void { this.drawerOpen.set(false); }

    private loadVocabSet(slug: string): void {
        this.loading.set(true);
        this.accessState.set('none');
        this.wordSets.set([]);

        this.vocabSetService.getBySlug(slug).subscribe({
            next: (res) => {
                const set = res.data;
                if (!set) {
                    this.router.navigate(['/vocab']);
                    return;
                }
                this.vocabSet.set(set);
                this.resolveAccessAndLoadWordSets(set);
            },
            error: () => {
                this.loading.set(false);
                this.router.navigate(['/vocab']);
            },
        });
    }

    private resolveAccessAndLoadWordSets(set: VocabularySetResponse): void {
        this.userService.getMe().subscribe({
            next: (res) => {
                const user = res.data ?? null;
                this.user.set(user);

                if (!user) {
                    this.accessState.set('login-required');
                    this.loading.set(false);
                    return;
                }

                const canAccessPremium = user.role === 'ADMIN' || user.premiumActive === true;
                if (set.plan === 'PREMIUM' && !canAccessPremium) {
                    this.accessState.set('premium-required');
                    this.loading.set(false);
                    return;
                }

                this.loadWordSets(set.id);
            },
            error: (err: HttpErrorResponse) => {
                this.loading.set(false);
                if (err.status === 401) {
                    this.user.set(null);
                    this.accessState.set('login-required');
                    return;
                }
                if (err.status === 403) {
                    this.accessState.set('premium-required');
                }
            },
        });
    }

    private loadWordSets(vocabularySetId: number): void {
        this.wordSetService.getAll({ vocabularySetId, size: 100 }).subscribe({
            next: (res) => {
                this.accessState.set('none');
                if (res.data) this.wordSets.set(res.data.items);
                this.loading.set(false);
            },
            error: (err: HttpErrorResponse) => {
                this.loading.set(false);
                if (err.status === 401) {
                    this.accessState.set('login-required');
                    return;
                }
                if (err.status === 403) {
                    this.accessState.set('premium-required');
                }
            },
        });
    }
}
