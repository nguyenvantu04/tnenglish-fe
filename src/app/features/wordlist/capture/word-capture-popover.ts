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
import { Router, RouterLink } from '@angular/router';

import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { Subscription } from 'rxjs';
import { AuthService } from '../../../core/services/auth.service';
import { AuthNavigationService } from '../../../core/services/auth-navigation.service';
import { StrokeIcon } from '../../../shared/components/stroke-icon/stroke-icon';
import { ToastService } from '../../../shared/services/toast.service';
import { StudyAudio } from '../../vocab-next/audio/study-audio';
import { VocabularyApiError } from '../../vocab-next/api/vocabulary-next.models';
import { WordlistApi } from '../api/wordlist.api';
import { WordLookupDto } from '../api/wordlist.models';
import { WordlistStore } from '../services/wordlist-store';
import { QuickDictionaryService } from '../dictionary/quick-dictionary.service';
import { WordCaptureService, WordMenuAction } from './word-capture.service';

const CARD_WIDTH = 320;
const MENU_WIDTH = 220;
const MARGIN = 12;

/**
 * Popover "Lưu vào sổ từ" dùng chung toàn app. Đặt một lần ở app.html;
 * mở qua WordCaptureService (directive appWordCapture hoặc gọi trực tiếp).
 */
