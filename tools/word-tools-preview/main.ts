import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injectable,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';
import { FormsModule } from '@angular/forms';
import {
  provideTransloco,
  TranslocoDirective,
  TranslocoLoader,
  TranslocoService,
  Translation,
} from '@jsverse/transloco';
import { of } from 'rxjs';
import { StrokeIcon } from '../../src/app/shared/components/stroke-icon/stroke-icon';
import { BrandLogoComponent } from '../../src/app/shared/components/brand-logo/brand-logo';
import { EN, VI } from './preview.i18n';
import {
  Bilingual,
  INITIAL_SAVED_WORDS,
  PASSAGE_PARAGRAPHS,
  PosKey,
  SYSTEM_CATALOG,
  SavedWordRecord,
  WordSource,
  findCatalogEntry,
} from './catalog.fixtures';

type Tab = 'dictionary' | 'context' | 'related';
type DrawerScope = 'all' | 'personal' | 'system';
type DrawerView = 'search' | 'detail';
type DetailMode = 'lookup' | 'edit';

function initialSavedMap(): Record<string, SavedWordRecord> {
  const map: Record<string, SavedWordRecord> = Object.create(null);
  for (const item of INITIAL_SAVED_WORDS) {
    map[item.word.toLowerCase()] = { ...item };
  }
  return map;
}

