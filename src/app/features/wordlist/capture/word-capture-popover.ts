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

  /** Vị trí fixed: ưu tiên phía trên vùng chọn, tràn thì lật xuống dưới; giữa màn hình nếu không có anchor. */
  readonly position = computed(() => {
    const s = this.state();
    if (!s || !this.isBrowser) return null;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    if (!s.anchor) {
      return {
        left: Math.round(Math.max(MARGIN, (vw - CARD_WIDTH) / 2)),
        top: Math.round(Math.max(MARGIN, vh * 0.2)),
        placeBelow: true,
      };
    }
    const width = s.mode === 'menu' ? MENU_WIDTH : Math.min(CARD_WIDTH, vw - MARGIN * 2);
    const left = Math.round(Math.min(Math.max(MARGIN, s.anchor.x - width / 2), vw - width - MARGIN));
    const estimatedHeight = s.mode === 'menu' ? 56 + this.actions().length * 40 : 340;
    const placeBelow = s.anchor.y - estimatedHeight - 8 < MARGIN;
    const rawTop = placeBelow
      ? Math.min(s.anchor.bottom + 8, vh - estimatedHeight - MARGIN)
      : s.anchor.y - 8;
    const top = Math.round(Math.max(MARGIN, rawTop));
    return { left, top, placeBelow };
  });

  private lookupSub?: Subscription;

  constructor() {
    const destroyRef = inject(DestroyRef);

    // Mỗi lần mở từ mới: reset form + tra từ (đã lưu chưa, nghĩa gợi ý từ catalog).
    effect(() => {
      const s = this.state();
      untracked(() => {
        this.lookupSub?.unsubscribe();
        this.savedNow.set(false);
        this.lookup.set(null);
        this.meaning.set(s?.meaning ?? '');
        this.note.set('');
        if (!s || !this.auth.isAuthenticated()) return;
        this.lookupLoading.set(true);
        this.lookupSub = this.api.lookup(s.word).subscribe({
          next: (result) => {
            this.lookup.set(result);
            if (!this.meaning() && result.catalog?.meaning) this.meaning.set(result.catalog.meaning);
            this.lookupLoading.set(false);
          },
          error: () => this.lookupLoading.set(false),
        });
      });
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
    const onScrollOrResize = () => {
      if (this.state()?.mode === 'menu') this.capture.close();
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    document.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('resize', onScrollOrResize);
    document.addEventListener('scroll', onScrollOrResize, true);
    destroyRef.onDestroy(() => {
      this.lookupSub?.unsubscribe();
      document.removeEventListener('pointerdown', onPointerDown, true);
      document.removeEventListener('keydown', onKeyDown, true);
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
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp' && event.key !== 'Home' && event.key !== 'End') return;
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

  save(): void {
    const s = this.state();
    if (!s || this.saving()) return;
    this.saving.set(true);
    this.store
      .save({
        word: s.word,
        meaning: this.meaning().trim() || null,
        note: this.note().trim() || null,
        pronunciation: s.pronunciation,
        contextSentence: s.context,
        source: s.source,
        sourceRef: s.sourceRef,
      })
      .subscribe({
        next: (result) => {
          this.saving.set(false);
          this.savedNow.set(true);
          this.toast.success(
            this.transloco.translate(result.created ? 'wordlist.capture.saved' : 'wordlist.capture.alreadySaved', {
              word: result.word.word,
            }),
          );
          this.capture.close();
        },
        error: (error: VocabularyApiError) => {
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
