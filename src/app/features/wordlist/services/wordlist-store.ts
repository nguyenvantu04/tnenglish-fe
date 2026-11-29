import { Injectable, computed, effect, inject, signal } from '@angular/core';
import { Observable, tap } from 'rxjs';
import { AuthService } from '../../../core/services/auth.service';
import { WordlistApi } from '../api/wordlist.api';
import {
  SaveWordRequest,
  SaveWordResult,
  SavedWordDto,
  UpdateWordRequest,
  WordlistCounts,
} from '../api/wordlist.models';

/**
 * Trạng thái dùng chung của My Wordlist: số từ (badge sidebar) và tập từ vừa lưu trong phiên.
 * Mọi màn hình lưu từ qua `save()` để badge cập nhật ngay, không cần tải lại trang.
 */
@Injectable({ providedIn: 'root' })
export class WordlistStore {
  private readonly api = inject(WordlistApi);
  private readonly auth = inject(AuthService);

  private readonly countsState = signal<WordlistCounts | null>(null);
  /** Từ đã chuẩn hoá (lowercase) đã lưu trong phiên này — để hiện trạng thái "đã lưu" tức thì. */
  private readonly savedKeys = signal<ReadonlySet<string>>(new Set());
  private readonly revisionState = signal(0);

  readonly counts = this.countsState.asReadonly();
  readonly revision = this.revisionState.asReadonly();
  readonly learningCount = computed(() => this.countsState()?.learning ?? 0);
  readonly totalCount = computed(() => this.countsState()?.total ?? 0);

  constructor() {
    effect(() => {
      this.auth.authRevision?.();
      this.countsState.set(null);
      this.savedKeys.set(new Set());
      if (!this.authed()) return;
      this.refreshCounts();
    });
  }

  /** Phòng thủ: một số spec mock AuthService tối giản không có signal isAuthenticated. */
  private authed(): boolean {
    return typeof this.auth.isAuthenticated === 'function' && this.auth.isAuthenticated();
  }

  refreshCounts(): void {
    if (!this.authed()) return;
    const revision = this.auth.authRevision?.();
    this.api.stats().subscribe({
      next: (counts) => {
        if (revision === this.auth.authRevision?.() && this.authed()) this.countsState.set(counts);
      },
      error: () => {
        /* Badge là phụ: lỗi mạng không chặn UI. */
      },
    });
  }

  isSavedLocally(word: string): boolean {
    return this.savedKeys().has(normalizeWordKey(word));
  }

  save(request: SaveWordRequest, setId?: number | null): Observable<SaveWordResult> {
    const revision = this.auth.authRevision?.();
    return this.api.save(request, setId).pipe(
      tap((result) => {
        if (revision !== this.auth.authRevision?.() || !this.authed()) return;
        this.markSaved(result.word.word);
        if (result.created) {
          this.countsState.update((c) =>
            c ? { ...c, total: c.total + 1, learning: c.learning + 1 } : c,
          );
        }
        this.revisionState.update((n) => n + 1);
      }),
    );
  }

  update(id: number, request: UpdateWordRequest): Observable<SavedWordDto> {
    const revision = this.auth.authRevision?.();
    return this.api.update(id, request).pipe(
      tap((updated) => {
        if (revision !== this.auth.authRevision?.() || !this.authed()) return;
        this.markSaved(updated.word);
        this.revisionState.update((n) => n + 1);
      }),
    );
  }

  notifyChanged(): void {
    this.revisionState.update((n) => n + 1);
  }

  markSaved(word: string): void {
    const key = normalizeWordKey(word);
    this.savedKeys.update((set) => new Set(set).add(key));
  }

  forget(word: string): void {
    const key = normalizeWordKey(word);
    this.savedKeys.update((set) => {
      const next = new Set(set);
      next.delete(key);
      return next;
    });
  }
}

/** Khớp WordNormalizer phía BE: bỏ dấu câu 2 đầu, gộp khoảng trắng, lowercase. */
export function normalizeWordKey(raw: string): string {
  return cleanSelectedWord(raw).toLowerCase();
}

/** Dạng hiển thị của đoạn người học bôi đen. */
export function cleanSelectedWord(raw: string | null | undefined): string {
  if (!raw) return '';
  return raw
    .replace(/[\u2018\u2019\u02BC]/g, "'")
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
}