@Injectable()
class PreviewLoader implements TranslocoLoader {
  getTranslation(lang: string) {
    return of((lang === 'en' ? EN : VI) as Translation);
  }
}

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [FormsModule, TranslocoDirective, StrokeIcon, BrandLogoComponent],
  templateUrl: './preview.html',
  styleUrl: './preview.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class WordToolsPreview {
  readonly lang = inject(TranslocoService);
  private readonly destroy = inject(DestroyRef);

  readonly reader = viewChild<ElementRef<HTMLElement>>('reader');
  readonly quickDialog = viewChild<ElementRef<HTMLDialogElement>>('quickDialog');
  readonly drawerDialog = viewChild<ElementRef<HTMLDialogElement>>('drawerDialog');
  readonly searchInput = viewChild<ElementRef<HTMLInputElement>>('searchInput');

  readonly paragraphs = PASSAGE_PARAGRAPHS;
  readonly sampleWords = ['established', 'national', 'park', 'conflict'];
  readonly posOptions: readonly PosKey[] = ['noun', 'verb', 'adjective', 'phrase'];
  readonly catalog = SYSTEM_CATALOG;

  // Reading interaction & preview options
  readonly mode = signal<'click' | 'selection'>('click');
  readonly launcherStyle = signal<'floating' | 'header'>('floating');
  readonly failAi = signal(false);
  readonly selectionAction = signal(false);

  // Personal saved words (in-memory only)
  readonly saved = signal<Record<string, SavedWordRecord>>(initialSavedMap());
  readonly savedWords = computed(() => Object.values(this.saved()));

  // Active word state (shared between quick inline lookup & right-side dictionary drawer)
  readonly selected = signal('');
  readonly entry = computed(() => findCatalogEntry(this.selected()));
  readonly currentSaved = computed(
    () => this.saved()[this.selected().trim().toLowerCase()] ?? null,
  );

  // Editable save form fields (full structured record matching TN English wordlist schema)
  readonly meaning = signal('');
  readonly pronunciation = signal('');
  readonly partOfSpeech = signal<PosKey | ''>('');
  readonly contextSentence = signal('');
  readonly note = signal('');
  readonly source = signal<WordSource>('READING');

  // Surface states
  readonly quickOpen = signal(false);
  readonly quickPos = signal({ left: 12, top: 12, width: 380 });
  readonly drawerOpen = signal(false);
  readonly drawerView = signal<DrawerView>('search');
  readonly detailMode = signal<DetailMode>('lookup');
  readonly tab = signal<Tab>('dictionary');
  readonly aiState = signal<'idle' | 'loading' | 'ready' | 'error'>('idle');
  readonly message = signal('');

  // System Dictionary search state
  readonly query = signal('');
  readonly scope = signal<DrawerScope>('all');

  readonly filteredPersonal = computed(() => {
    const q = this.query().trim().toLowerCase();
    const list = this.savedWords();
    if (!q) return list;
    return list.filter(
      (item) =>
        item.word.toLowerCase().includes(q) ||
        item.meaning.toLowerCase().includes(q) ||
        item.note.toLowerCase().includes(q),
    );
  });

  readonly filteredSystem = computed(() => {
    const q = this.query().trim().toLowerCase();
    if (!q) return this.catalog;
    return this.catalog.filter(
      (item) =>
        item.word.toLowerCase().includes(q) ||
        item.base.toLowerCase().includes(q) ||
        item.forms.some((form) => form.toLowerCase().includes(q)) ||
        item.meaning.vi.toLowerCase().includes(q) ||
        item.meaning.en.toLowerCase().includes(q),
    );
  });

  readonly hasAnySearchResult = computed(() => {
    const scope = this.scope();
    const personalCount = scope === 'system' ? 0 : this.filteredPersonal().length;
    const systemCount = scope === 'personal' ? 0 : this.filteredSystem().length;
    return personalCount + systemCount > 0;
  });

  private range: Range | null = null;
  private pendingRange: Range | null = null;
  private returnFocus: HTMLElement | null = null;
  private aiTimer?: ReturnType<typeof setTimeout>;
  private feedbackTimer?: ReturnType<typeof setTimeout>;
  private generation = 0;
  private viewportFrame = 0;

  constructor() {
    const reposition = () => {
      if (!this.quickOpen() || this.viewportFrame) return;
      this.viewportFrame = requestAnimationFrame(() => {
        this.viewportFrame = 0;
        this.positionQuick();
      });
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        if (this.drawerOpen() && this.drawerView() === 'search') {
          this.closeDrawer();
        } else {
          this.openDictionary(document.activeElement as HTMLElement | null);
        }
      }
    };
    window.addEventListener('resize', reposition);
    window.visualViewport?.addEventListener('resize', reposition);
    window.visualViewport?.addEventListener('scroll', reposition);
    document.addEventListener('keydown', onKeyDown);
    this.destroy.onDestroy(() => {
      clearTimeout(this.aiTimer);
      clearTimeout(this.feedbackTimer);
      cancelAnimationFrame(this.viewportFrame);
      this.clearHighlight();
      window.removeEventListener('resize', reposition);
      window.visualViewport?.removeEventListener('resize', reposition);
      window.visualViewport?.removeEventListener('scroll', reposition);
      document.removeEventListener('keydown', onKeyDown);
    });
  }

  text(value: Bilingual) {
    return this.lang.getActiveLang() === 'en' ? value.en : value.vi;
  }

  t(key: string) {
    return this.lang.translate(key);
  }

  sourceLabel(source: WordSource): string {
    if (source === 'READING') return this.t('tool.sourceReading');
    if (source === 'DICTIONARY') return this.t('tool.sourceDictionary');
    return this.t('tool.sourceManual');
  }

  isSavedWord(word: string): boolean {
    return !!this.saved()[word.trim().toLowerCase()];
  }

  toggleLang() {
    const next = this.lang.getActiveLang() === 'vi' ? 'en' : 'vi';
    this.lang.setActiveLang(next);
    document.documentElement.lang = next;
  }

  chooseSample(word: string, trigger: HTMLElement) {
    const root = this.reader()?.nativeElement;
    if (!root) return;
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let node: Node | null;
    while ((node = walker.nextNode())) {
      const index = node.textContent?.toLowerCase().indexOf(word.toLowerCase()) ?? -1;
      if (index >= 0) {
        const range = document.createRange();
        range.setStart(node, index);
        range.setEnd(node, index + word.length);
        this.openQuickFromRange(range, trigger);
        return;
      }
    }
  }

  onPointerUp(event: PointerEvent) {
    const root = this.reader()?.nativeElement;
    const selection = window.getSelection();
    if (
      selection &&
      !selection.isCollapsed &&
      selection.rangeCount &&
      root?.contains(selection.anchorNode) &&
      root.contains(selection.focusNode)
    ) {
      const range = selection.getRangeAt(0).cloneRange();
      if (!this.validRange(range)) {
        this.showFeedback(this.t('tool.selectLimit'));
        return;
      }
      if (event.pointerType === 'touch' || this.mode() === 'selection') {
        this.pendingRange = range;
        this.selectionAction.set(true);
        return;
      }
      this.openQuickFromRange(range, root);
      return;
    }
    this.selectionAction.set(false);
    if (this.mode() !== 'click' || event.pointerType === 'touch') return;
    const doc = document as Document & {
      caretPositionFromPoint?: (
        x: number,
        y: number,
      ) => { offsetNode: Node; offset: number } | null;
      caretRangeFromPoint?: (x: number, y: number) => Range | null;
    };
    const point = doc.caretPositionFromPoint?.(event.clientX, event.clientY);
    const caret = point ? null : doc.caretRangeFromPoint?.(event.clientX, event.clientY);
    const node = point?.offsetNode ?? caret?.startContainer;
    const offset = point?.offset ?? caret?.startOffset ?? 0;
    if (!node || node.nodeType !== Node.TEXT_NODE || !root?.contains(node)) return;
    const content = node.textContent ?? '';
    const isWord = (char: string) => /[\p{L}\p{N}'’\-]/u.test(char);
    if (!isWord(content[offset] ?? '')) return;
    let start = offset;
    let end = offset;
    while (start > 0 && isWord(content[start - 1])) start--;
    while (end < content.length && isWord(content[end])) end++;
    const range = document.createRange();
    range.setStart(node, start);
    range.setEnd(node, end);
    this.openQuickFromRange(range, root);
  }

  openSelection(trigger: HTMLElement) {
    if (this.pendingRange) this.openQuickFromRange(this.pendingRange, trigger);
  }

  private validRange(range: Range) {
    const text = range.toString().trim();
    const parent = (node: Node) =>
      (node.nodeType === Node.ELEMENT_NODE ? (node as Element) : node.parentElement)?.closest('p');
    return (
      /\p{L}/u.test(text) &&
      text.length <= 100 &&
      text.split(/\s+/).length <= 6 &&
      parent(range.startContainer) === parent(range.endContainer)
    );
  }

  private hydrateWord(word: string, source: WordSource, passageContext = '') {
    clearTimeout(this.aiTimer);
    clearTimeout(this.feedbackTimer);
    this.generation++;
    this.message.set('');
    this.aiState.set('idle');
    this.tab.set('dictionary');

    const cleaned = word.trim();
    this.selected.set(cleaned);
    const existing = this.saved()[cleaned.toLowerCase()];
    const catalogItem = findCatalogEntry(cleaned);

    this.meaning.set(existing?.meaning ?? (catalogItem ? this.text(catalogItem.meaning) : ''));
    this.pronunciation.set(existing?.pronunciation ?? catalogItem?.ipa ?? '');
    this.partOfSpeech.set(existing?.partOfSpeech ?? catalogItem?.pos ?? '');
    this.contextSentence.set(
      existing?.contextSentence || passageContext || catalogItem?.example || '',
    );
    this.note.set(existing?.note ?? '');
    this.source.set(existing?.source ?? source);
  }

  private openQuickFromRange(range: Range, trigger: HTMLElement) {
    if (!this.validRange(range)) return;
    if (this.drawerOpen()) this.closeDrawer(false);
    this.range = range.cloneRange();
    this.returnFocus = trigger;
    const word = range.toString().trim();
    const node = range.commonAncestorContainer;
    const paragraph =
      (node.nodeType === Node.ELEMENT_NODE ? (node as Element) : node.parentElement)?.closest('p')
        ?.textContent ?? '';
    const sentence =
      paragraph
        .match(/[^.!?]+[.!?]+|[^.!?]+$/g)
        ?.find((item) => item.toLowerCase().includes(word.toLowerCase()))
        ?.trim() ?? paragraph;

    this.hydrateWord(word, 'READING', sentence);
    this.selectionAction.set(false);
    this.setHighlight();
    this.quickOpen.set(true);
    this.positionQuick();

    const dialog = this.quickDialog()?.nativeElement;
    if (dialog && !dialog.open) {
      const { left, top, width } = this.quickPos();
      Object.assign(dialog.style, { left: `${left}px`, top: `${top}px`, width: `${width}px` });
      dialog.showModal();
    }
    dialog?.querySelector<HTMLButtonElement>('[data-close]')?.focus({ preventScroll: true });
  }

  positionQuick() {
    if (!this.quickOpen()) return;
    const v = window.visualViewport;
    const width = v?.width ?? innerWidth;
    const height = v?.height ?? innerHeight;
    const x = v?.offsetLeft ?? 0;
    const y = v?.offsetTop ?? 0;
    const margin = 12;
    const cardWidth = Math.min(392, Math.max(1, width - margin * 2));
    const estimatedHeight = Math.min(410, Math.max(1, height - margin * 2));
    const rect = this.range?.getBoundingClientRect();

    let left = x + (width - cardWidth) / 2;
    let top = y + (height - estimatedHeight) / 2;
    if (width >= 768 && rect) {
      left = rect.left;
      top = rect.bottom + margin;
      if (top + estimatedHeight > y + height - margin) {
        if (rect.top - estimatedHeight - margin >= y + margin) {
          top = rect.top - estimatedHeight - margin;
        } else {
          left =
            rect.right + cardWidth + 16 <= x + width - margin
              ? rect.right + 16
              : rect.left - cardWidth - 16;
          top = rect.top - 24;
        }
      }
    }
    this.quickPos.set({
      left: Math.max(x + margin, Math.min(left, x + width - cardWidth - margin)),
      top: Math.max(y + margin, Math.min(top, y + height - estimatedHeight - margin)),
      width: cardWidth,
    });
  }

  closeQuick(restoreFocus = true) {
    if (!restoreFocus) this.returnFocus = null;
    const dialog = this.quickDialog()?.nativeElement;
    if (dialog?.open) dialog.close();
    else this.onQuickClose();
  }

  onQuickClose() {
    this.quickOpen.set(false);
    cancelAnimationFrame(this.viewportFrame);
    this.viewportFrame = 0;
    if (!this.drawerOpen()) {
      this.clearHighlight();
      (this.returnFocus?.isConnected ? this.returnFocus : this.reader()?.nativeElement)?.focus({
        preventScroll: true,
      });
    }
  }

  quickBackdrop(event: MouseEvent) {
    const dialog = this.quickDialog()?.nativeElement;
    if (!dialog || event.target !== dialog) return;
    const r = dialog.getBoundingClientRect();
    if (
      event.clientX < r.left ||
      event.clientX > r.right ||
      event.clientY < r.top ||
      event.clientY > r.bottom
    ) {
      this.closeQuick();
    }
  }

  /** Transition cleanly from Quick inline lookup into the full Right-Side Dictionary Drawer */
  openFullFromQuick(editDirectly = false) {
    const savedFocus = this.returnFocus;
    const dialog = this.quickDialog()?.nativeElement;
    this.drawerOpen.set(true);
    this.drawerView.set('detail');
    this.detailMode.set(editDirectly || !this.entry() ? 'edit' : 'lookup');
    if (dialog?.open) dialog.close();
    this.returnFocus = savedFocus;
    this.showDrawerDialog();
    requestAnimationFrame(() => {
      const target =
        editDirectly || !this.entry()
          ? this.drawerDialog()?.nativeElement.querySelector<HTMLInputElement>('#meaning')
          : this.drawerDialog()?.nativeElement.querySelector<HTMLButtonElement>('[data-tab]');
      target?.focus({ preventScroll: true });
    });
  }

  /** Open System Dictionary Drawer in unified search mode */
  openDictionary(trigger?: HTMLElement | null) {
    if (this.quickOpen()) this.closeQuick(false);
    this.clearHighlight();
    this.returnFocus = trigger ?? null;
    this.drawerView.set('search');
    this.drawerOpen.set(true);
    this.message.set('');
    this.showDrawerDialog();
    requestAnimationFrame(() => this.searchInput()?.nativeElement.focus({ preventScroll: true }));
  }

  /** Open a saved word or catalog word directly inside the Dictionary Drawer */
  openWordInDrawer(
    word: string,
    source: WordSource,
    mode: DetailMode = 'lookup',
    trigger?: HTMLElement | null,
  ) {
    if (trigger) this.returnFocus = trigger;
    this.hydrateWord(word, source);
    this.drawerView.set('detail');
    this.detailMode.set(mode === 'edit' || !this.entry() ? 'edit' : 'lookup');
    this.drawerOpen.set(true);
    this.showDrawerDialog();
    this.resetDrawerScroll();
    requestAnimationFrame(() => {
      const selector = this.detailMode() === 'edit' ? '#meaning' : '[data-back]';
      this.drawerDialog()
        ?.nativeElement.querySelector<HTMLElement>(selector)
        ?.focus({ preventScroll: true });
    });
  }

  openCustomWordFromSearch() {
    const term = this.query().trim();
    if (!term) return;
    this.openWordInDrawer(term, 'MANUAL', 'edit');
  }

  backToSearch() {
    this.drawerView.set('search');
    this.message.set('');
    this.resetDrawerScroll();
    requestAnimationFrame(() => this.searchInput()?.nativeElement.focus({ preventScroll: true }));
  }

  private showDrawerDialog() {
    const dialog = this.drawerDialog()?.nativeElement;
    if (dialog && !dialog.open) dialog.showModal();
  }

  closeDrawer(restoreFocus = true) {
    if (!restoreFocus) this.returnFocus = null;
    const dialog = this.drawerDialog()?.nativeElement;
    if (dialog?.open) dialog.close();
    else this.onDrawerClose();
  }

  onDrawerClose() {
    this.drawerOpen.set(false);
    this.clearHighlight();
    clearTimeout(this.aiTimer);
    this.generation++;
    if (this.returnFocus) {
      (this.returnFocus.isConnected ? this.returnFocus : this.reader()?.nativeElement)?.focus({
        preventScroll: true,
      });
    }
  }

  drawerBackdrop(event: MouseEvent) {
    const dialog = this.drawerDialog()?.nativeElement;
    if (!dialog || event.target !== dialog) return;
    const r = dialog.getBoundingClientRect();
    if (
      event.clientX < r.left ||
      event.clientX > r.right ||
      event.clientY < r.top ||
      event.clientY > r.bottom
    ) {
      this.closeDrawer();
    }
  }

  setDetailMode(mode: DetailMode) {
    this.detailMode.set(mode);
    this.resetDrawerScroll();
  }

  setTab(tab: Tab) {
    if (this.tab() === tab) return;
    this.tab.set(tab);
    this.resetDrawerScroll();
  }

  tabKey(event: KeyboardEvent, current: Tab) {
    const tabs: Tab[] = ['dictionary', 'context', 'related'];
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const index = tabs.indexOf(current);
    const next =
      event.key === 'Home'
        ? 0
        : event.key === 'End'
          ? 2
          : (index + (event.key === 'ArrowRight' ? 1 : 2)) % 3;
    this.setTab(tabs[next]);
    this.drawerDialog()
      ?.nativeElement.querySelector<HTMLButtonElement>('#tab-' + tabs[next])
      ?.focus({ preventScroll: true });
  }

  explain() {
    if (!this.entry() || this.aiState() === 'loading') return;
    this.aiState.set('loading');
    const generation = ++this.generation;
    clearTimeout(this.aiTimer);
    this.aiTimer = setTimeout(() => {
      if (generation === this.generation) this.aiState.set(this.failAi() ? 'error' : 'ready');
    }, 650);
  }

  saveWord() {
    const word = this.selected().trim();
    if (!word) return;
    const key = word.toLowerCase();
    const existing = this.saved()[key];
    const record: SavedWordRecord = {
      word,
      meaning: this.meaning().trim(),
      pronunciation: this.pronunciation().trim(),
      partOfSpeech: this.partOfSpeech(),
      contextSentence: this.contextSentence().trim(),
      note: this.note().trim(),
      source: existing?.source ?? this.source(),
      mastered: existing?.mastered ?? false,
    };
    this.saved.update((items) => ({ ...items, [key]: record }));
    this.showFeedback(this.t(existing ? 'tool.updatedMessage' : 'tool.savedMessage'));
  }

  removeCurrentWord() {
    const key = this.selected().trim().toLowerCase();
    if (!key || !this.saved()[key]) return;
    this.saved.update((items) => {
      const next: Record<string, SavedWordRecord> = Object.create(null);
      for (const [k, v] of Object.entries(items)) {
        if (k !== key) next[k] = v;
      }
      return next;
    });
    this.showFeedback(this.t('tool.removedMessage'));
  }

  reset() {
    this.saved.set(initialSavedMap());
    this.showFeedback(this.t('review.resetDone'));
  }

  play(word = this.selected()) {
    if (!word) return;
    if (!('speechSynthesis' in window)) {
      this.showFeedback(this.t('tool.voiceUnavailable'));
      return;
    }
    const speech = new SpeechSynthesisUtterance(word);
    speech.lang = 'en-US';
    speech.rate = 0.85;
    speech.onerror = () => this.showFeedback(this.t('tool.voiceUnavailable'));
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(speech);
  }

  private showFeedback(text: string) {
    this.message.set(text);
    clearTimeout(this.feedbackTimer);
    this.feedbackTimer = setTimeout(() => this.message.set(''), 4000);
  }

  private resetDrawerScroll() {
    const content = this.drawerDialog()?.nativeElement.querySelector('.drawer-body');
    if (content) content.scrollTop = 0;
  }

  private setHighlight() {
    const api = CSS as typeof CSS & { highlights?: Map<string, unknown> };
    const HighlightCtor = (window as Window & { Highlight?: new (...ranges: Range[]) => unknown })
      .Highlight;
    if (api.highlights && HighlightCtor && this.range) {
      api.highlights.set('word-tools-selection', new HighlightCtor(this.range));
    }
  }

  private clearHighlight() {
    (CSS as typeof CSS & { highlights?: Map<string, unknown> }).highlights?.delete(
      'word-tools-selection',
    );
  }
}

bootstrapApplication(WordToolsPreview, {
  providers: [
    provideTransloco({
      config: {
        availableLangs: ['vi', 'en'],
        defaultLang: 'vi',
        reRenderOnLangChange: true,
        prodMode: false,
      },
      loader: PreviewLoader,
    }),
  ],
}).catch((error) => console.error(error));
