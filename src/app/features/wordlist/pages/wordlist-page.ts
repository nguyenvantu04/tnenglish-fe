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
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { NgSelectComponent, NgOptionComponent } from '@ng-select/ng-select';
import { DropdownDefaultsDirective } from '../../../shared/directives/dropdown-defaults';
import { NavigationEnd, Router } from '@angular/router';
import { PageNavigation, pageIndex } from '../../../shared/navigation/page-navigation';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { DialogModule } from 'primeng/dialog';
import { ButtonModule } from 'primeng/button';
import { Subject, Subscription, debounceTime, filter } from 'rxjs';
import { AuthService } from '../../../core/services/auth.service';
import { NavigationResponseCache } from '../../../core/interceptors/navigation-cache.interceptor';
import { AuthNavigationService } from '../../../core/services/auth-navigation.service';
import { MascotComponent } from '../../../shared/components/mascot/mascot';
import { StrokeIcon } from '../../../shared/components/stroke-icon/stroke-icon';
import { ToastService } from '../../../shared/services/toast.service';
import { LearnerNavigation } from '../../../shared/components/learner-header/learner-header';
import { PageScrollDirective } from '../../../core/navigation/page-scroll.directive';
import { StudyAudio } from '../../vocab-next/audio/study-audio';
import { VocabularyApiError } from '../../vocab-next/api/vocabulary-next.models';
import { WordlistApi } from '../api/wordlist.api';
import {
  BatchImportResponse,
  SavedWordDto,
  SavedWordSource,
  WordlistSort,
  WordlistStatusFilter,
  PersonalWordSet,
  WordlistCounts,
} from '../api/wordlist.models';
import { WordCaptureDirective } from '../capture/word-capture.directive';
import { PaginationComponent } from '../../../shared/components/pagination/pagination';
import { WordlistStore } from '../services/wordlist-store';
import { WordlistAddDialog } from '../components/wordlist-add-dialog';
import { WordlistImportDialog } from '../components/wordlist-import-dialog';
import { WordlistPracticeDialog } from '../components/wordlist-practice-dialog';
import { PersonalWordSetsApi } from '../api/personal-word-sets.api';
import {
  PersonalWordSetDialog,
  PersonalSetDialogMode,
} from '../components/personal-word-set-dialog';
import { wordImageUrl } from '../services/word-image-url';

export const MASTERY_STREAK = 3;

