import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  DestroyRef,
  ElementRef,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { TranslocoDirective } from '@jsverse/transloco';
import { SplitterModule } from 'primeng/splitter';
import { firstValueFrom } from 'rxjs';
import { LearnerHeader } from '../../../shared/components/learner-header/learner-header';
import { StrokeIcon } from '../../../shared/components/stroke-icon/stroke-icon';
import { ReadingApi, readingError, readingWriteNeedsReplay } from '../api/reading.api';
import { Lesson, ReadingAiEvidence, ReadingResult } from '../api/reading.models';
import { ReadingAiCache } from '../components/reading-ai-explanation';
import { ReadingPassage } from '../components/reading-passage';
import {
  ReadingReviewCard,
  ReviewEvidenceRequest,
  ReviewQuestionItem,
  ReviewStatus,
} from '../components/reading-review-card';
import { ReadingWordDialog } from '../components/reading-word-dialog';
import { registerReadingTranslations } from '../reading.i18n';

export type ReviewFilter = 'all' | 'incorrect' | 'correct' | 'unanswered';
export type ReviewViewMode = 'single' | 'all';

@Component({
  selector: 'app-reading-result-page',
  standalone: true,
  providers: [ReadingAiCache],
  imports: [
    NgTemplateOutlet,
    LearnerHeader,
    RouterLink,
    TranslocoDirective,
    SplitterModule,
    ReadingPassage,
    ReadingReviewCard,
    ReadingWordDialog,
    StrokeIcon,
  ],
  templateUrl: './reading-result-page.html',
  styleUrl: './reading-result-page.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ReadingResultPage {
  readonly i18n = registerReadingTranslations();
  private readonly api = inject(ReadingApi);
  private readonly router = inject(Router);
  private readonly destroy = inject(DestroyRef);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly id = inject(ActivatedRoute).snapshot.paramMap.get('attemptId') ?? '';

  readonly result = signal<ReadingResult | null>(null);
  readonly error = signal('');
  readonly busy = signal(false);

  // Summary & workspace controls
  readonly analyticsOpen = signal(false);
  readonly filter = signal<ReviewFilter>('all');
  readonly viewMode = signal<ReviewViewMode>('single');
  readonly activeSlotId = signal('');
  readonly expandedDetails = signal<Record<string, boolean>>({});

  // Passage evidence highlight state
  readonly highlight = signal('');
  readonly quote = signal('');
  readonly highlightSlotId = signal('');
  readonly returnTrigger = signal('');

  // Responsive layout state (preserved seamlessly across resize)
  readonly isSplitLayout = signal(
    typeof window === 'undefined' ? true : window.matchMedia('(min-width: 768px)').matches,
  );
  readonly mobilePane = signal<'review' | 'passage'>('review');
  readonly capturePointer =
    typeof window !== 'undefined' &&
    window.matchMedia('(hover: hover) and (pointer: fine)').matches;

  // Word capture dialog
  readonly wordVisible = signal(false);
  readonly wordDialog = viewChild(ReadingWordDialog);
  readonly passageScrollEl = viewChild<ElementRef<HTMLElement>>('passageScroll');
  readonly reviewScrollEl = viewChild<ElementRef<HTMLElement>>('reviewScroll');
  readonly workspaceEl = viewChild<ElementRef<HTMLElement>>('workspaceScroll');

  private readonly mobileScroll: Record<'review' | 'passage', number> = { review: 0, passage: 0 };
  private readonly splitScroll = { review: 0, passage: 0 };
  private key: string = crypto.randomUUID();
  private retakeRequest: Lesson | null = null;

  readonly reviewItems = computed<ReviewQuestionItem[]>(() => {
    const res = this.result();
    if (!res) return [];
    const resultMap = new Map(res.results.map((r) => [r.slotId, r]));
    const items: ReviewQuestionItem[] = [];
    let num = 1;
    for (const group of res.attempt.content.groups) {
      for (const slot of group.slots) {
        const slotResult = resultMap.get(slot.id);
        if (slotResult) {
          let status: ReviewStatus = 'incorrect';
          if (slotResult.correct) status = 'correct';
          else if (slotResult.reason === 'UNANSWERED') status = 'unanswered';
          items.push({ number: num, group, slot, result: slotResult, status });
        }
        num++;
      }
    }
    return items;
  });

  readonly correctCount = computed(
    () => this.reviewItems().filter((i) => i.status === 'correct').length,
  );
  readonly incorrectCount = computed(
    () => this.reviewItems().filter((i) => i.status === 'incorrect').length,
  );
  readonly unansweredCount = computed(
    () => this.reviewItems().filter((i) => i.status === 'unanswered').length,
  );
  readonly hasUnanswered = computed(() => this.unansweredCount() > 0);
  readonly showSingleNavFooter = computed(
    () => this.viewMode() === 'single' && this.filteredItems().length > 1,
  );

  readonly filteredItems = computed(() => {
    const currentFilter = this.filter();
    const items = this.reviewItems();
    if (currentFilter === 'all') return items;
    return items.filter((item) => item.status === currentFilter);
  });

  readonly activeItem = computed<ReviewQuestionItem | null>(() => {
    const list = this.filteredItems();
    if (!list.length) return null;
    const id = this.activeSlotId();
    return list.find((item) => item.slot.id === id) ?? list[0];
  });

  readonly activeFilteredIndex = computed(() => {
    const current = this.activeItem();
    if (!current) return -1;
    return this.filteredItems().findIndex((item) => item.slot.id === current.slot.id);
  });

  readonly hasPrev = computed(() => this.activeFilteredIndex() > 0);
  readonly hasNext = computed(() => {
    const idx = this.activeFilteredIndex();
    return idx >= 0 && idx < this.filteredItems().length - 1;
  });

  readonly scoreTone = computed<'success' | 'warning' | 'danger'>(() => {
    const pct = this.result()?.percentage ?? 0;
    if (pct >= 80) return 'success';
    if (pct >= 60) return 'warning';
    return 'danger';
  });

  readonly skillBreakdown = computed(() => this.buildBreakdown('skill'));
  readonly typeBreakdown = computed(() => this.buildBreakdown('type'));

  readonly highlightedParagraphLabel = computed(() => {
    const pid = this.highlight();
    if (!pid) return '';
    const paragraphs = this.result()?.attempt.content.paragraphs ?? [];
    const idx = paragraphs.findIndex((p) => p.id === pid);
    return idx >= 0 ? String.fromCharCode(65 + idx) : '';
  });

  constructor() {
    if (typeof window !== 'undefined') {
      const mq = window.matchMedia('(min-width: 768px)');
      const onChange = (event: MediaQueryListEvent) => {
        this.isSplitLayout.set(event.matches);
        this.cdr.detectChanges();
        this.restoreScroll();
      };
      mq.addEventListener('change', onChange);
      this.destroy.onDestroy(() => mq.removeEventListener('change', onChange));
    }
    void this.load();
  }

  async load() {
    this.error.set('');
    try {
      const data = await firstValueFrom(this.api.result(this.id));
      this.result.set(data);
      const firstSlot = this.reviewItems()[0]?.slot.id ?? '';
      if (firstSlot && !this.activeSlotId()) {
        this.activeSlotId.set(firstSlot);
      }
    } catch (e) {
      this.error.set(readingError(e));
    }
  }

  setFilter(next: ReviewFilter) {
    this.filter.set(next);
    const list = this.filteredItems();
    if (list.length && !list.some((item) => item.slot.id === this.activeSlotId())) {
      this.activeSlotId.set(list[0].slot.id);
    }
    this.scrollReviewToTop();
  }

  setViewMode(mode: ReviewViewMode) {
    this.viewMode.set(mode);
    if (mode === 'all') {
      const current = this.activeItem();
      if (current) {
        this.cdr.detectChanges();
        this.scrollReviewCardIntoView(current.slot.id);
      }
    } else {
      this.scrollReviewToTop();
    }
  }

  switchMobilePane(pane: 'review' | 'passage') {
    if (this.mobilePane() === pane) return;
    this.rememberScroll();
    this.mobilePane.set(pane);
    this.cdr.detectChanges();
    this.restoreScroll();
  }

  selectQuestion(slotId: string) {
    this.activeSlotId.set(slotId);
    if (!this.isSplitLayout()) {
      this.switchMobilePane('review');
    }
    if (this.viewMode() === 'all') {
      this.cdr.detectChanges();
      this.scrollReviewCardIntoView(slotId);
    } else {
      this.scrollReviewToTop();
    }
  }

  stepQuestion(delta: -1 | 1) {
    const list = this.filteredItems();
    const idx = this.activeFilteredIndex();
    const target = list[idx + delta];
    if (!target) return;
    this.selectQuestion(target.slot.id);
  }

  toggleDetail(slotId: string) {
    this.expandedDetails.update((map) => ({ ...map, [slotId]: !map[slotId] }));
  }

  isDetailExpanded(slotId: string) {
    return !!this.expandedDetails()[slotId];
  }

  onViewEvidence(req: ReviewEvidenceRequest) {
    this.activeSlotId.set(req.slotId);
    this.highlightSlotId.set(req.slotId);
    this.quote.set(req.quote);
    this.returnTrigger.set(req.triggerId);
    this.highlight.set(req.paragraphId);
    this.focusParagraphInPassage(req.paragraphId);
  }

  onAiEvidence(item: ReadingAiEvidence & { triggerId: string; slotId: string }) {
    this.activeSlotId.set(item.slotId);
    this.highlightSlotId.set(item.slotId);
    this.quote.set(item.quote);
    this.returnTrigger.set(item.triggerId);
    this.highlight.set(item.paragraphId);
    this.focusParagraphInPassage(item.paragraphId);
  }

  clearHighlight() {
    this.highlight.set('');
    this.quote.set('');
    this.highlightSlotId.set('');
    this.returnTrigger.set('');
  }

  returnToQuestion() {
    if (!this.isSplitLayout()) this.switchMobilePane('review');
    requestAnimationFrame(() => {
      if (this.destroy.destroyed) return;
      const triggerId = this.returnTrigger();
      const current = this.activeItem();
      const target =
        (triggerId ? document.getElementById(triggerId) : null) ??
        (current ? document.getElementById(`review-card-${current.slot.id}`) : null);
      if (!target) return;
      target.focus({ preventScroll: true });
      const rect = target.getBoundingClientRect();
      if (rect.bottom < 0 || rect.top > window.innerHeight) {
        target.scrollIntoView({ block: 'center', behavior: 'auto' });
      }
    });
  }

  openWord() {
    this.wordDialog()?.captureSelection();
    this.wordVisible.set(true);
  }

  breakdownPercent(correct: number, total: number) {
    return total ? Math.round((100 * correct) / total) : 0;
  }

  async retake() {
    const result = this.result();
    if (!result || this.busy()) return;
    this.busy.set(true);
    try {
      this.retakeRequest ??= await firstValueFrom(this.api.lesson(result.attempt.lessonId));
      const attempt = await firstValueFrom(this.api.start(this.retakeRequest, this.key));
      await this.router.navigate(['/home/reading/attempts', attempt.id]);
    } catch (e) {
      const code = readingError(e);
      this.error.set(code);
      if (!readingWriteNeedsReplay(e)) {
        this.retakeRequest = null;
        this.key = crypto.randomUUID();
      }
    } finally {
      this.busy.set(false);
    }
  }

  private buildBreakdown(kind: 'skill' | 'type') {
    const map = new Map<string, { key: string; correct: number; total: number }>();
    for (const item of this.result()?.results ?? []) {
      const key = item[kind];
      const entry = map.get(key) ?? { key, correct: 0, total: 0 };
      entry.total++;
      if (item.correct) entry.correct++;
      map.set(key, entry);
    }
    return [...map.values()];
  }

  onWorkspaceScroll() {
    if (!this.isSplitLayout() && !window.matchMedia('(min-width: 768px)').matches) {
      this.mobileScroll[this.mobilePane()] = this.workspaceEl()?.nativeElement.scrollTop ?? 0;
    }
  }

  onPaneScroll(pane: 'review' | 'passage') {
    if (this.isSplitLayout() && window.matchMedia('(min-width: 768px)').matches) {
      const element = pane === 'review' ? this.reviewScrollEl() : this.passageScrollEl();
      this.splitScroll[pane] = element?.nativeElement.scrollTop ?? 0;
    }
  }

  private rememberScroll() {
    if (this.isSplitLayout()) {
      this.splitScroll.passage = this.passageScrollEl()?.nativeElement.scrollTop ?? 0;
      this.splitScroll.review = this.reviewScrollEl()?.nativeElement.scrollTop ?? 0;
    } else {
      this.mobileScroll[this.mobilePane()] = this.workspaceEl()?.nativeElement.scrollTop ?? 0;
    }
  }

  private restoreScroll() {
    requestAnimationFrame(() => {
      if (this.destroy.destroyed) return;
      if (this.isSplitLayout()) {
        this.workspaceEl()?.nativeElement.scrollTo({ top: 0, behavior: 'auto' });
        this.passageScrollEl()?.nativeElement.scrollTo({
          top: this.splitScroll.passage,
          behavior: 'auto',
        });
        this.reviewScrollEl()?.nativeElement.scrollTo({
          top: this.splitScroll.review,
          behavior: 'auto',
        });
      } else {
        this.workspaceEl()?.nativeElement.scrollTo({
          top: this.mobileScroll[this.mobilePane()],
          behavior: 'auto',
        });
      }
    });
  }

  private scrollBehavior(): ScrollBehavior {
    if (typeof window === 'undefined') return 'auto';
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
  }

  /**
   * Scrolls ONLY the passage pane container to the target paragraph so the right question pane
   * never loses its scroll position. On mobile, switches to the Passage tab cleanly first.
   */
  private focusParagraphInPassage(paragraphId: string) {
    if (!this.isSplitLayout()) this.switchMobilePane('passage');
    requestAnimationFrame(() => {
      if (this.destroy.destroyed) return;
      const target = document.getElementById(`paragraph-${paragraphId}`);
      if (!target) return;
      const container = this.passageScrollEl()?.nativeElement;
      if (container && container.scrollHeight > container.clientHeight + 2) {
        const containerRect = container.getBoundingClientRect();
        const targetRect = target.getBoundingClientRect();
        const nextTop = Math.max(
          0,
          container.scrollTop + (targetRect.top - containerRect.top) - 20,
        );
        container.scrollTo({ top: nextTop, behavior: this.scrollBehavior() });
      } else {
        const workspace = this.workspaceEl()?.nativeElement;
        const headerHeight =
          target.closest('.review-pane')?.querySelector('header')?.getBoundingClientRect().height ??
          0;
        if (workspace) {
          workspace.scrollTo({
            top: Math.max(
              0,
              workspace.scrollTop +
                target.getBoundingClientRect().top -
                workspace.getBoundingClientRect().top -
                headerHeight -
                16,
            ),
            behavior: this.scrollBehavior(),
          });
        }
      }
      target.focus({ preventScroll: true });
    });
  }

  private scrollReviewToTop() {
    requestAnimationFrame(() => {
      if (this.destroy.destroyed) return;
      const container = this.reviewScrollEl()?.nativeElement;
      if (!container) return;
      if (this.isSplitLayout()) {
        container.scrollTo({ top: 0, behavior: 'auto' });
      } else {
        // Mobile content has no nested scrollbar: move the workspace instead.
        const workspace = this.workspaceEl()?.nativeElement;
        if (workspace) {
          workspace.scrollTo({
            top: Math.max(
              0,
              workspace.scrollTop +
                container.getBoundingClientRect().top -
                workspace.getBoundingClientRect().top -
                16,
            ),
            behavior: 'auto',
          });
        }
      }
    });
  }

  private scrollReviewCardIntoView(slotId: string) {
    requestAnimationFrame(() => {
      if (this.destroy.destroyed) return;
      const card = document.getElementById(`review-card-${slotId}`);
      const container = this.reviewScrollEl()?.nativeElement;
      if (!card) return;
      if (container && container.scrollHeight > container.clientHeight + 2) {
        const containerRect = container.getBoundingClientRect();
        const cardRect = card.getBoundingClientRect();
        const nextTop = Math.max(0, container.scrollTop + (cardRect.top - containerRect.top) - 16);
        container.scrollTo({ top: nextTop, behavior: this.scrollBehavior() });
      } else {
        card.scrollIntoView({ block: 'start', behavior: this.scrollBehavior() });
      }
    });
  }
}
