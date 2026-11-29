import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { TranslocoDirective } from '@jsverse/transloco';
import {
  Paragraph,
  QuestionGroup,
  ReadingAiEvidence,
  ReadingAnswer,
  Slot,
  SlotResult,
} from '../api/reading.models';
import { registerReadingTranslations } from '../reading.i18n';
import { StrokeIcon } from '../../../shared/components/stroke-icon/stroke-icon';
import { ReadingAiExplanation } from './reading-ai-explanation';

export type ReviewStatus = 'correct' | 'incorrect' | 'unanswered';

export interface ReviewQuestionItem {
  number: number;
  group: QuestionGroup;
  slot: Slot;
  result: SlotResult;
  status: ReviewStatus;
}

export interface ReviewEvidenceRequest {
  slotId: string;
  paragraphId: string;
  quote: string;
  triggerId: string;
}

interface ExplanationParts {
  brief: string;
  remainder: string;
  hasMore: boolean;
}

@Component({
  selector: 'app-reading-review-card',
  standalone: true,
  imports: [TranslocoDirective, StrokeIcon, ReadingAiExplanation],
  templateUrl: './reading-review-card.html',
  styleUrl: './reading-review-card.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ReadingReviewCard {
  readonly i18n = registerReadingTranslations();
  private readonly activeLang = toSignal(this.i18n.langChanges$, {
    initialValue: this.i18n.getActiveLang(),
  });
  readonly item = input.required<ReviewQuestionItem>();
  readonly paragraphs = input<Paragraph[]>([]);
  readonly attemptId = input('');
  readonly activeHighlightParagraphId = input('');
  readonly activeHighlightSlotId = input('');
  readonly detailExpanded = input(false);
  readonly showGroupContext = input(true);
  readonly flat = input(false);

  readonly detailToggle = output<string>();
  readonly viewEvidence = output<ReviewEvidenceRequest>();
  readonly aiEvidence = output<ReadingAiEvidence & { triggerId: string; slotId: string }>();

  readonly isNotGiven = computed(() => this.item().result.solution.value === 'NOT_GIVEN');

  readonly showAnswerCompare = computed(
    () => this.item().group.type !== 'SINGLE_CHOICE' || this.item().status === 'unanswered',
  );

  readonly noEvidenceDisplay = computed(() => {
    const reason = (this.item().result.solution.noEvidenceReason ?? '').trim();
    const expl = this.rawExplanation().trim();
    if (reason && reason !== expl && !expl.includes(reason)) {
      return { text: reason, key: '' };
    }
    return {
      text: '',
      key: this.isNotGiven() ? 'reading.reviewNoEvidenceNotGiven' : 'reading.reviewNoEvidence',
    };
  });

  readonly evidenceParagraphIds = computed(() => {
    if (this.isNotGiven()) return [];
    const ids = this.item().result.solution.evidenceParagraphIds ?? [];
    const valid = new Set(this.paragraphs().map((p) => p.id));
    return ids.filter((id) => valid.has(id));
  });

  readonly rawExplanation = computed(() => {
    const key = this.item().result.solution;
    const text =
      this.activeLang() === 'en'
        ? key.explanationEn || key.explanationVi
        : key.explanationVi || key.explanationEn;
    return (text ?? '').trim();
  });

  readonly explanationParts = computed<ExplanationParts>(() =>
    splitExplanation(this.rawExplanation()),
  );

  readonly showViFallback = computed(
    () =>
      this.activeLang() === 'en' &&
      !this.item().result.solution.explanationEn &&
      Boolean(this.item().result.solution.explanationVi),
  );

  readonly instructionText = computed(() => {
    const group = this.item().group;
    return this.activeLang() === 'en'
      ? group.instructionEn || group.instructionVi
      : group.instructionVi;
  });

  readonly userAnswerDisplay = computed(() => {
    this.activeLang();
    return this.formatAnswer(this.item().result.submittedAnswer, this.item().group);
  });

  readonly correctAnswerDisplay = computed(() => {
    this.activeLang();
    const key = this.item().result.solution;
    const group = this.item().group;
    if (key.optionId) return group.options.find((o) => o.id === key.optionId)?.text ?? '';
    if (key.value) return this.i18n.translate(`reading.tf.${key.value}`);
    return key.acceptedAnswers?.join(' / ') ?? '';
  });

  readonly gapParts = computed(() => {
    const group = this.item().group;
    if (group.type !== 'GAP_FILL') return [];
    const parts: ({ text: string } | { slot: Slot })[] = [];
    let cursor = 0;
    const matcher = /\{\{blank:([A-Za-z0-9_-]+)}}/g;
    let match: RegExpExecArray | null;
    while ((match = matcher.exec(group.prompt))) {
      if (match.index > cursor) parts.push({ text: group.prompt.slice(cursor, match.index) });
      const slot = group.slots.find((s) => s.id === match?.[1]);
      if (slot) parts.push({ slot });
      cursor = matcher.lastIndex;
    }
    if (cursor < group.prompt.length) parts.push({ text: group.prompt.slice(cursor) });
    return parts;
  });

  isSlot(part: { text: string } | { slot: Slot }): part is { slot: Slot } {
    return 'slot' in part;
  }

  paragraphLabel(id: string) {
    const index = this.paragraphs().findIndex((p) => p.id === id);
    return index < 0 ? '—' : String.fromCharCode(65 + index);
  }

  optionState(optionId: string): 'correct' | 'wrong' | 'neutral' {
    const { result } = this.item();
    const isCorrectOpt = result.solution.optionId === optionId;
    const isSelectedOpt = result.submittedAnswer.optionId === optionId;
    if (isCorrectOpt) return 'correct';
    if (isSelectedOpt && !result.correct) return 'wrong';
    return 'neutral';
  }

  isEvidenceActive(paragraphId: string) {
    return (
      this.activeHighlightParagraphId() === paragraphId &&
      (!this.activeHighlightSlotId() || this.activeHighlightSlotId() === this.item().slot.id)
    );
  }

  requestEvidence(paragraphId: string) {
    const paragraph = this.paragraphs().find((p) => p.id === paragraphId);
    const quote = paragraph ? extractVerbatimQuote(this.rawExplanation(), paragraph.text) : '';
    this.viewEvidence.emit({
      slotId: this.item().slot.id,
      paragraphId,
      quote,
      triggerId: `review-evidence-${this.item().slot.id}-${paragraphId}`,
    });
  }

  onAiEvidence(event: ReadingAiEvidence & { triggerId: string }) {
    this.aiEvidence.emit({ ...event, slotId: this.item().slot.id });
  }

  private formatAnswer(answer: ReadingAnswer, group: QuestionGroup): string {
    if (answer.optionId) return group.options.find((o) => o.id === answer.optionId)?.text ?? '';
    if (answer.value) return this.i18n.translate(`reading.tf.${answer.value}`);
    return answer.text?.trim() ?? '';
  }
}

/**
 * Splits a multi-sentence or multi-paragraph explanation into a crisp visible summary
 * and an expandable detail section without dropping any text.
 */
function splitExplanation(text: string): ExplanationParts {
  if (!text) return { brief: '', remainder: '', hasMore: false };

  // Prefer splitting right before an explicit citation marker so quotes never split mid-sentence.
  const citationMarker = /\s+(?=(?:Căn cứ|Dẫn chứng|Evidence|Quote)\s*:)/i.exec(text);
  if (citationMarker && citationMarker.index >= 24 && citationMarker.index <= 260) {
    const brief = text.slice(0, citationMarker.index).trim();
    const remainder = text.slice(citationMarker.index).trim();
    if (brief && remainder) {
      return { brief, remainder, hasMore: true };
    }
  }

  const paragraphs = text
    .split(/\n+/)
    .map((p) => p.trim())
    .filter(Boolean);

  if (paragraphs.length > 1) {
    const first = paragraphs[0];
    if (first.length <= 240) {
      return {
        brief: first,
        remainder: paragraphs.slice(1).join('\n\n'),
        hasMore: true,
      };
    }
  }

  if (text.length <= 190) {
    return { brief: text, remainder: '', hasMore: false };
  }

  const sentenceBoundary = /[.!?…](?:["'”’)\]]*)\s+/g;
  let match: RegExpExecArray | null;
  let cutIndex = -1;
  while ((match = sentenceBoundary.exec(text))) {
    const end = match.index + match[0].length;
    if (end >= 60 && end <= 230) {
      cutIndex = end;
      break;
    }
    if (end > 230) {
      if (cutIndex === -1 && end < text.length - 25) cutIndex = end;
      break;
    }
  }

  if (cutIndex > 0 && cutIndex < text.length - 15) {
    return {
      brief: text.slice(0, cutIndex).trim(),
      remainder: text.slice(cutIndex).trim(),
      hasMore: true,
    };
  }

  return { brief: text, remainder: '', hasMore: false };
}

/**
 * Only returns a quote if the explanation explicitly quotes a substring that verbatim exists
 * in the referenced paragraph; never fabricates or guesses text.
 */
function extractVerbatimQuote(explanation: string, paragraphText: string): string {
  if (!explanation || !paragraphText) return '';
  const lowerParagraph = paragraphText.toLowerCase();
  const quotePatterns = [/“([^”]{12,240})”/g, /"([^"]{12,240})"/g, /‘([^’]{12,240})’/g];
  for (const pattern of quotePatterns) {
    let match: RegExpExecArray | null;
    while ((match = pattern.exec(explanation))) {
      const candidate = match[1].trim();
      if (candidate.length >= 12 && lowerParagraph.includes(candidate.toLowerCase())) {
        return candidate;
      }
    }
  }
  return '';
}
