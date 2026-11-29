import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { NgSelectComponent, NgOptionComponent } from '@ng-select/ng-select';
import { TranslocoDirective } from '@jsverse/transloco';
import { DropdownDefaultsDirective } from '../../../shared/directives/dropdown-defaults';
import { StrokeIcon } from '../../../shared/components/stroke-icon/stroke-icon';
import {
  Paragraph,
  QuestionGroup,
  ReadingAnswer,
  Slot,
  SlotResult,
  emptyAnswer,
} from '../api/reading.models';
import { registerReadingTranslations } from '../reading.i18n';
import { ReadingAiExplanation } from './reading-ai-explanation';
import { ReadingAiEvidence } from '../api/reading.models';

@Component({
  selector: 'app-reading-questions',
  standalone: true,
  imports: [
    FormsModule,
    NgSelectComponent,
    NgOptionComponent,
    DropdownDefaultsDirective,
    TranslocoDirective,
    StrokeIcon,
    ReadingAiExplanation,
  ],
  templateUrl: './reading-questions.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ReadingQuestions {
  readonly i18n = registerReadingTranslations();
  readonly groups = input.required<QuestionGroup[]>();
  readonly paragraphs = input<Paragraph[]>([]);
  readonly answers = input<ReadingAnswer[]>([]);
  readonly results = input<SlotResult[]>([]);
  readonly readonly = input(false);
  readonly attemptId = input('');
  readonly aiEvidence = output<ReadingAiEvidence & { triggerId: string }>();
  readonly answerChange = output<{ answer: ReadingAnswer; immediate: boolean }>();
  readonly paragraph = output<string>();
  readonly duplicate = signal('');
  readonly isReview = computed(() => this.results().length > 0);
  answer(slot: Slot, group: QuestionGroup) {
    return this.answers().find((a) => a.slotId === slot.id) ?? emptyAnswer(slot.id, group.type);
  }
  result(slot: Slot) {
    return this.results().find((r) => r.slotId === slot.id);
  }
  number(slot: Slot) {
    return (
      this.groups()
        .flatMap((g) => g.slots)
        .findIndex((s) => s.id === slot.id) + 1
    );
  }
  paragraphLabel(id: string) {
    const index = this.paragraphs().findIndex((p) => p.id === id);
    return index < 0 ? '—' : String.fromCharCode(65 + index);
  }
  headingUse(group: QuestionGroup, slot: Slot, optionId: string) {
    if (group.allowReuse) return 0;
    const used = group.slots.find(
      (s) =>
        s.id !== slot.id &&
        this.answers().some((a) => a.slotId === s.id && a.optionId === optionId),
    );
    return used ? this.number(used) : 0;
  }
  instruction(group: QuestionGroup) {
    return this.i18n.getActiveLang() === 'en'
      ? group.instructionEn || group.instructionVi
      : group.instructionVi;
  }
  change(
    slot: Slot,
    group: QuestionGroup,
    field: 'optionId' | 'value' | 'text',
    value: string | null,
  ) {
    if (this.readonly() || this.isReview()) return;
    if (
      group.type === 'MATCHING_HEADINGS' &&
      !group.allowReuse &&
      value &&
      this.answers().some(
        (a) =>
          a.slotId !== slot.id &&
          group.slots.some((s) => s.id === a.slotId) &&
          a.optionId === value,
      )
    ) {
      this.duplicate.set(slot.id);
      return;
    }
    this.duplicate.set('');
    this.answerChange.emit({
      answer: { ...this.answer(slot, group), [field]: value },
      immediate: field !== 'text',
    });
  }
  flag(slot: Slot, group: QuestionGroup, value: boolean) {
    if (this.readonly() || this.isReview()) return;
    this.answerChange.emit({
      answer: { ...this.answer(slot, group), reviewFlag: value },
      immediate: true,
    });
  }
  clear(slot: Slot, group: QuestionGroup) {
    if (this.readonly() || this.isReview()) return;
    this.duplicate.set('');
    this.answerChange.emit({
      answer: {
        ...emptyAnswer(slot.id, group.type),
        reviewFlag: this.answer(slot, group).reviewFlag,
      },
      immediate: true,
    });
  }
  hasAnswer(slot: Slot, group: QuestionGroup) {
    const answer = this.answer(slot, group);
    return !!(answer.optionId || answer.value || answer.text?.trim());
  }
  displayed(answer: ReadingAnswer, group: QuestionGroup) {
    if (answer.optionId) return group.options.find((o) => o.id === answer.optionId)?.text ?? '';
    if (answer.value) return this.i18n.translate(`reading.tf.${answer.value}`);
    return answer.text ?? '';
  }
  solution(slot: Slot, group: QuestionGroup) {
    const key = this.result(slot)?.solution;
    if (!key) return '';
    if (key.optionId) return group.options.find((o) => o.id === key.optionId)?.text ?? '';
    if (key.value) return this.i18n.translate(`reading.tf.${key.value}`);
    return key.acceptedAnswers?.join(' / ') ?? '';
  }
  explanation(slot: Slot) {
    const key = this.result(slot)?.solution;
    return this.i18n.getActiveLang() === 'en'
      ? key?.explanationEn || key?.explanationVi
      : key?.explanationVi;
  }
  gapParts(group: QuestionGroup): ({ text: string } | { slot: Slot })[] {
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
  }
  isSlot(part: { text: string } | { slot: Slot }): part is { slot: Slot } {
    return 'slot' in part;
  }
}
