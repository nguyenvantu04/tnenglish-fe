import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { DatePipe, LowerCasePipe } from '@angular/common';
import { TranslocoDirective } from '@jsverse/transloco';

import { HomeSidebarComponent } from '../../../home/components/home-sidebar/home-sidebar';
import { SpinnerComponent } from '../../../../shared/components/spinner/spinner.component';
import { FlashcardPracticeComponent } from '../../components/flashcard-practice/flashcard-practice';
import { WordSetService } from '../../services/word-set.service';
import { VocabularyService } from '../../services/vocabulary.service';
import { VocabProgressService } from '../../services/vocab-progress.service';
import { VocabAccessUiService } from '../../services/vocab-access-ui.service';
import { WordSetResponse } from '../../dto/word-set.dto';
import { VocabularyResponse } from '../../dto/vocabulary.dto';
import { WordSetProgressStatsResponse } from '../../dto/vocab-progress-stats.dto';
import { DueWordResponse, UserVocabularyProgressResponse, VocabularyStatus } from '../../dto/vocab-progress.dto';
import { API_CONFIG } from '../../../../core/config/api.config';

@Component({
    selector: 'app-word-set-detail-page',
    standalone: true,
    imports: [HomeSidebarComponent, SpinnerComponent, FlashcardPracticeComponent, TranslocoDirective, RouterLink, DatePipe, LowerCasePipe],
    templateUrl: './word-set-detail-page.html',
    styleUrl: './word-set-detail-page.css',
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WordSetDetailPageComponent implements OnInit {
    private readonly route = inject(ActivatedRoute);
    private readonly router = inject(Router);
    private readonly destroyRef = inject(DestroyRef);
    private readonly wordSetService = inject(WordSetService);
    private readonly vocabularyService = inject(VocabularyService);
    private readonly progressService = inject(VocabProgressService);
    private readonly vocabAccessUi = inject(VocabAccessUiService);

    readonly drawerOpen = signal(false);
    readonly loading = signal(true);
    readonly slug = signal('');
    readonly wordSet = signal<WordSetResponse | null>(null);
    readonly vocabularies = signal<VocabularyResponse[]>([]);
    readonly stats = signal<WordSetProgressStatsResponse>({ totalWords: 0, mastered: 0, learning: 0, newCount: 0, dueToday: 0 });
    readonly dueWords = signal<DueWordResponse[]>([]);
    readonly progressMap = signal<Map<number, UserVocabularyProgressResponse>>(new Map());
    readonly accessState = signal<'none' | 'login-required' | 'premium-required'>('none');

    readonly activeTab = signal<'vocabulary' | 'progress'>('vocabulary');
    readonly viewMode = signal<'card' | 'table'>('card');
    readonly showPractice = signal(false);

    /** ID các từ user đã bấm nghe (đánh dấu đã học), lưu localStorage theo word set. */
    readonly listenedIds = signal<Set<number>>(new Set());
    /** ID từ đang phát âm (để animate nút loa, phát xong sẽ về null). */
    readonly speakingId = signal<number | null>(null);
    private currentWordSetId: number | null = null;

    /** Đã nghe hết tất cả từ trong nhóm chưa -> điều kiện mở khóa luyện tập. */
    readonly allListened = computed(() => {
        const total = this.vocabularies().length;
        return total > 0 && this.listenedIds().size >= total;
    });

    /** Danh sách từ cho phiên luyện tập: toàn bộ từ trong nhóm (map về dạng flashcard). */
    readonly practiceWords = computed<DueWordResponse[]>(() =>
        this.vocabularies().map(v => ({
            progressId: 0,
            status: 'NEW' as VocabularyStatus,
            nextReviewAt: '',
            vocabularyId: v.id,
            word: v.word,
            meaning: v.meaning,
            pronunciation: v.pronunciation,
            exampleSentence: v.exampleSentence,
            audioUrl: v.audioUrl,
            imageUrl: v.imageUrl,
            partOfSpeech: v.partOfSpeech,
            level: v.level,
        }))
    );

    readonly progressList = computed(() => {
        const vocabs = this.vocabularies();
        const map = this.progressMap();
        return vocabs.map(v => ({
            ...v,
            progress: map.get(v.id) ?? null,
        }));
    });

    ngOnInit(): void {
        const sub = this.route.params.subscribe(params => {
            const slug = params['slug'] ?? '';
            const wordSetId = Number(params['wordSetId']);
            this.slug.set(slug);

            if (!wordSetId || isNaN(wordSetId)) {
                this.router.navigate(['/vocab']);
                return;
            }

            this.loadAll(wordSetId);
        });
        this.destroyRef.onDestroy(() => sub.unsubscribe());
    }

    private loadAll(wordSetId: number): void {
        this.loading.set(true);
        this.accessState.set('none');
        this.wordSet.set(null);
        this.vocabularies.set([]);
        this.progressMap.set(new Map());
        this.dueWords.set([]);
        this.currentWordSetId = wordSetId;
        this.loadListened(wordSetId);

        this.wordSetService.getById(wordSetId).subscribe({
            next: res => {
                if (!res.data) {
                    this.loading.set(false);
                    this.router.navigate(['/vocab', this.slug() || '']);
                    return;
                }
                this.wordSet.set(res.data);
                this.loadProtectedData(wordSetId);
            },
            error: (err: HttpErrorResponse) => this.handleInitialAccessError(err),
        });
    }

    private loadProtectedData(wordSetId: number): void {
        this.vocabularyService.getAll({ wordSetId, size: 100 }).subscribe({
            next: res => {
                this.vocabularies.set(res.data?.items ?? []);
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

        this.progressService.getStatsByWordSet(wordSetId).subscribe({
            next: res => { if (res.data) this.stats.set(res.data); },
            error: () => {},
        });

        this.progressService.getProgressByWordSet(wordSetId).subscribe({
            next: res => {
                if (res.data) {
                    const map = new Map<number, UserVocabularyProgressResponse>();
                    res.data.forEach(p => map.set(p.vocabularyId, p));
                    this.progressMap.set(map);
                }
            },
            error: () => {},
        });

        this.progressService.getDueWordsByWordSet(wordSetId, { size: 100 }).subscribe({
            next: res => this.dueWords.set(res.data?.items ?? []),
            error: () => {},
        });
    }

    private handleInitialAccessError(err: HttpErrorResponse): void {
        this.loading.set(false);
        if (err.status === 401) {
            this.accessState.set('login-required');
            return;
        }
        if (err.status === 403) {
            this.accessState.set('premium-required');
            return;
        }
        this.router.navigate(['/vocab', this.slug() || '']);
    }

    handleAccessCta(): void {
        if (this.accessState() === 'login-required') {
            this.vocabAccessUi.redirectToLogin(this.router.url || '/vocab');
            return;
        }
        this.vocabAccessUi.goToUpgrade();
    }

    goBackToSet(): void {
        this.router.navigate(['/vocab', this.slug()]);
    }

    getStatus(vocabId: number): VocabularyStatus | 'NEW' {
        return this.progressMap().get(vocabId)?.status ?? 'NEW';
    }

    openDrawer(): void { this.drawerOpen.set(true); }
    closeDrawer(): void { this.drawerOpen.set(false); }

    startPractice(): void {
        if (this.allListened()) this.showPractice.set(true);
    }

    closePractice(): void { this.showPractice.set(false); }

    onReviewComplete(): void {
        this.showPractice.set(false);
        const ws = this.wordSet();
        if (ws) this.loadAll(ws.id);
    }

    isListened(id: number): boolean {
        return this.listenedIds().has(id);
    }

    isSpeaking(id: number): boolean {
        return this.speakingId() === id;
    }

    speak(v: VocabularyResponse): void {
        this.markListened(v.id);
        this.speakingId.set(v.id);

        if (v.audioUrl) {
            const audio = new Audio(this.fullUrl(v.audioUrl));
            audio.onended = () => this.clearSpeaking(v.id);
            audio.onerror = () => this.clearSpeaking(v.id);
            audio.play().catch(() => this.clearSpeaking(v.id));
            return;
        }

        speechSynthesis.cancel();
        const utterance = new SpeechSynthesisUtterance(v.word);
        utterance.lang = 'en-US';
        utterance.rate = 0.9;
        utterance.onend = () => this.clearSpeaking(v.id);
        utterance.onerror = () => this.clearSpeaking(v.id);
        speechSynthesis.speak(utterance);
    }

    private clearSpeaking(id: number): void {
        if (this.speakingId() === id) this.speakingId.set(null);
    }

    /** Đánh dấu 1 từ là đã nghe (đã học) và lưu localStorage. */
    private markListened(id: number): void {
        if (this.listenedIds().has(id)) return;
        const next = new Set(this.listenedIds());
        next.add(id);
        this.listenedIds.set(next);
        this.saveListened();
    }

    private listenedKey(): string {
        return `vocab-listened-ws-${this.currentWordSetId ?? 'x'}`;
    }

    private loadListened(wordSetId: number): void {
        try {
            const raw = localStorage.getItem(`vocab-listened-ws-${wordSetId}`);
            this.listenedIds.set(raw ? new Set<number>(JSON.parse(raw)) : new Set());
        } catch {
            this.listenedIds.set(new Set());
        }
    }

    private saveListened(): void {
        try {
            localStorage.setItem(this.listenedKey(), JSON.stringify([...this.listenedIds()]));
        } catch {
            // ignore quota/availability errors
        }
    }

    playAudio(url: string | null): void {
        if (!url) return;
        new Audio(this.fullUrl(url)).play();
    }

    fullUrl(path: string): string {
        if (!path) return '';
        if (path.startsWith('http')) return path;
        return `${API_CONFIG.baseUrl}${path.startsWith('/') ? '' : '/'}${path}`;
    }
}
