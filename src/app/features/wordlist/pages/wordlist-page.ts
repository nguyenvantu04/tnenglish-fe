import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { NgSelectComponent, NgOptionComponent } from '@ng-select/ng-select';
import { DropdownDefaultsDirective } from '../../../shared/directives/dropdown-defaults';
import { NavigationEnd, Router } from '@angular/router';
import { PageNavigation, pageIndex } from '../../../shared/navigation/page-navigation';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { Subject, Subscription, debounceTime, filter } from 'rxjs';
import { AuthService } from '../../../core/services/auth.service';
import { AuthNavigationService } from '../../../core/services/auth-navigation.service';
import { StrokeIcon } from '../../../shared/components/stroke-icon/stroke-icon';
import { ToastService } from '../../../shared/services/toast.service';
import { HomeSidebarComponent } from '../../home/components/home-sidebar/home-sidebar';
import { StudyAudio } from '../../vocab-next/audio/study-audio';
import { VocabularyApiError } from '../../vocab-next/api/vocabulary-next.models';
import { WordlistApi } from '../api/wordlist.api';
import {
  SavedWordDto,
  SavedWordSource,
  WordlistSort,
  WordlistStatusFilter,
} from '../api/wordlist.models';
import { isCapturableWord } from '../capture/word-capture.service';
import { WordCaptureDirective } from '../capture/word-capture.directive';
import { PaginationComponent } from '../../../shared/components/pagination/pagination';
import { WordlistStore, cleanSelectedWord } from '../services/wordlist-store';

export const MASTERY_STREAK = 3;

interface EditDraft {
  meaning: string;
  pronunciation: string;
  note: string;
}

type PracticePhase = 'idle' | 'loading' | 'question' | 'revealed' | 'done' | 'empty';

