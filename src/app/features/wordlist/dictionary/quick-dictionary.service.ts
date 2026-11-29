import { Injectable, signal } from '@angular/core';
import { DictionaryEntryDto, SavedWordDto, SavedWordSource } from '../api/wordlist.models';
import { cleanSelectedWord } from '../services/wordlist-store';

export type QuickDictionaryView = 'search' | 'detail';
export type QuickDictionaryDetailMode = 'lookup' | 'edit';

export interface QuickDictionaryWordRequest {
  word: string;
  context?: string | null;
  source?: SavedWordSource;
  sourceRef?: string | null;
  meaning?: string | null;
  pronunciation?: string | null;
  partOfSpeech?: string | null;
  note?: string | null;
  savedWord?: SavedWordDto | null;
  dictionaryEntry?: DictionaryEntryDto | null;
  mode?: QuickDictionaryDetailMode;
  returnFocus?: HTMLElement | null;
}

/**
 * Điều phối ngăn kéo "Từ điển nhanh" dùng chung toàn ứng dụng.
 * Có thể mở từ nút nổi, phím tắt Ctrl/Cmd+K, sidebar, hoặc trực tiếp từ WordCapturePopover.
 */
@Injectable({ providedIn: 'root' })
export class QuickDictionaryService {
  private readonly openState = signal(false);
  private readonly viewState = signal<QuickDictionaryView>('search');
  private readonly detailModeState = signal<QuickDictionaryDetailMode>('lookup');
  private readonly queryState = signal('');
  private readonly requestState = signal<QuickDictionaryWordRequest | null>(null);
  private returnFocus: HTMLElement | null = null;

  readonly open = this.openState.asReadonly();
  readonly view = this.viewState.asReadonly();
  readonly detailMode = this.detailModeState.asReadonly();
  readonly query = this.queryState.asReadonly();
  readonly wordRequest = this.requestState.asReadonly();

  openSearch(initialQuery?: string, returnFocus?: HTMLElement | null): void {
    if (returnFocus !== undefined) this.returnFocus = returnFocus;
    if (initialQuery !== undefined) this.queryState.set(initialQuery);
    this.viewState.set('search');
    this.openState.set(true);
  }

  openWord(request: QuickDictionaryWordRequest): void {
    const cleaned = cleanSelectedWord(request.word) || request.word.trim();
    if (!cleaned) return;
    if (request.returnFocus !== undefined) this.returnFocus = request.returnFocus;
    this.requestState.set({ ...request, word: cleaned });
    this.detailModeState.set(request.mode ?? 'lookup');
    this.viewState.set('detail');
    this.openState.set(true);
  }

  setQuery(value: string): void {
    this.queryState.set(value);
  }

  setDetailMode(mode: QuickDictionaryDetailMode): void {
    this.detailModeState.set(mode);
  }

  backToSearch(): void {
    this.viewState.set('search');
  }

  close(): void {
    if (!this.openState()) return;
    this.openState.set(false);
    this.requestState.set(null);
    this.queryState.set('');
    const target = this.returnFocus;
    this.returnFocus = null;
    if (target?.isConnected) {
      // Chờ Angular đóng native dialog; focus trước đó bị top-layer/inert chặn.
      requestAnimationFrame(() => {
        const focusTarget =
          target.isConnected && target.getClientRects().length
            ? target
            : document.querySelector<HTMLElement>(
                'app-quick-dictionary-drawer .dict-fab:not([hidden])',
              );
        focusTarget?.focus({ preventScroll: true });
      });
    }
  }
}
