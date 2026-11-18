import { DestroyRef, Directive, ElementRef, PLATFORM_ID, inject, input } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { SavedWordSource } from '../api/wordlist.models';
import { WordCaptureService } from './word-capture.service';

type Anchor = { x: number; y: number; bottom: number };

/**
 * Gắn lên vùng văn bản tiếng Anh để mở MENU TUỲ CHỌN của từ (mục đầu tiên: "Lưu vào sổ từ"):
 * 1. Bôi đen từ/cụm từ rồi CHUỘT PHẢI → menu cho đoạn đã bôi đen (thay menu mặc định trình duyệt).
 * 2. BẤM vào một từ (không bôi đen) → menu cho từ dưới con trỏ.
 * Chỉ bôi đen bằng chuột trái thì KHÔNG mở gì (để người học copy bình thường).
 *
 * Ví dụ: `<p appWordCapture captureSource="DICTATION" [captureRef]="lessonId">…</p>`
 */
@Directive({
  selector: '[appWordCapture]',
  standalone: true,
  host: { class: 'cursor-pointer' },
})
export class WordCaptureDirective {
  readonly captureSource = input<SavedWordSource>('OTHER');
  readonly captureRef = input<string | number | null>(null);
  /** Tắt tạm thời (vd. khi đang ẩn đáp án). */
  readonly captureDisabled = input(false);

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly capture = inject(WordCaptureService);

  constructor() {
    if (!isPlatformBrowser(inject(PLATFORM_ID))) return;
    const el = this.host.nativeElement;

    const onContextMenu = (event: MouseEvent) => {
      if (this.captureDisabled() || isInsideInput(event.target)) return;
      // Có vùng bôi đen trong host → dùng nó; không thì lấy từ dưới con trỏ.
      const opened = this.openFromSelection() || this.openFromPoint(event.clientX, event.clientY);
      if (opened) event.preventDefault();
    };

    const onClick = (event: MouseEvent) => {
      if (event.button !== 0 || this.captureDisabled() || isInsideInput(event.target)) return;
      // Bấm vào nút/link bên trong vùng văn bản giữ hành vi gốc.
      if (event.target instanceof Element && event.target.closest('button, a, [role="button"]')) return;
      const selection = window.getSelection();
      // Người học vừa bôi đen (kéo chuột) → không coi là "bấm vào từ".
      if (selection && !selection.isCollapsed && selection.toString().trim()) return;
      if (this.openFromPoint(event.clientX, event.clientY)) event.stopPropagation();
    };

    el.addEventListener('contextmenu', onContextMenu);
    el.addEventListener('click', onClick);
    inject(DestroyRef).onDestroy(() => {
      el.removeEventListener('contextmenu', onContextMenu);
      el.removeEventListener('click', onClick);
    });
  }

  private openFromSelection(): boolean {
    const selection = window.getSelection();
    if (!selection || selection.isCollapsed || selection.rangeCount === 0) return false;
    const range = selection.getRangeAt(0);
    if (!this.host.nativeElement.contains(range.commonAncestorContainer)) return false;
    return this.open(selection.toString(), range, nodeElement(range.commonAncestorContainer));
  }

  private openFromPoint(x: number, y: number): boolean {
    const range = wordRangeAt(x, y);
    if (!range || !this.host.nativeElement.contains(range.startContainer)) return false;
    return this.open(range.toString(), range, nodeElement(range.startContainer));
  }

  private open(text: string, range: Range, container: Element | null): boolean {
    if (container?.closest('input, textarea, [contenteditable="true"]')) return false;
    const rect = range.getBoundingClientRect();
    const anchor: Anchor | null =
      rect.width || rect.height ? { x: rect.left + rect.width / 2, y: rect.top, bottom: rect.bottom } : null;
    const ref = this.captureRef();
    return this.capture.open({
      word: text,
      context: contextOf(container, this.host.nativeElement),
      source: this.captureSource(),
      sourceRef: ref === null || ref === undefined ? null : String(ref),
      anchor,
      mode: 'menu',
      returnFocus: this.host.nativeElement,
    });
  }
}

function isInsideInput(target: EventTarget | null): boolean {
  return target instanceof Element && !!target.closest('input, textarea, select, [contenteditable="true"]');
}

function nodeElement(node: Node): Element | null {
  return node instanceof Element ? node : node.parentElement;
}

/** Range bao trọn từ (chữ cái, số, ' và -) tại toạ độ viewport. */
export function wordRangeAt(x: number, y: number): Range | null {
  const doc = document as Document & {
    caretPositionFromPoint?: (x: number, y: number) => { offsetNode: Node; offset: number } | null;
    caretRangeFromPoint?: (x: number, y: number) => Range | null;
  };
  let node: Node | null = null;
  let offset = 0;
  if (doc.caretPositionFromPoint) {
    const pos = doc.caretPositionFromPoint(x, y);
    if (pos) {
      node = pos.offsetNode;
      offset = pos.offset;
    }
  } else if (doc.caretRangeFromPoint) {
    const r = doc.caretRangeFromPoint(x, y);
    if (r) {
      node = r.startContainer;
      offset = r.startOffset;
    }
  }
  if (!node || node.nodeType !== Node.TEXT_NODE) return null;
  const text = node.textContent ?? '';
  const bounds = wordBoundsAt(text, offset);
  if (!bounds) return null;
  const range = document.createRange();
  range.setStart(node, bounds.start);
  range.setEnd(node, bounds.end);
  // Con trỏ ở khoảng trắng cuối dòng: caret nằm sát từ nhưng điểm bấm không trên chữ.
  const rect = range.getBoundingClientRect();
  if (rect.width && (x < rect.left - 2 || x > rect.right + 2 || y < rect.top - 2 || y > rect.bottom + 2)) {
    return null;
  }
  return range;
}

/** Biên từ chứa vị trí offset (dùng chung cho test). */
export function wordBoundsAt(text: string, offset: number): { start: number; end: number } | null {
  const isWordChar = (ch: string | undefined) => !!ch && /[\p{L}\p{N}'’-]/u.test(ch);
  let start = Math.min(offset, text.length);
  // Caret có thể nằm ngay sau ký tự cuối của từ.
  if (!isWordChar(text[start]) && isWordChar(text[start - 1])) start -= 1;
  if (!isWordChar(text[start])) return null;
  let end = start;
  while (start > 0 && isWordChar(text[start - 1])) start -= 1;
  while (end < text.length && isWordChar(text[end])) end += 1;
  // Bỏ ' và - ở hai đầu ("'hello'" → hello).
  while (start < end && /['’-]/.test(text[start])) start += 1;
  while (end > start && /['’-]/.test(text[end - 1])) end -= 1;
  return end > start ? { start, end } : null;
}

/** Lấy đoạn văn gần nhất chứa từ làm ngữ cảnh. */
function contextOf(node: Element | null, host: HTMLElement): string | null {
  let current: Element | null = node;
  while (current && current !== host) {
    const text = current.textContent ?? '';
    if (text.trim().length >= 20 || /^(P|LI|BLOCKQUOTE)$/.test(current.tagName)) return text;
    current = current.parentElement;
  }
  return host.textContent;
}