@Component({
  selector: 'app-wordlist-page',
  providers: [PageNavigation],
  standalone: true,
  imports: [
    FormsModule,
    DatePipe,
    TranslocoDirective,
    StrokeIcon,
    HomeSidebarComponent,
    WordCaptureDirective,
    PaginationComponent,
    NgSelectComponent,
    NgOptionComponent,
    DropdownDefaultsDirective,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './wordlist-page.html',
})
export class WordlistPage {
  private readonly api = inject(WordlistApi);
  readonly store = inject(WordlistStore);
  private readonly auth = inject(AuthService);
  private readonly authNavigation = inject(AuthNavigationService);
  private readonly router = inject(Router);
  private readonly navigation = inject(PageNavigation);
  private readonly toast = inject(ToastService);
  private readonly transloco = inject(TranslocoService);
  private readonly audio = inject(StudyAudio);
  private readonly destroyRef = inject(DestroyRef);

  readonly isAuthenticated = this.auth.isAuthenticated;
  readonly masteryStreak = MASTERY_STREAK;
  readonly drawerOpen = signal(false);

  readonly statusTabs: ReadonlyArray<WordlistStatusFilter> = ['ALL', 'LEARNING', 'MASTERED'];
  readonly sourceOptions: ReadonlyArray<SavedWordSource | 'ALL'> = [
    'ALL',
    'DICTATION',
    'SHADOWING',
    'READING',
    'VOCABULARY',
    'MANUAL',
    'OTHER',
  ];

  // Bộ lọc
  readonly keyword = signal('');
  readonly status = signal<WordlistStatusFilter>('ALL');
  readonly source = signal<SavedWordSource | 'ALL'>('ALL');
  readonly sort = signal<WordlistSort>('RECENT');
  readonly page = signal(0);
  readonly pageSize = signal(20);
  readonly pageSizeOptions = [10, 20, 50] as const;

  // Dữ liệu
  readonly words = signal<SavedWordDto[]>([]);
  readonly totalElements = signal(0);
  readonly totalPages = signal(0);
  readonly loading = signal(false);
  readonly error = signal<VocabularyApiError | null>(null);
  readonly isFiltered = computed(
    () => !!this.keyword().trim() || this.status() !== 'ALL' || this.source() !== 'ALL',
  );

  // Thêm từ thủ công
  readonly addOpen = signal(false);
  readonly addWord = signal('');
  readonly addMeaning = signal('');
  readonly addNote = signal('');
  readonly addError = signal(false);
  readonly adding = signal(false);

  // Sửa từ
  readonly editingId = signal<number | null>(null);
  readonly draft = signal<EditDraft>({ meaning: '', pronunciation: '', note: '' });
  readonly busyId = signal<number | null>(null);

  // Ôn tập
  readonly practicePhase = signal<PracticePhase>('idle');
  readonly practiceWords = signal<SavedWordDto[]>([]);
  readonly practiceIndex = signal(0);
  readonly practiceCorrect = signal(0);
  readonly currentPractice = computed(() => this.practiceWords()[this.practiceIndex()] ?? null);
  readonly practiceProgress = computed(() => {
    const total = this.practiceWords().length;
    return total ? Math.round((this.practiceIndex() / total) * 100) : 0;
  });

  private readonly keywordInput$ = new Subject<string>();
  private request?: Subscription;
  private practiceRequest?: Subscription;

  constructor() {
    this.navigation.panel('add', this.addOpen, false);
    this.navigation.panel('edit', this.editingId, null);
    this.navigation.panel('practice', this.practicePhase, 'idle');
    this.navigation.watch((params) => {
      this.keyword.set(params['keyword'] ?? '');
      this.status.set(this.statusTabs.includes(params['status']) ? params['status'] : 'ALL');
      this.source.set(this.sourceOptions.includes(params['source']) ? params['source'] : 'ALL');
      this.sort.set(params['sort'] === 'ALPHABETICAL' ? 'ALPHABETICAL' : 'RECENT');
      this.page.set(pageIndex(params['page']));
      const rawSize = Number(params['size'] ?? 20);
      this.pageSize.set([10, 20, 50].includes(rawSize) ? rawSize : 20);
    });
    const navSub = this.router.events
      .pipe(filter((e) => e instanceof NavigationEnd))
      .subscribe(() => this.drawerOpen.set(false));
    const kwSub = this.keywordInput$.pipe(debounceTime(300)).subscribe((value) => {
      this.navigateFilters({ keyword: value.trim() || null, page: null });
    });
    this.destroyRef.onDestroy(() => {
      navSub.unsubscribe();
      kwSub.unsubscribe();
      this.request?.unsubscribe();
      this.practiceRequest?.unsubscribe();
    });

    // Tải lại khi bộ lọc/trang/đăng nhập đổi.
    effect(() => {
      const query = {
        keyword: this.keyword(),
        status: this.status(),
        source: this.source(),
        sort: this.sort(),
        page: this.page(),
        size: this.pageSize(),
      };
      this.auth.authRevision();
      const authed = this.auth.isAuthenticated();
      untracked(() => {
        if (!authed) {
          this.words.set([]);
          return;
        }
        this.load(query);
      });
    });
  }

  private load(query: Parameters<WordlistApi['list']>[0]): void {
    this.request?.unsubscribe();
    this.loading.set(true);
    this.error.set(null);
    this.request = this.api.list(query).subscribe({
      next: (page) => {
        this.words.set(page.items);
        this.totalElements.set(page.totalElements);
        this.totalPages.set(page.totalPages);
        this.loading.set(false);
      },
      error: (error: VocabularyApiError) => {
        this.error.set(error);
        this.loading.set(false);
      },
    });
  }

  reload(): void {
    this.load({
      keyword: this.keyword(),
      status: this.status(),
      source: this.source(),
      sort: this.sort(),
      page: this.page(),
      size: this.pageSize(),
    });
    this.store.refreshCounts();
  }

  // ===== Layout =====
  openDrawer(): void {
    this.drawerOpen.set(true);
  }

  closeDrawer(): void {
    this.drawerOpen.set(false);
  }

  login(): void {
    void this.authNavigation.redirectToLogin('/home/wordlist');
  }

  // ===== Bộ lọc =====
  onKeyword(value: string): void {
    this.keywordInput$.next(value);
  }

  private navigateFilters(params: Record<string, string | number | null>): void {
    this.navigation.update(params);
  }

  setStatus(value: WordlistStatusFilter): void {
    this.navigateFilters({ status: value === 'ALL' ? null : value, page: null });
  }

  setSource(value: SavedWordSource | 'ALL'): void {
    this.navigateFilters({ source: value === 'ALL' ? null : value, page: null });
  }

  setSort(value: WordlistSort): void {
    this.navigateFilters({ sort: value === 'RECENT' ? null : value, page: null });
  }

  goPage(delta: number): void {
    const next = this.page() + delta;
    if (next < 0 || next >= this.totalPages()) return;
    this.navigateFilters({ page: next || null });
  }

  setPage(page: number): void {
    if (page < 0 || page >= this.totalPages()) return;
    this.navigateFilters({ page: page || null });
  }

  setPageSize(size: number): void {
    this.navigateFilters({ size, page: null });
  }

  // ===== Thêm thủ công =====
  toggleAdd(): void {
    this.addOpen.update((v) => !v);
    this.addError.set(false);
  }

  submitAdd(): void {
    const word = cleanSelectedWord(this.addWord());
    if (!isCapturableWord(word)) {
      this.addError.set(true);
      return;
    }
    this.addError.set(false);
    this.adding.set(true);
    this.store
      .save({
        word,
        meaning: this.addMeaning().trim() || null,
        note: this.addNote().trim() || null,
        source: 'MANUAL',
      })
      .subscribe({
        next: (result) => {
          this.adding.set(false);
          this.addWord.set('');
          this.addMeaning.set('');
          this.addNote.set('');
          this.toast.success(
            this.transloco.translate(
              result.created ? 'wordlist.capture.saved' : 'wordlist.capture.alreadySaved',
              { word: result.word.word },
            ),
          );
          this.reload();
        },
        error: (error: VocabularyApiError) => {
          this.adding.set(false);
          this.toast.error(
            this.transloco.translate(
              error.domainCode === 'WORDLIST_FULL'
                ? 'wordlist.errors.full'
                : 'wordlist.errors.save',
            ),
          );
        },
      });
  }

  // ===== Sửa / xoá =====
  startEdit(word: SavedWordDto): void {
    this.editingId.set(word.id);
    this.draft.set({
      meaning: word.meaning ?? '',
      pronunciation: word.pronunciation ?? '',
      note: word.note ?? '',
    });
  }

  cancelEdit(): void {
    this.editingId.set(null);
  }

  patchDraft(field: keyof EditDraft, value: string): void {
    this.draft.update((d) => ({ ...d, [field]: value }));
  }

  saveEdit(word: SavedWordDto): void {
    const d = this.draft();
    this.busyId.set(word.id);
    this.api
      .update(word.id, {
        meaning: d.meaning.trim(),
        pronunciation: d.pronunciation.trim(),
        note: d.note.trim(),
      })
      .subscribe({
        next: (updated) => {
          this.busyId.set(null);
          this.editingId.set(null);
          this.replace(updated);
          this.toast.success(
            this.transloco.translate('wordlist.toast.updated', { word: updated.word }),
          );
        },
        error: () => {
          this.busyId.set(null);
          this.toast.error(this.transloco.translate('wordlist.errors.update'));
        },
      });
  }

  toggleMastered(word: SavedWordDto): void {
    this.busyId.set(word.id);
    this.api.update(word.id, { mastered: !word.mastered }).subscribe({
      next: (updated) => {
        this.busyId.set(null);
        // Đổi trạng thái có thể làm từ rơi khỏi bộ lọc hiện tại → tải lại.
        if (this.status() !== 'ALL') this.reload();
        else {
          this.replace(updated);
          this.store.refreshCounts();
        }
      },
      error: () => {
        this.busyId.set(null);
        this.toast.error(this.transloco.translate('wordlist.errors.update'));
      },
    });
  }

  remove(word: SavedWordDto): void {
    const ok =
      typeof window === 'undefined' ||
      window.confirm(
        this.transloco.translate('wordlist.actions.confirmDelete', { word: word.word }),
      );
    if (!ok) return;
    this.busyId.set(word.id);
    this.api.remove(word.id).subscribe({
      next: () => {
        this.busyId.set(null);
        this.store.forget(word.word);
        this.toast.success(this.transloco.translate('wordlist.toast.deleted', { word: word.word }));
        if (this.words().length === 1 && this.page() > 0)
          this.navigateFilters({ page: this.page() - 1 || null });
        else this.reload();
      },
      error: () => {
        this.busyId.set(null);
        this.toast.error(this.transloco.translate('wordlist.errors.delete'));
      },
    });
  }

  play(word: SavedWordDto): void {
    this.audio.playListening(word.audioUrl, word.word);
  }

  private replace(updated: SavedWordDto): void {
    this.words.update((list) => list.map((w) => (w.id === updated.id ? updated : w)));
  }

  // ===== Ôn tập =====
  startPractice(): void {
    this.practicePhase.set('loading');
    this.practiceIndex.set(0);
    this.practiceCorrect.set(0);
    this.practiceRequest?.unsubscribe();
    this.practiceRequest = this.api.practice(10).subscribe({
      next: (items) => {
        if (this.practicePhase() === 'idle') return;
        this.practiceWords.set(items);
        this.practicePhase.set(items.length ? 'question' : 'empty');
      },
      error: () => {
        this.practicePhase.set('idle');
        this.toast.error(this.transloco.translate('wordlist.errors.load'));
      },
    });
  }

  reveal(): void {
    const current = this.currentPractice();
    if (current) this.audio.playListening(current.audioUrl, current.word);
    this.practicePhase.set('revealed');
  }

  answer(correct: boolean): void {
    const current = this.currentPractice();
    if (!current) return;
    if (correct) this.practiceCorrect.update((n) => n + 1);
    // Ghi nhận không chặn UI; lỗi mạng chỉ mất một lượt ôn.
    this.api.review(current.id, correct).subscribe({ error: () => undefined });
    const next = this.practiceIndex() + 1;
    if (next >= this.practiceWords().length) {
      this.practiceIndex.set(next);
      this.practicePhase.set('done');
      return;
    }
    this.practiceIndex.set(next);
    this.practicePhase.set('question');
  }

  exitPractice(): void {
    const changed = this.practicePhase() === 'done' || this.practiceIndex() > 0;
    this.practiceRequest?.unsubscribe();
    this.practicePhase.set('idle');
    if (changed) this.reload();
  }
}
