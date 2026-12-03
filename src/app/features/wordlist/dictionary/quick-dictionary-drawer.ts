import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  PLATFORM_ID,
  computed,
  effect,
  inject,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { NavigationEnd, Router, RouterLink } from '@angular/router';
import { NgOptionComponent, NgSelectComponent } from '@ng-select/ng-select';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { Subject, Subscription, catchError, filter, of, switchMap, timer } from 'rxjs';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AuthService } from '../../../core/services/auth.service';
import { AuthNavigationService } from '../../../core/services/auth-navigation.service';
import { DropdownDefaultsDirective } from '../../../shared/directives/dropdown-defaults';
import { StrokeIcon } from '../../../shared/components/stroke-icon/stroke-icon';
import { ToastService } from '../../../shared/services/toast.service';
import { VocabularyApiError } from '../../vocab-next/api/vocabulary-next.models';
import { StudyAudio } from '../../vocab-next/audio/study-audio';
import { PersonalWordSetsApi } from '../api/personal-word-sets.api';
import { WordlistApi } from '../api/wordlist.api';
import {
  DictionaryEntryDto,
  WordAiSuggestionDto,
  PersonalWordSet,
  SavedWordDto,
  SavedWordSource,
} from '../api/wordlist.models';
import { WordCaptureService } from '../capture/word-capture.service';
import { wordImageUrl } from '../services/word-image-url';
import { WordlistStore, normalizeWordKey } from '../services/wordlist-store';
import { QuickDictionaryService } from './quick-dictionary.service';
import { WordAiPanel } from './word-ai-panel';

type SearchScope = 'all' | 'personal' | 'system';

const POS_OPTIONS = [
  'noun',
  'verb',
  'adjective',
  'adverb',
  'phrase',
  'preposition',
  'other',
] as const;

const FOCUSED_ROUTE_PATTERN = /\/(attempts|practice|room|session|games)(?:\/|$)/;

