import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { DOCUMENT } from '@angular/common';
import { toSignal } from '@angular/core/rxjs-interop';
import { TranslocoDirective, TranslocoService, provideTranslocoScope } from '@jsverse/transloco';
import { StrokeIcon } from '../../../shared/components/stroke-icon/stroke-icon';
import { CONTEXT_PASSAGES, CONTEXT_WORDS } from './vocabulary-reading-preview.data';
import { CONTEXT_PREVIEW_EN, CONTEXT_PREVIEW_VI } from './vocabulary-reading-preview.i18n';

type Segment = { kind: 'text'; text: string } | { kind: 'blank'; id: number };
type Phase = 'setup' | 'generating' | 'error' | 'practice';
type Feedback = 'correct' | 'incorrect' | 'unanswered';

/** Development-only word-set sandbox. One dialog; no account, AI, storage or progress calls. */
@Component({
  selector: 'app-vocabulary-reading-preview',
  standalone: true,
  imports: [TranslocoDirective, StrokeIcon],
  providers: [
    provideTranslocoScope({
      scope: 'vocabulary-reading-preview',
      alias: 'contextPreview',
      loader: {
        vi: () => Promise.resolve(CONTEXT_PREVIEW_VI),
        en: () => Promise.resolve(CONTEXT_PREVIEW_EN),
      },
    }),
  ],
  templateUrl: './vocabulary-reading-preview.html',
  styleUrl: './vocabulary-reading-preview.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class VocabularyReadingPreviewComponent {
  private readonly document = inject(DOCUMENT);
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);
  private readonly transloco = inject(TranslocoService);
  private generationTimer: ReturnType<typeof setTimeout> | null = null;
  private requestVersion = 0;
  private opener: HTMLElement | null = null;
  private oldBodyOverflow: string | null = null;
  private savedScroll = 0;

  readonly dialog = viewChild<ElementRef<HTMLDialogElement>>('dialog');
  readonly content = viewChild<ElementRef<HTMLElement>>('content');
  readonly dialogOpen = signal(false);
  readonly phase = signal<Phase>('setup');
  readonly level = signal<'A2' | 'B1'>('B1');
  readonly count = signal<4 | 6>(6);
  readonly allWords = CONTEXT_WORDS;
  readonly lang = toSignal(this.transloco.langChanges$, {
    initialValue: this.transloco.getActiveLang(),
  });
  readonly answers = signal<Partial<Record<number, string>>>({});
  readonly checkedAnswers = signal<Partial<Record<number, string>> | null>(null);
  readonly firstScore = signal<number | null>(null);
  readonly firstSupported = signal(false);
  readonly activeBlank = signal(1);
  readonly bankOpen = signal(false);
  readonly hintsOpen = signal(false);
  readonly assisted = signal(false);
  readonly answersShown = signal(false);
  readonly confirmingNew = signal(false);
  readonly simulateError = signal(false);

  readonly passage = computed(() => CONTEXT_PASSAGES[this.level()]);
  readonly words = computed(() => this.allWords.slice(0, this.count()));
  readonly bank = computed(() =>
    [4, 1, 5, 0, 3, 2]
      .map((index) => this.allWords[index])
      .filter((word) => word.id <= this.count()),
  );
  readonly answeredCount = computed(
    () => this.words().filter((word) => this.answers()[word.id]?.trim()).length,
  );
  readonly paragraphs = computed<Segment[][]>(() =>
    this.passage().paragraphs.map((paragraph) => {
      const segments: Segment[] = [];
      let end = 0;
      for (const match of paragraph.matchAll(/\[(\d+)\]/g)) {
        segments.push({ kind: 'text', text: paragraph.slice(end, match.index) });
        const id = Number(match[1]);
        segments.push(
          id <= this.count()
            ? { kind: 'blank', id }
            : { kind: 'text', text: this.allWords[id - 1].word },
        );
        end = match.index + match[0].length;
      }
      segments.push({ kind: 'text', text: paragraph.slice(end) });
      return segments;
    }),
  );
  readonly wordCount = computed(
    () =>
      this.passage()
        .paragraphs.map((paragraph) =>
          paragraph.replace(/\[(\d+)\]/g, (_, id: string) => this.allWords[Number(id) - 1].word),
        )
        .join(' ')
        .trim()
        .split(/\s+/).length,
  );
  readonly latestScore = computed(() => {
    const checked = this.checkedAnswers();
    return checked
      ? this.words().filter((word) => this.matches(checked[word.id], word.word)).length
      : null;
  });
  readonly perfect = computed(() => this.latestScore() === this.count());
  readonly hasChanges = computed(() => {
    const checked = this.checkedAnswers();
    return (
      !checked ||
      this.words().some((word) => (this.answers()[word.id] ?? '') !== (checked[word.id] ?? ''))
    );
  });

  constructor() {
    this.destroyRef.onDestroy(() => {
      this.clearTimer();
      this.dialog()?.nativeElement.close();
      this.restoreBodyScroll();
    });
  }

  setLanguage(language: 'vi' | 'en'): void {
    this.transloco.setActiveLang(language);
  }

  openDialog(event: Event): void {
    const dialog = this.dialog()?.nativeElement;
    if (!dialog || dialog.open) return;
    this.opener = event.currentTarget instanceof HTMLElement ? event.currentTarget : null;
    if (this.oldBodyOverflow === null) this.oldBodyOverflow = this.document.body.style.overflow;
    this.document.body.style.overflow = 'hidden';
    dialog.showModal();
    this.dialogOpen.set(true);
    afterNextRender(
      () => {
        const content = this.content()?.nativeElement;
        if (content) content.scrollTop = this.savedScroll;
        const target = dialog.querySelector<HTMLElement>(
          this.phase() === 'practice'
            ? `#context-blank-${this.activeBlank()}`
            : '[data-phase-heading]',
        );
        const bounds = target?.getBoundingClientRect();
        const viewport = content?.getBoundingClientRect();
        const visible =
          bounds && viewport && bounds.top >= viewport.top && bounds.bottom <= viewport.bottom;
        (visible ? target : dialog.querySelector<HTMLElement>('[data-close]'))?.focus({
          preventScroll: true,
        });
      },
      { injector: this.injector },
    );
  }

  closeDialog(): void {
    if (this.phase() === 'generating') {
      this.clearTimer();
      this.phase.set('setup');
    }
    this.confirmingNew.set(false);
    this.savedScroll = this.content()?.nativeElement.scrollTop ?? 0;
    this.dialogOpen.set(false);
    this.dialog()?.nativeElement.close();
    this.restoreBodyScroll();
  }

  onDialogClosed(): void {
    // A delayed close event must not undo a rapid reopen.
    if (this.dialog()?.nativeElement.open) return;
    this.dialogOpen.set(false);
    this.restoreBodyScroll();
    this.opener?.focus({ preventScroll: true });
  }

  onDialogKeydown(event: KeyboardEvent): void {
    if (event.key !== 'Tab') return;
    const dialog = this.dialog()?.nativeElement;
    if (!dialog?.open) return;
    const controls = Array.from(
      dialog.querySelectorAll<HTMLElement>(
        'button:not(:disabled), input:not(:disabled), [tabindex="0"], a[href]',
      ),
    ).filter((element) => element.getClientRects().length > 0);
    const first = controls[0];
    const last = controls.at(-1);
    const active = this.document.activeElement;
    if (!first || !last) {
      event.preventDefault();
      return;
    }
    if (event.shiftKey && (active === first || !controls.includes(active as HTMLElement))) {
      event.preventDefault();
      last.focus({ preventScroll: true });
      this.scrollInContent(last);
    } else if (!event.shiftKey && active === last) {
      event.preventDefault();
      first.focus({ preventScroll: true });
      this.scrollInContent(first);
    }
  }

  onDialogCancel(event: Event): void {
    event.preventDefault();
    if (this.confirmingNew()) this.keepPractising();
    else this.closeDialog();
  }

  generate(): void {
    if (!this.dialogOpen() || this.phase() === 'generating') return;
    this.clearTimer();
    const version = this.requestVersion;
    this.resetAttempt();
    this.phase.set('generating');
    this.focusAfterRender('[data-phase-heading]');
    this.generationTimer = setTimeout(() => {
      this.generationTimer = null;
      if (version !== this.requestVersion || !this.dialogOpen() || this.phase() !== 'generating')
        return;
      const fail = this.simulateError();
      this.simulateError.set(false);
      this.phase.set(fail ? 'error' : 'practice');
      this.focusAfterRender('[data-phase-heading]');
    }, 2200);
  }

  cancelGeneration(): void {
    this.clearTimer();
    this.phase.set('setup');
    this.focusAfterRender('[data-generate]');
  }

  setAnswer(id: number, event: Event): void {
    if (this.answersShown() || this.isLocked(id)) return;
    const input = event.target;
    if (input instanceof HTMLInputElement)
      this.answers.update((answers) => ({ ...answers, [id]: input.value }));
  }

  selectBlank(id: number): void {
    this.activeBlank.set(id);
  }

  moveNext(event: Event, id: number): void {
    if (!(event instanceof KeyboardEvent) || event.isComposing || event.key !== 'Enter') return;
    event.preventDefault();
    const next = this.words().find((word) => word.id > id && !this.isLocked(word.id));
    if (next) this.focusBlank(next.id);
    else
      this.dialog()
        ?.nativeElement.querySelector<HTMLElement>('[data-check]:not(:disabled)')
        ?.focus();
  }

  toggleBank(): void {
    this.bankOpen.update((open) => !open);
    if (this.bankOpen()) this.assisted.set(true);
  }

  toggleHints(): void {
    this.hintsOpen.update((open) => !open);
    if (this.hintsOpen()) this.assisted.set(true);
  }

  fillFromBank(word: string): void {
    const id = this.activeBlank();
    if (this.isLocked(id) || this.answersShown()) return;
    this.answers.update((answers) => ({ ...answers, [id]: word }));
    this.assisted.set(true);
    this.focusBlank(id);
  }

  checkAnswers(): void {
    if (this.answersShown() || !this.answeredCount() || !this.hasChanges()) return;
    this.checkedAnswers.set({ ...this.answers() });
    if (this.firstScore() === null) {
      this.firstScore.set(this.latestScore());
      this.firstSupported.set(this.assisted());
    }
    this.focusAfterRender('[data-result-heading]', 'start');
  }

  feedback(id: number): Feedback | null {
    const checked = this.checkedAnswers();
    if (!checked) return null;
    if (!checked[id]?.trim()) return 'unanswered';
    return this.matches(checked[id], this.allWords[id - 1].word) ? 'correct' : 'incorrect';
  }

  isEdited(id: number): boolean {
    const checked = this.checkedAnswers();
    return !!checked && (this.answers()[id] ?? '') !== (checked[id] ?? '');
  }

  isLocked(id: number): boolean {
    return this.answersShown() || this.feedback(id) === 'correct';
  }

  editIncorrect(): void {
    const first = this.words().find((word) => this.feedback(word.id) !== 'correct');
    if (first) this.focusBlank(first.id);
  }

  focusBlank(id: number): void {
    this.activeBlank.set(id);
    this.focusAfterRender(`#context-blank-${id}`);
  }

  revealAnswers(): void {
    if (!this.checkedAnswers()) return;
    this.answersShown.set(true);
    this.bankOpen.set(false);
    this.hintsOpen.set(false);
    this.focusAfterRender('[data-answer-heading]', 'start');
  }

  requestNew(): void {
    if (this.answeredCount() && !this.answersShown()) {
      this.confirmingNew.set(true);
      this.focusAfterRender('[data-keep-practising]');
    } else this.returnToSetup();
  }

  keepPractising(): void {
    this.confirmingNew.set(false);
    this.focusAfterRender('[data-new-passage]');
  }

  returnToSetup(): void {
    this.clearTimer();
    this.resetAttempt();
    this.phase.set('setup');
    this.focusAfterRender('[data-phase-heading]');
  }

  meaning(id: number): string {
    const word = this.allWords[id - 1];
    return this.lang() === 'en' ? word.meaningEn : word.meaningVi;
  }

  explanation(id: number): string {
    const word = this.allWords[id - 1];
    return this.lang() === 'en' ? word.explanationEn : word.explanationVi;
  }

  private matches(answer: string | undefined, expected: string): boolean {
    return (answer ?? '').normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase() === expected;
  }

  private focusAfterRender(selector: string, block: ScrollLogicalPosition = 'nearest'): void {
    afterNextRender(
      () => {
        if (!this.dialogOpen()) return;
        const target = this.dialog()?.nativeElement.querySelector<HTMLElement>(selector);
        target?.focus({ preventScroll: true });
        if (target) this.scrollInContent(target, block);
      },
      { injector: this.injector },
    );
  }

  /** Scroll only the content panel, never the dialog/header or the page behind it. */
  private scrollInContent(target: HTMLElement, block: ScrollLogicalPosition = 'nearest'): void {
    const content = this.content()?.nativeElement;
    if (!content?.contains(target)) return;
    const bounds = target.getBoundingClientRect();
    const viewport = content.getBoundingClientRect();
    const padding = 16;
    if (block === 'start' || bounds.top < viewport.top + padding) {
      content.scrollTop += bounds.top - viewport.top - padding;
    } else if (bounds.bottom > viewport.bottom - padding) {
      content.scrollTop += bounds.bottom - viewport.bottom + padding;
    }
  }

  private clearTimer(): void {
    this.requestVersion++;
    if (this.generationTimer !== null) clearTimeout(this.generationTimer);
    this.generationTimer = null;
  }

  private restoreBodyScroll(): void {
    if (this.oldBodyOverflow === null) return;
    this.document.body.style.overflow = this.oldBodyOverflow;
    this.oldBodyOverflow = null;
  }

  private resetAttempt(): void {
    this.answers.set({});
    this.checkedAnswers.set(null);
    this.firstScore.set(null);
    this.firstSupported.set(false);
    this.activeBlank.set(1);
    this.bankOpen.set(false);
    this.hintsOpen.set(false);
    this.assisted.set(false);
    this.answersShown.set(false);
    this.confirmingNew.set(false);
    this.savedScroll = 0;
  }
}
