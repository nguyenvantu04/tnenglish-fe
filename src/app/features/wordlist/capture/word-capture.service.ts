import { Injectable, computed, signal } from '@angular/core';
import { StrokeIconName } from '../../../shared/components/stroke-icon/stroke-icon';
import { SavedWordSource } from '../api/wordlist.models';
import { cleanSelectedWord } from '../services/wordlist-store';

export interface WordCaptureRequest {
  /** Từ/cụm từ thô (sẽ được làm sạch dấu câu hai đầu). */
  word: string;
  /** Câu ngữ cảnh chứa từ. */
  context?: string | null;
  source: SavedWordSource;
  /** Định danh nguồn (vd. id bài) để quay lại. */
  sourceRef?: string | null;
  /** Gợi ý nghĩa đã biết sẵn (vd. từ flashcard). */
  meaning?: string | null;
  pronunciation?: string | null;
  /** Toạ độ viewport để đặt popover; null = giữa màn hình. */
  anchor?: { x: number; y: number; bottom: number } | null;
  /** menu = menu tuỳ chọn (chuột phải / bấm vào từ), card = thẻ lưu đầy đủ. */
  mode?: 'menu' | 'card';
  /** Phần tử để trả focus khi đóng. */
  returnFocus?: HTMLElement | null;
}

export interface WordCaptureState extends Required<Omit<WordCaptureRequest, 'anchor' | 'returnFocus'>> {
  anchor: { x: number; y: number; bottom: number } | null;
  returnFocus: HTMLElement | null;
}

/**
 * Một mục trong menu tuỳ chọn của từ. Hiện chỉ có "Lưu vào sổ từ"; thêm mục mới
 * (tra từ điển, nghe phát âm, dịch…) bằng `registerAction()` — không cần sửa popover.
 */
export interface WordMenuAction {
  id: string;
  /** Khoá transloco của nhãn. */
  labelKey: string;
  icon: StrokeIconName;
  /** Thứ tự hiển thị (nhỏ lên trước). */
  order: number;
  /** Trả về 'keep-open' nếu hành động tự chuyển popover sang trạng thái khác (vd. mở thẻ lưu). */
  run: (state: WordCaptureState, service: WordCaptureService) => void | 'keep-open';
}

export const MAX_CAPTURE_LENGTH = 100;
/** Cụm quá nhiều từ thường là bôi đen nhầm cả câu — không mở popover. */
export const MAX_CAPTURE_WORDS = 6;

/**
 * Điểm vào DUY NHẤT để mở popover "Lưu vào sổ từ". Mọi màn (dictation, shadowing, đọc, flashcard…)
 * dùng directive `appWordCapture` hoặc gọi `open()` trực tiếp.
 */
@Injectable({ providedIn: 'root' })
export class WordCaptureService {
  private readonly stateSignal = signal<WordCaptureState | null>(null);
  readonly state = this.stateSignal.asReadonly();

  private readonly actionsSignal = signal<readonly WordMenuAction[]>([
    {
      id: 'save-to-wordlist',
      labelKey: 'wordlist.menu.save',
      icon: 'bookmark',
      order: 0,
      run: (_state, service) => {
        service.expand();
        return 'keep-open';
      },
    },
  ]);
  /** Các mục menu theo thứ tự hiển thị. */
  readonly actions = computed(() => [...this.actionsSignal()].sort((a, b) => a.order - b.order));

  /** Đăng ký thêm mục menu (id trùng sẽ thay thế). Trả về hàm gỡ đăng ký. */
  registerAction(action: WordMenuAction): () => void {
    this.actionsSignal.update((list) => [...list.filter((a) => a.id !== action.id), action]);
    return () => this.actionsSignal.update((list) => list.filter((a) => a !== action));
  }

  runAction(action: WordMenuAction): void {
    const current = this.stateSignal();
    if (!current) return;
    if (action.run(current, this) !== 'keep-open') this.close();
  }

  /** Trả về false nếu đoạn chọn không phải từ/cụm từ hợp lệ. */
  open(request: WordCaptureRequest): boolean {
    const word = cleanSelectedWord(request.word);
    if (!isCapturableWord(word)) return false;
    this.stateSignal.set({
      word,
      context: trimContext(request.context ?? null, word),
      source: request.source,
      sourceRef: request.sourceRef ?? null,
      meaning: request.meaning ?? null,
      pronunciation: request.pronunciation ?? null,
      anchor: request.anchor ?? null,
      mode: request.mode ?? 'card',
      returnFocus: request.returnFocus ?? null,
    });
    return true;
  }

  expand(): void {
    this.stateSignal.update((s) => (s ? { ...s, mode: 'card' } : s));
  }

  close(): void {
    const current = this.stateSignal();
    this.stateSignal.set(null);
    current?.returnFocus?.focus?.({ preventScroll: true });
  }
}

export function isCapturableWord(word: string): boolean {
  if (!word || word.length > MAX_CAPTURE_LENGTH) return false;
  if (!/\p{L}/u.test(word)) return false;
  return word.split(' ').length <= MAX_CAPTURE_WORDS;
}

/** Cắt câu chứa từ ra khỏi đoạn văn dài, tối đa 300 ký tự. */
export function trimContext(text: string | null, word: string): string | null {
  if (!text) return null;
  const flat = text.replace(/\s+/g, ' ').trim();
  if (!flat) return null;
  const lower = flat.toLowerCase();
  const at = lower.indexOf(word.toLowerCase());
  let sentence = flat;
  if (at >= 0) {
    const before = flat.slice(0, at);
    const startMatch = before.match(/.*[.!?。]\s/s);
    const start = startMatch ? startMatch[0].length : 0;
    const rest = flat.slice(at + word.length);
    const endMatch = rest.match(/[.!?。](\s|$)/);
    const end = endMatch && endMatch.index !== undefined ? at + word.length + endMatch.index + 1 : flat.length;
    sentence = flat.slice(start, end).trim();
  }
  if (sentence.length > 300) {
    const idx = Math.max(0, sentence.toLowerCase().indexOf(word.toLowerCase()) - 140);
    sentence = `${idx > 0 ? '…' : ''}${sentence.slice(idx, idx + 280).trim()}…`;
  }
  // Ngữ cảnh chỉ bằng chính từ thì vô nghĩa.
  return sentence.toLowerCase() === word.toLowerCase() ? null : sentence;
}