@Component({
  selector: 'app-wordlist-page',
  providers: [PageNavigation],
  standalone: true,
  imports: [
    FormsModule,
    DatePipe,
    TranslocoDirective,
    DialogModule,
    ButtonModule,
    MascotComponent,
    StrokeIcon,
    PageScrollDirective,
    WordCaptureDirective,
    PaginationComponent,
    NgSelectComponent,
    NgOptionComponent,
    DropdownDefaultsDirective,
    WordlistAddDialog,
    WordlistImportDialog,
    WordlistPracticeDialog,
    PersonalWordSetDialog,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './wordlist-page.html',
  styleUrl: './wordlist-page.css',
})
export class WordlistPage {
  private readonly api = inject(WordlistApi);
  private readonly navigationCache = inject(NavigationResponseCache);
  private readonly setsApi = inject(PersonalWordSetsApi);
  readonly sets = signal<PersonalWordSet[]>([]);
  readonly setsLoading = signal(false);
  readonly setsError = signal(false);
  readonly setId = signal<number | null>(null);
  readonly selectedSet = computed(() => this.sets().find((set) => set.id === this.setId()) ?? null);
  readonly setCounts = signal<WordlistCounts | null>(null);
  readonly counts = computed(() => (this.setId() ? this.setCounts() : this.store.counts()));
  readonly setDialog = signal<PersonalSetDialogMode | null>(null);
  readonly membershipWord = signal<SavedWordDto | null>(null);
  readonly wordImage = wordImageUrl;
  readonly failedImages = signal<ReadonlySet<number>>(new Set());
  private setsRequest?: Subscription;
  private statsRequest?: Subscription;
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
  readonly drawerOpen = inject(LearnerNavigation).drawerOpen;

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

  // Modals
  readonly addOpen = signal(false);
  readonly editingWord = signal<SavedWordDto | null>(null);
  readonly importOpen = signal(false);
  readonly practiceOpen = signal(false);
  readonly deletingWord = signal<SavedWordDto | null>(null);
  readonly busyId = signal<number | null>(null);

  private readonly keywordInput$ = new Subject<string>();
  private request?: Subscription;

  constructor() {
    this.navigation.watch((params) => {
      const rawSet = Number(params['set']);
      this.setId.set(Number.isSafeInteger(rawSet) && rawSet > 0 ? rawSet : null);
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
      this.setsRequest?.unsubscribe();
      this.statsRequest?.unsubscribe();
    });

    effect(() => {
      this.auth.authRevision();
      const authed = this.auth.isAuthenticated();
      untracked(() => {
        this.setsRequest?.unsubscribe();
        this.sets.set([]);
        this.busyId.set(null);
        this.addOpen.set(false);
        this.importOpen.set(false);
        this.practiceOpen.set(false);
        this.setDialog.set(null);
        this.membershipWord.set(null);
        this.deletingWord.set(null);
        if (authed) this.refreshSets();
      });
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
        setId: this.setId(),
      };
      this.auth.authRevision();
      this.store.revision?.();
      const authed = this.auth.isAuthenticated();
      untracked(() => {
        if (!authed) {
          this.request?.unsubscribe();
          this.statsRequest?.unsubscribe();
          this.setCounts.set(null);
          this.totalElements.set(0);
          this.totalPages.set(0);
          this.words.set([]);
          return;
        }
        this.load(query);
      });
    });
  }

  private load(query: Parameters<WordlistApi['list']>[0], preserveRows = false): void {
    this.request?.unsubscribe();
    this.statsRequest?.unsubscribe();
    if (!preserveRows) this.words.set([]);
    this.failedImages.set(new Set());
    this.setCounts.set(null);
    const revision = this.auth.authRevision();
    if (query?.setId)
      this.statsRequest = this.api.stats(query.setId).subscribe({
        next: (counts) => {
          if (revision === this.auth.authRevision()) this.setCounts.set(counts);
        },
        error: () => {
          /* Listing error remains actionable below. */
        },
      });
    this.loading.set(true);
    this.error.set(null);
    this.request = this.api.list(query).subscribe({
      next: (p) => {
        if (revision !== this.auth.authRevision()) return;
        this.words.set(p.items);
        this.totalElements.set(p.totalElements);
        this.totalPages.set(p.totalPages);
        this.loading.set(false);
      },
      error: (err: VocabularyApiError) => {
        this.error.set(err);
        this.loading.set(false);
      },
    });
  }

  reload(): void {
    // Explicit reload/retry must bypass the short navigation cache.
    this.navigationCache.invalidate();
    this.load(
      {
        keyword: this.keyword(),
        status: this.status(),
        source: this.source(),
        sort: this.sort(),
        page: this.page(),
        size: this.pageSize(),
        setId: this.setId(),
      },
      true,
    );
    this.store.refreshCounts();
    this.refreshSets();
  }

  refreshSets(): void {
    if (!this.isAuthenticated()) return;
    this.setsRequest?.unsubscribe();
    const revision = this.auth.authRevision();
    this.setsLoading.set(true);
    this.setsError.set(false);
    this.setsRequest = this.setsApi
      .list()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (sets) => {
          if (revision !== this.auth.authRevision()) return;
          this.sets.set(sets);
          this.setsLoading.set(false);
        },
        error: () => {
          this.setsLoading.set(false);
          this.setsError.set(true);
        },
      });
  }

  selectSet(id: number | null): void {
    this.keywordInput$.next('');
    this.navigateFilters({ set: id, keyword: null, status: null, source: null, page: null });
  }

  manageSet(mode: PersonalSetDialogMode, word?: SavedWordDto): void {
    this.membershipWord.set(word ?? null);
    this.setDialog.set(mode);
  }

  onSetsChanged(id: number | null): void {
    const mode = this.setDialog();
    if (mode === 'create' || mode === 'delete') this.selectSet(id);
    this.reload();
  }

  onSetCreated(event: { id: number; next: 'add' | 'import' | 'later' }): void {
    this.setDialog.set(null);
    this.setId.set(event.id);
    this.selectSet(event.id);
    this.refreshSets();
    if (event.next === 'add') this.openAdd();
    else if (event.next === 'import') this.openImport();
  }

  removeFromSet(word: SavedWordDto): void {
    const id = this.setId();
    if (!id || this.busyId()) return;
    this.busyId.set(word.id);
    const revision = this.auth.authRevision();
    this.setsApi
      .members(id, [word.id], false)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          if (revision !== this.auth.authRevision()) return;
          this.busyId.set(null);
          this.reload();
        },
        error: () => {
          if (revision !== this.auth.authRevision()) return;
          this.busyId.set(null);
          this.toast.error(this.transloco.translate('wordlist.sets.operationError'));
        },
      });
  }

  imageFailed(id: number): void {
    this.failedImages.update((ids) => new Set(ids).add(id));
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

  clearKeyword(): void {
    this.keyword.set('');
    this.navigateFilters({ keyword: null, page: null });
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

  setPage(page: number): void {
    if (page < 0 || page >= this.totalPages()) return;
    this.navigateFilters({ page: page || null });
  }

  setPageSize(size: number): void {
    this.navigateFilters({ size, page: null });
  }

  // ===== Thêm / Sửa thủ công qua Modal =====
  openAdd(): void {
    this.editingWord.set(null);
    this.addOpen.set(true);
  }

  openEdit(word: SavedWordDto): void {
    this.editingWord.set(word);
    this.addOpen.set(true);
  }

  closeAdd(): void {
    this.addOpen.set(false);
    this.editingWord.set(null);
  }

  onWordSaved(savedWord: SavedWordDto): void {
    void savedWord;
    this.reload();
  }

  // ===== Nhập file Excel =====
  openImport(): void {
    this.importOpen.set(true);
  }

  onImported(_res: BatchImportResponse): void {
    this.reload();
  }

  // ===== Ôn tập =====
  openPractice(): void {
    this.practiceOpen.set(true);
  }

  // ===== Thao tác trên từ =====
  toggleMastered(word: SavedWordDto): void {
    if (this.busyId()) return;
    this.busyId.set(word.id);
    const revision = this.auth.authRevision();
    this.api
      .update(word.id, { mastered: !word.mastered })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (updated) => {
          if (revision !== this.auth.authRevision()) return;
          this.busyId.set(null);
          if (this.status() !== 'ALL' || this.setId()) this.reload();
          else {
            this.replace(updated);
            this.store.refreshCounts();
          }
        },
        error: () => {
          if (revision !== this.auth.authRevision()) return;
          this.busyId.set(null);
          this.toast.error(this.transloco.translate('wordlist.errors.update'));
        },
      });
  }

  confirmDelete(word: SavedWordDto): void {
    this.deletingWord.set(word);
  }

  cancelDelete(): void {
    if (this.busyId()) return;
    this.deletingWord.set(null);
  }

  executeDelete(): void {
    const word = this.deletingWord();
    if (!word || this.busyId()) return;
    this.busyId.set(word.id);
    const revision = this.auth.authRevision();
    this.api
      .remove(word.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          if (revision !== this.auth.authRevision()) return;
          this.busyId.set(null);
          this.deletingWord.set(null);
          this.store.forget(word.word);
          this.toast.success(
            this.transloco.translate('wordlist.toast.deleted', { word: word.word }),
          );
          if (this.words().length === 1 && this.page() > 0) {
            this.navigateFilters({ page: this.page() - 1 || null });
          } else {
            this.reload();
          }
        },
        error: () => {
          if (revision !== this.auth.authRevision()) return;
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
}