@Component({
  selector: 'app-word-capture-popover',
  standalone: true,
  imports: [FormsModule, RouterLink, TranslocoDirective, StrokeIcon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './word-capture-popover.html',
})
export class WordCapturePopover {
  private readonly capture = inject(WordCaptureService);
  private readonly dictionary = inject(QuickDictionaryService);
  private readonly api = inject(WordlistApi);
  private readonly store = inject(WordlistStore);
  private readonly auth = inject(AuthService);
  private readonly toast = inject(ToastService);
  private readonly transloco = inject(TranslocoService);
  private readonly audio = inject(StudyAudio);
  private readonly router = inject(Router);
  private readonly authNavigation = inject(AuthNavigationService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));

  private readonly panel = viewChild<ElementRef<HTMLElement>>('panel');
  private readonly meaningInput = viewChild<ElementRef<HTMLInputElement>>('meaningInput');

  readonly state = this.capture.state;
  readonly actions = this.capture.actions;
  readonly isAuthenticated = this.auth.isAuthenticated;
  readonly lookup = signal<WordLookupDto | null>(null);
  readonly lookupLoading = signal(false);
  readonly saving = signal(false);
  readonly meaning = signal('');
  readonly note = signal('');
  readonly savedNow = signal(false);

  readonly alreadySaved = computed(() => {
    const s = this.state();
    if (!s) return false;
    return this.savedNow() || this.lookup()?.saved === true || this.store.isSavedLocally(s.word);
  });

  private readonly viewport = signal(this.visibleViewport());
  private readonly panelHeight = signal(0);

  private visibleViewport() {
    const viewport = this.isBrowser ? window.visualViewport : null;
    return {
      left: viewport?.offsetLeft ?? 0,
      top: viewport?.offsetTop ?? 0,
      width: viewport?.width ?? (this.isBrowser ? window.innerWidth : 0),
      height: viewport?.height ?? (this.isBrowser ? window.innerHeight : 0),
    };
  }

  /** Đo chiều cao thật, kẹp cả hai mép trong vùng nhìn thấy (kể cả khi mở bàn phím). */
  readonly position = computed(() => {
    const s = this.state();
    if (!s || !this.isBrowser) return null;
    const viewport = this.viewport();
    const minLeft = viewport.left + MARGIN;
    const minTop = viewport.top + MARGIN;
    const maxHeight = Math.max(1, viewport.height - MARGIN * 2);
    const width = Math.min(
      s.mode === 'menu' ? MENU_WIDTH : CARD_WIDTH,
      Math.max(1, viewport.width - MARGIN * 2),
    );
    const estimatedHeight = s.mode === 'menu' ? 56 + this.actions().length * 40 : 420;
    const height = Math.min(this.panelHeight() || estimatedHeight, maxHeight);
    const maxTop = viewport.top + viewport.height - MARGIN - height;
    const preferredLeft = s.anchor
      ? s.anchor.x - width / 2
      : viewport.left + (viewport.width - width) / 2;
    const left = Math.max(
      minLeft,
      Math.min(preferredLeft, viewport.left + viewport.width - width - MARGIN),
    );
    const above = s.anchor ? s.anchor.y - 8 - height : minTop;
    const below = s.anchor ? s.anchor.bottom + 8 : viewport.top + (viewport.height - height) / 2;
    const preferredTop = s.anchor && above >= minTop ? above : below;
    const top = Math.max(minTop, Math.min(preferredTop, maxTop));
    return { left, top, width, maxHeight };
  });

  private lookupSub?: Subscription;
  private saveSub?: Subscription;
  private generation = 0;

  constructor() {
    const destroyRef = inject(DestroyRef);

    // Mỗi lần mở từ mới: reset form + tra từ (đã lưu chưa, bản ghi đã lưu, nghĩa gợi ý từ catalog).
    effect(() => {
      const s = this.state();
      this.auth.authRevision();
      untracked(() => {
        const gen = ++this.generation;
        if (s && this.isBrowser) this.viewport.set(this.visibleViewport());
        this.lookupSub?.unsubscribe();
        this.saveSub?.unsubscribe();
        this.saving.set(false);
        this.savedNow.set(false);
        this.lookup.set(null);
        this.lookupLoading.set(false);
        this.meaning.set(s?.meaning ?? '');
        this.note.set('');
        if (!s || !this.auth.isAuthenticated()) return;
        this.lookupLoading.set(true);
        this.lookupSub = this.api.lookup(s.word).subscribe({
          next: (result) => {
            if (gen !== this.generation) return;
            this.lookup.set(result);
            if (!this.meaning()) {
              const suggested = result.savedWord?.meaning ?? result.catalog?.meaning;
              if (suggested) this.meaning.set(suggested);
            }
            if (!this.note() && result.savedWord?.note) {
              this.note.set(result.savedWord.note);
            }
            this.lookupLoading.set(false);
          },
          error: () => {
            if (gen === this.generation) this.lookupLoading.set(false);
          },
        });
      });
    });

    // Theo dõi chiều cao thực khi đổi menu/card, tải nghĩa hoặc đổi ngôn ngữ.
    effect((onCleanup) => {
      const panel = this.panel()?.nativeElement;
      if (!this.isBrowser || !panel) return;
      const measure = () => this.panelHeight.set(Math.ceil(panel.getBoundingClientRect().height));
      measure();
      const observer = new ResizeObserver(measure);
      observer.observe(panel);
      onCleanup(() => observer.disconnect());
    });

    // Card mở → focus ô nghĩa; menu mở → focus mục đầu tiên để bàn phím dùng được ngay.
    effect(() => {
      const s = this.state();
      const input = this.meaningInput();
      const panel = this.panel();
      untracked(() => {
        if (s?.mode === 'card' && input) {
          setTimeout(() => input.nativeElement.focus({ preventScroll: true }), 0);
        } else if (s?.mode === 'menu' && panel) {
          setTimeout(
            () =>
              panel.nativeElement
                .querySelector<HTMLButtonElement>('[role="menuitem"]')
                ?.focus({ preventScroll: true }),
            0,
          );
        }
      });
    });

    if (!this.isBrowser) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!this.state()) return;
      const panel = this.panel()?.nativeElement;
      if (panel && event.target instanceof Node && panel.contains(event.target)) return;
      // Bấm ra ngoài thì đóng (bấm vào từ khác sẽ mở lại menu cho từ đó).
      this.capture.close();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && this.state()) {
        event.stopPropagation();
        this.capture.close();
      }
    };
    const onScrollOrResize = (event: Event) => {
      this.viewport.set(this.visibleViewport());
      const panel = this.panel()?.nativeElement;
      if (event.target instanceof Node && panel?.contains(event.target)) return;
      if (this.state()?.mode === 'menu') this.capture.close();
    };
    window.visualViewport?.addEventListener('resize', onScrollOrResize);
    window.visualViewport?.addEventListener('scroll', onScrollOrResize);
    document.addEventListener('pointerdown', onPointerDown, true);
    document.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('resize', onScrollOrResize);
    document.addEventListener('scroll', onScrollOrResize, true);
    destroyRef.onDestroy(() => {
      this.generation++;
      this.lookupSub?.unsubscribe();
      this.saveSub?.unsubscribe();
      document.removeEventListener('pointerdown', onPointerDown, true);
      document.removeEventListener('keydown', onKeyDown, true);
      window.visualViewport?.removeEventListener('resize', onScrollOrResize);
      window.visualViewport?.removeEventListener('scroll', onScrollOrResize);
      window.removeEventListener('resize', onScrollOrResize);
      document.removeEventListener('scroll', onScrollOrResize, true);
    });
    void this.host;
  }

  runAction(action: WordMenuAction): void {
    this.capture.runAction(action);
  }

  /** Điều hướng mũi tên lên/xuống giữa các mục menu (WAI-ARIA menu pattern). */
  onMenuKeydown(event: KeyboardEvent): void {
    if (
      event.key !== 'ArrowDown' &&
      event.key !== 'ArrowUp' &&
      event.key !== 'Home' &&
      event.key !== 'End'
    )
      return;
    const items = Array.from(
      this.panel()?.nativeElement.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') ?? [],
    );
    if (!items.length) return;
    event.preventDefault();
    const index = items.indexOf(document.activeElement as HTMLButtonElement);
    let next = 0;
    if (event.key === 'ArrowDown') next = (index + 1) % items.length;
    else if (event.key === 'ArrowUp') next = (index - 1 + items.length) % items.length;
    else if (event.key === 'End') next = items.length - 1;
    items[next].focus();
  }

  close(): void {
    this.capture.close();
  }

  play(): void {
    const s = this.state();
    if (!s) return;
    this.audio.playListening(this.lookup()?.catalog?.audioUrl ?? null, s.word);
  }

  goLogin(): void {
    const returnUrl = this.router.url;
    this.capture.close();
    void this.authNavigation.redirectToLogin(returnUrl);
  }

  openInDictionary(mode: 'lookup' | 'edit' = 'lookup'): void {
    const s = this.state();
    if (!s) return;
    const info = this.lookup();
    const request = {
      word: s.word,
      context: s.context,
      source: s.source,
      sourceRef: s.sourceRef,
      meaning:
        this.meaning().trim() || info?.savedWord?.meaning || info?.catalog?.meaning || s.meaning,
      pronunciation:
        info?.savedWord?.pronunciation || info?.catalog?.pronunciation || s.pronunciation,
      partOfSpeech: info?.savedWord?.partOfSpeech || info?.catalog?.partOfSpeech || null,
      savedWord: info?.savedWord ?? null,
      dictionaryEntry: info?.dictionaryEntry ?? null,
      note: this.note(),
      mode,
      returnFocus: s.returnFocus,
    };
    this.capture.close();
    this.dictionary.openWord(request);
  }

  save(): void {
    const s = this.state();
    if (!s || this.saving() || this.lookupLoading()) return;
    const gen = this.generation;
    const info = this.lookup();
    this.saving.set(true);
    this.saveSub?.unsubscribe();
    this.saveSub = this.store
      .save({
        word: s.word,
        meaning: this.meaning().trim() || null,
        note: this.note().trim() || null,
        pronunciation:
          info?.catalog?.pronunciation ?? info?.dictionaryEntry?.pronunciation ?? s.pronunciation,
        partOfSpeech: info?.catalog?.partOfSpeech ?? info?.dictionaryEntry?.partOfSpeech ?? null,
        contextSentence: s.context ?? info?.catalog?.contextSentence ?? null,
        source: s.source,
        sourceRef: s.sourceRef,
      })
      .subscribe({
        next: (result) => {
          if (gen !== this.generation) return;
          this.saving.set(false);
          this.savedNow.set(true);
          this.toast.success(
            this.transloco.translate(
              result.created ? 'wordlist.capture.saved' : 'wordlist.capture.alreadySaved',
              {
                word: result.word.word,
              },
            ),
          );
          this.capture.close();
        },
        error: (error: VocabularyApiError) => {
          if (gen !== this.generation) return;
          this.saving.set(false);
          const key =
            error.domainCode === 'WORDLIST_FULL'
              ? 'wordlist.errors.full'
              : error.status === 401
                ? 'wordlist.errors.auth'
                : 'wordlist.errors.save';
          this.toast.error(this.transloco.translate(key));
        },
      });
  }
}