@Component({
  selector: 'app-quick-dictionary-drawer',
  standalone: true,
  imports: [
    FormsModule,
    RouterLink,
    TranslocoDirective,
    StrokeIcon,
    NgSelectComponent,
    NgOptionComponent,
    DropdownDefaultsDirective,
    WordAiPanel,
  ],
  templateUrl: './quick-dictionary-drawer.html',
  styleUrl: './quick-dictionary-drawer.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [StudyAudio],
})
export class QuickDictionaryDrawer {
  readonly dict = inject(QuickDictionaryService);
  private readonly capture = inject(WordCaptureService);
  private readonly api = inject(WordlistApi);
  private readonly setsApi = inject(PersonalWordSetsApi);
  private readonly store = inject(WordlistStore);
  private readonly auth = inject(AuthService);
  private readonly authNav = inject(AuthNavigationService);
  private readonly audio = inject(StudyAudio);
  private readonly toast = inject(ToastService);
  private readonly transloco = inject(TranslocoService);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));

  private readonly dialog = viewChild<ElementRef<HTMLDialogElement>>('drawerDialog');
  private readonly searchInput = viewChild<ElementRef<HTMLInputElement>>('searchInput');

  readonly isAuthenticated = this.auth.isAuthenticated;
  readonly posOptions = POS_OPTIONS;
  readonly wordImage = wordImageUrl;

  // Route awareness for floating launcher
  private readonly currentUrl = signal(this.router.url);
  readonly showLauncher = computed(() => {
    const path = this.currentUrl().split(/[?#]/, 1)[0];
    // These workspaces expose an in-flow dictionary control beside their own tools.
    // A viewport-fixed launcher otherwise covers Send / View result while scrolling.
    if (/^\/home\/speaking\/sessions\/[^/]+$/.test(path) ||
        /^\/home\/(?:shadowing|dictation)\/(?:personal\/)?[^/]+$/.test(path)) return false;
    return (
      path === '/home' ||
      path.startsWith('/home/') ||
      path === '/vocab' ||
      path.startsWith('/vocab/')
    );
  });
  readonly compactLauncher = computed(() => {
    const path = this.currentUrl().split(/[?#]/, 1)[0];
    return FOCUSED_ROUTE_PATTERN.test(path);
  });

  // Search state
  readonly scope = signal<SearchScope>('all');
  readonly searchLoading = signal(false);
  readonly searchError = signal(false);
  readonly personalResults = signal<SavedWordDto[]>([]);
  readonly systemResults = signal<DictionaryEntryDto[]>([]);
  readonly searchLimit = signal(15);
  readonly maxSearchLimit = 25; // Giới hạn hiện hành của API, không phải tổng số từ trong kho.
  readonly canShowMore = computed(() => this.searchLimit() < this.maxSearchLimit);
  readonly reachedResultLimit = computed(
    () =>
      (this.scope() !== 'system' && this.personalResults().length >= this.searchLimit()) ||
      (this.scope() !== 'personal' && this.systemResults().length >= this.searchLimit()),
  );

  readonly hasAnyResult = computed(() => {
    const s = this.scope();
    const p = s === 'system' ? 0 : this.personalResults().length;
    const sys = s === 'personal' ? 0 : this.systemResults().length;
    return p + sys > 0;
  });

  // Detail & structured save/edit state
  readonly activeWord = signal('');
  readonly activeSaved = signal<SavedWordDto | null>(null);
  readonly activeEntry = signal<DictionaryEntryDto | null>(null);
  readonly detailLoading = signal(false);
  readonly detailError = signal(false);
  readonly saving = signal(false);
  readonly feedback = signal('');

  readonly meaning = signal('');
  readonly pronunciation = signal('');
  readonly partOfSpeech = signal('');
  readonly contextSentence = signal('');
  readonly note = signal('');
  readonly source = signal<SavedWordSource>('MANUAL');
  readonly sourceRef = signal<string | null>(null);
  readonly lessonContext = signal<string | null>(null);
  readonly targetSetId = signal<number | null>(null);
  readonly sets = signal<PersonalWordSet[]>([]);
  readonly setsLoaded = signal(false);

  readonly customPartOfSpeech = computed(() => {
    const value = this.partOfSpeech().trim();
    return value && !POS_OPTIONS.some((opt) => opt === value) ? value : null;
  });

  readonly activeImageUrl = computed(() => {
    const raw = this.activeSaved()?.imageUrl ?? this.activeEntry()?.imageUrl ?? null;
    return wordImageUrl(raw);
  });

  private readonly searchTrigger$ = new Subject<string | null>();
  private lookupSub?: Subscription;
  private saveSub?: Subscription;
  private setsSub?: Subscription;
  private detailGen = 0;

  constructor() {
    // Register "Look up in dictionary" inside the shared WordCapture menu across all modules.
    const unregisterAction = this.capture.registerAction({
      id: 'open-in-dictionary',
      labelKey: 'wordlist.menu.lookup',
      icon: 'book',
      order: 1,
      run: (state) => {
        this.dict.openWord({
          word: state.word,
          context: state.context,
          source: state.source,
          sourceRef: state.sourceRef,
          meaning: state.meaning,
          pronunciation: state.pronunciation,
          mode: 'lookup',
          returnFocus: state.returnFocus,
        });
      },
    });

    this.router.events
      .pipe(
        filter((e): e is NavigationEnd => e instanceof NavigationEnd),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((e) => {
        this.currentUrl.set(e.urlAfterRedirects);
        this.dict.close();
      });

    // Debounced live search over system catalog + personal wordlist.
    this.searchTrigger$
      .pipe(
        // Hủy request cũ ngay khi gõ, không đợi debounce rồi mới hủy.
        switchMap((term) =>
          term === null
            ? of(null)
            : timer(240).pipe(
                switchMap(() => {
                  this.searchLoading.set(true);
                  this.searchError.set(false);
                  return this.api.searchDictionary(term, this.searchLimit()).pipe(
                    catchError(() => {
                      this.searchError.set(true);
                      this.searchLoading.set(false);
                      return of(null);
                    }),
                  );
                }),
              ),
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((result) => {
        if (!result) return;
        this.personalResults.set(result.personal ?? []);
        this.systemResults.set(result.system ?? []);
        this.searchLoading.set(false);
      });

    // Reset personal sets when auth changes.
    effect(() => {
      this.auth.authRevision();
      const authed = this.auth.isAuthenticated();
      untracked(() => {
        this.searchTrigger$.next(null);
        this.dict.close();
        this.personalResults.set([]);
        this.systemResults.set([]);
        this.setsSub?.unsubscribe();
        this.sets.set([]);
        this.setsLoaded.set(false);
        this.targetSetId.set(null);
        if (!authed && this.scope() === 'personal') this.scope.set('all');
      });
    });

    // Sync native <dialog> open/close and focus management.
    effect(() => {
      const open = this.dict.open();
      const view = this.dict.view();
      untracked(() => {
        if (!this.isBrowser) return;
        const el = this.dialog()?.nativeElement;
        if (open) {
          if (el && !el.open) el.showModal();
          if (view === 'search') {
            this.triggerSearchNow(this.dict.query());
            queueMicrotask(() => this.searchInput()?.nativeElement.focus({ preventScroll: true }));
          }
          if (this.auth.isAuthenticated() && !this.setsLoaded()) {
            this.loadPersonalSets();
          }
        } else {
          this.searchTrigger$.next(null);
          this.lookupSub?.unsubscribe();
          this.saveSub?.unsubscribe();
          this.detailGen++;
          this.saving.set(false);
          this.activeSaved.set(null);
          this.note.set('');
          this.audio.stop();
          if (el?.open) el.close();
        }
      });
    });

    // Hydrate detail view whenever a word request arrives.
    effect(() => {
      const req = this.dict.wordRequest();
      const open = this.dict.open();
      const view = this.dict.view();
      if (!open || view !== 'detail' || !req) return;
      untracked(() => this.hydrateDetail(req));
    });

    if (this.isBrowser) {
      const onKeyDown = (event: KeyboardEvent) => {
        // Chỉ xử lý tổ hợp phím Ctrl+K (Windows/Linux) hoặc Cmd+K (macOS), bỏ qua khi kết hợp Shift hoặc Alt
        if (
          event.defaultPrevented ||
          event.altKey ||
          event.shiftKey ||
          !(event.ctrlKey || event.metaKey) ||
          (event.key.toLowerCase() !== 'k' && event.code !== 'KeyK')
        ) {
          return;
        }

        // Luôn chặn hành vi mặc định của trình duyệt để không bị nhảy lên Google Search trên Omnibox
        event.preventDefault();

        // Nếu ngăn kéo từ điển đang mở thì phím tắt sẽ đóng lại (toggle)
        if (this.dict.open()) {
          this.dict.close();
          return;
        }

        // Không mở ngăn kéo mới nếu đang có dialog/modal khác đang hiển thị
        const otherModal = document.querySelector(
          'dialog[open]:not(.dict-drawer), [role="dialog"][aria-modal="true"]:not(.dict-drawer)',
        );
        if (otherModal) return;

        this.dict.openSearch(undefined, document.activeElement as HTMLElement | null);
      };
      document.addEventListener('keydown', onKeyDown);
      this.destroyRef.onDestroy(() => document.removeEventListener('keydown', onKeyDown));
    }

    this.destroyRef.onDestroy(() => {
      unregisterAction();
      this.lookupSub?.unsubscribe();
      this.saveSub?.unsubscribe();
      this.setsSub?.unsubscribe();
    });
  }

  openFromLauncher(trigger: HTMLElement): void {
    this.dict.openSearch(undefined, trigger);
  }

  onQueryInput(value: string): void {
    this.searchLimit.set(15);
    this.searchError.set(false);
    this.searchLoading.set(true);
    this.personalResults.set([]);
    this.systemResults.set([]);
    this.dict.setQuery(value);
    this.searchTrigger$.next(value);
  }

  clearSearch(): void {
    this.dict.setQuery('');
    this.triggerSearchNow('');
    this.searchInput()?.nativeElement.focus({ preventScroll: true });
  }

  retrySearch(): void {
    this.triggerSearchNow(this.dict.query());
  }

  showMoreResults(): void {
    if (this.searchLoading() || this.searchLimit() >= this.maxSearchLimit) return;
    this.searchLimit.set(this.maxSearchLimit);
    this.searchLoading.set(true);
    this.searchError.set(false);
    this.searchTrigger$.next(this.dict.query());
  }

  private triggerSearchNow(term: string): void {
    this.searchLimit.set(15);
    this.personalResults.set([]);
    this.systemResults.set([]);
    this.searchLoading.set(true);
    this.searchError.set(false);
    this.searchTrigger$.next(term);
  }

  isSystemWordSaved(word: string): boolean {
    const key = normalizeWordKey(word);
    if (!key) return false;
    return (
      this.store.isSavedLocally(word) ||
      this.personalResults().some((p) => normalizeWordKey(p.word) === key)
    );
  }

  openPersonalWord(word: SavedWordDto): void {
    this.dict.openWord({
      word: word.word,
      context: word.contextSentence,
      source: word.source,
      sourceRef: word.sourceRef,
      meaning: word.meaning,
      pronunciation: word.pronunciation,
      partOfSpeech: word.partOfSpeech,
      savedWord: word,
      mode: 'lookup',
    });
  }

  openSystemEntry(entry: DictionaryEntryDto): void {
    const existing = this.personalResults().find(
      (p) => normalizeWordKey(p.word) === normalizeWordKey(entry.word),
    );
    this.dict.openWord({
      word: entry.word,
      context: existing?.contextSentence ?? null,
      source: existing?.source ?? 'VOCABULARY',
      sourceRef: existing?.sourceRef ?? null,
      meaning: existing?.meaning ?? entry.meaning,
      pronunciation: existing?.pronunciation ?? entry.pronunciation,
      partOfSpeech: existing?.partOfSpeech ?? entry.partOfSpeech,
      savedWord: existing ?? null,
      dictionaryEntry: entry,
      mode: 'lookup',
    });
  }

  addCustomWordFromSearch(): void {
    const term = this.dict.query().trim();
    if (!term) return;
    if (!this.auth.isAuthenticated()) {
      this.goLogin();
      return;
    }
    this.dict.openWord({
      word: term,
      source: 'MANUAL',
      mode: 'edit',
    });
  }

  openAiWordFromSearch(): void {
    const word = this.dict.query().trim();
    if (word) this.dict.openWord({ word, source: 'MANUAL', mode: 'lookup' });
  }

  applyAiSuggestion(suggestion: WordAiSuggestionDto): void {
    if (
      !suggestion.recognized ||
      suggestion.word !== this.activeWord().trim() ||
      this.detailLoading() ||
      this.detailError() ||
      this.saving()
    )
      return;
    // Chỉ bổ sung chỗ trống; không ghi đè bản nháp/ghi chú/ảnh hoặc tự lưu.
    if (!this.meaning().trim()) this.meaning.set(suggestion.meaning);
    if (!this.pronunciation().trim()) this.pronunciation.set(suggestion.pronunciation);
    if (!this.partOfSpeech().trim()) this.partOfSpeech.set(suggestion.partOfSpeech);
    if (!this.contextSentence().trim()) this.contextSentence.set(suggestion.exampleSentence);
    this.dict.setDetailMode('edit');
    this.feedback.set(this.transloco.translate('wordlist.ai.applied'));
    if (this.isBrowser)
      requestAnimationFrame(() => document.getElementById('dict-meaning')?.focus());
  }

  backToSearch(): void {
    this.lookupSub?.unsubscribe();
    this.detailGen++;
    this.dict.backToSearch();
    this.triggerSearchNow(this.dict.query());
    queueMicrotask(() => this.searchInput()?.nativeElement.focus({ preventScroll: true }));
  }

  close(): void {
    this.dict.close();
  }

  onNativeClose(): void {
    if (this.dict.open()) this.dict.close();
  }

  onBackdropClick(event: MouseEvent): void {
    const el = this.dialog()?.nativeElement;
    if (!el || event.target !== el) return;
    const rect = el.getBoundingClientRect();
    if (
      event.clientX < rect.left ||
      event.clientX > rect.right ||
      event.clientY < rect.top ||
      event.clientY > rect.bottom
    ) {
      this.close();
    }
  }

  playAudio(url?: string | null): void {
    const word = this.activeWord();
    if (!word) return;
    const resolved =
      url ??
      this.activeSaved()?.audioUrl ??
      this.activeEntry()?.audioUrl ??
      this.activeEntry()?.audioUsUrl ??
      this.activeEntry()?.audioUkUrl ??
      null;
    this.audio.playListening(resolved, word);
  }

  goLogin(): void {
    const returnUrl = this.router.url;
    this.close();
    void this.authNav.redirectToLogin(returnUrl);
  }

  saveOrUpdate(): void {
    const word = this.activeWord().trim();
    if (!word || this.saving() || this.detailLoading() || this.detailError()) return;
    if (!this.auth.isAuthenticated()) {
      this.goLogin();
      return;
    }

    const gen = this.detailGen;
    const existing = this.activeSaved();
    this.saving.set(true);
    this.saveSub?.unsubscribe();

    if (existing) {
      this.saveSub = this.store
        .update(existing.id, {
          meaning: this.meaning().trim(),
          pronunciation: this.pronunciation().trim(),
          partOfSpeech: this.partOfSpeech().trim(),
          note: this.note().trim(),
          contextSentence: this.contextSentence().trim(),
          // Giữ nguyên ảnh hiện có khi sửa từ ngăn kéo tra cứu để tránh vô tình xoá ảnh.
          replaceImage: false,
        })
        .subscribe({
          next: (updated) => {
            if (gen !== this.detailGen) return;
            this.saving.set(false);
            this.activeSaved.set(updated);
            this.feedback.set(
              this.transloco.translate('wordlist.toast.updated', { word: updated.word }),
            );
            this.toast.success(
              this.transloco.translate('wordlist.toast.updated', { word: updated.word }),
            );
          },
          error: (error: VocabularyApiError) => {
            if (gen !== this.detailGen) return;
            this.saving.set(false);
            const key = error.status === 401 ? 'wordlist.errors.auth' : 'wordlist.errors.update';
            this.feedback.set(this.transloco.translate(key));
            this.toast.error(this.transloco.translate(key));
          },
        });
      return;
    }

    this.saveSub = this.store
      .save(
        {
          word,
          meaning: this.meaning().trim() || null,
          pronunciation: this.pronunciation().trim() || null,
          partOfSpeech: this.partOfSpeech().trim() || null,
          note: this.note().trim() || null,
          contextSentence: this.contextSentence().trim() || null,
          source: this.source(),
          sourceRef: this.sourceRef(),
        },
        this.targetSetId(),
      )
      .subscribe({
        next: (res) => {
          if (gen !== this.detailGen) return;
          this.saving.set(false);
          this.activeSaved.set(res.word);
          this.feedback.set(
            this.transloco.translate(
              res.created ? 'wordlist.capture.saved' : 'wordlist.capture.alreadySaved',
              { word: res.word.word },
            ),
          );
          const request = this.dict.wordRequest();
          if (request) this.applyFormValues(res.word, this.activeEntry(), request);
          this.toast.success(
            this.transloco.translate(
              res.created ? 'wordlist.capture.saved' : 'wordlist.capture.alreadySaved',
              { word: res.word.word },
            ),
          );
        },
        error: (error: VocabularyApiError) => {
          if (gen !== this.detailGen) return;
          this.saving.set(false);
          const key =
            error.domainCode === 'WORDLIST_FULL'
              ? 'wordlist.errors.full'
              : error.status === 401
                ? 'wordlist.errors.auth'
                : 'wordlist.errors.save';
          this.feedback.set(this.transloco.translate(key));
          this.toast.error(this.transloco.translate(key));
        },
      });
  }

  private hydrateDetail(req: NonNullable<ReturnType<QuickDictionaryService['wordRequest']>>): void {
    this.lookupSub?.unsubscribe();
    this.saveSub?.unsubscribe();
    const gen = ++this.detailGen;

    this.saving.set(false);
    this.feedback.set('');
    this.detailError.set(false);
    this.detailLoading.set(false);
    this.audio.stop();
    this.activeWord.set(req.word);
    this.activeSaved.set(req.savedWord ?? null);
    this.activeEntry.set(req.dictionaryEntry ?? null);
    this.lessonContext.set(req.context ?? null);
    this.source.set(req.savedWord?.source ?? req.source ?? 'MANUAL');
    this.sourceRef.set(req.savedWord?.sourceRef ?? req.sourceRef ?? null);
    this.targetSetId.set(null);

    this.applyFormValues(req.savedWord ?? null, req.dictionaryEntry ?? null, req);

    // Fetch authoritative server state (both savedWord and full dictionaryEntry) when authenticated.
    if (this.auth.isAuthenticated()) {
      this.detailLoading.set(true);
      this.lookupSub = this.api.lookup(req.word).subscribe({
        next: (res) => {
          if (gen !== this.detailGen) return;
          this.detailLoading.set(false);
          // Không PATCH nếu backend cũ báo đã lưu nhưng không trả đủ dữ liệu người học.
          if (res.saved && !res.savedWord) {
            this.detailError.set(true);
            return;
          }
          const saved = res.savedWord ?? null;
          const entry = res.dictionaryEntry ?? this.activeEntry();
          this.source.set(saved?.source ?? req.source ?? 'MANUAL');
          this.sourceRef.set(saved?.sourceRef ?? req.sourceRef ?? null);
          this.activeSaved.set(saved);
          this.activeEntry.set(entry);
          this.applyFormValues(
            saved,
            entry,
            req,
            res.catalog?.meaning ?? null,
            res.catalog?.pronunciation ?? null,
            res.catalog?.partOfSpeech ?? null,
            res.catalog?.contextSentence ?? null,
          );
        },
        error: () => {
          if (gen !== this.detailGen) return;
          this.detailLoading.set(false);
          this.detailError.set(true);
        },
      });
    } else if (!req.dictionaryEntry) {
      this.detailLoading.set(true);
      this.lookupSub = this.api.searchDictionary(req.word, 3).subscribe({
        next: (res) => {
          if (gen !== this.detailGen) return;
          this.detailLoading.set(false);
          const exact =
            res.system.find((e) => normalizeWordKey(e.word) === normalizeWordKey(req.word)) ?? null;
          if (exact) {
            this.activeEntry.set(exact);
            this.applyFormValues(null, exact, req);
          }
        },
        error: () => {
          if (gen === this.detailGen) this.detailLoading.set(false);
        },
      });
    }
  }

  retryDetail(): void {
    const request = this.dict.wordRequest();
    if (request) this.hydrateDetail(request);
  }

  private applyFormValues(
    saved: SavedWordDto | null,
    entry: DictionaryEntryDto | null,
    req: NonNullable<ReturnType<QuickDictionaryService['wordRequest']>>,
    hintMeaning: string | null = null,
    hintPronunciation: string | null = null,
    hintPos: string | null = null,
    hintExample: string | null = null,
  ): void {
    this.meaning.set(saved?.meaning ?? req.meaning ?? entry?.meaning ?? hintMeaning ?? '');
    this.pronunciation.set(
      saved?.pronunciation ?? req.pronunciation ?? entry?.pronunciation ?? hintPronunciation ?? '',
    );
    this.partOfSpeech.set(
      saved?.partOfSpeech ?? req.partOfSpeech ?? entry?.partOfSpeech ?? hintPos ?? '',
    );
    this.contextSentence.set(
      saved?.contextSentence ?? req.context ?? entry?.exampleSentence ?? hintExample ?? '',
    );
    this.note.set(saved?.note ?? req.note ?? '');
  }

  private loadPersonalSets(): void {
    this.setsSub?.unsubscribe();
    this.setsSub = this.setsApi.list().subscribe({
      next: (list) => {
        this.sets.set(list);
        this.setsLoaded.set(true);
      },
      error: () => {
        this.setsLoaded.set(true);
      },
    });
  }
}
