import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  ElementRef,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import {
  Paragraph,
  QuestionGroup,
  ReadingAnswer,
  ReadingMetadata,
  SlotResult,
} from '../api/reading.models';
import { ReadingPassage } from './reading-passage';
import { ReadingQuestions } from './reading-questions';
import { StrokeIcon } from '../../../shared/components/stroke-icon/stroke-icon';
import { registerReadingTranslations } from '../reading.i18n';

/** No attempt store, clock, persistence or AI: the caller owns all side effects. */
@Component({
  selector: 'app-reading-exercise-layout',
  standalone: true,
  imports: [TranslocoDirective, ReadingPassage, ReadingQuestions, StrokeIcon],
  templateUrl: './reading-exercise-layout.html',
  styleUrls: [
    '../pages/reading-workspace.css',
    '../pages/reading-practice-page.css',
    './reading-exercise-layout.css',
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ReadingExerciseLayout {
  readonly i18n = registerReadingTranslations();
  readonly metadata = input.required<ReadingMetadata>();
  readonly paragraphs = input.required<Paragraph[]>();
  readonly groups = input.required<QuestionGroup[]>();
  readonly answers = input<ReadingAnswer[]>([]);
  readonly results = input<SlotResult[]>([]);
  readonly sourceRef = input('');
  readonly pointerCapture = input(false);
  readonly readonly = input(false);
  readonly answerChange = output<{ answer: ReadingAnswer; immediate: boolean }>();
  readonly slots = computed(() => this.groups().flatMap((g) => g.slots));
  readonly answeredCount = computed(() => this.slots().filter((s) => this.answered(s.id)).length);
  readonly progress = computed(() =>
    this.slots().length ? Math.round((100 * this.answeredCount()) / this.slots().length) : 0,
  );
  readonly activePanel = signal<'passage' | 'questions'>('passage');
  readonly currentQuestion = signal('');
  readonly highlight = signal('');
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly changeDetector = inject(ChangeDetectorRef);

  answered(id: string) {
    const answer = this.answers().find((a) => a.slotId === id);
    return !!(answer?.optionId || answer?.value || answer?.text?.trim());
  }
  flagged(id: string) {
    return !!this.answers().find((a) => a.slotId === id)?.reviewFlag;
  }
  private showPanel(panel: 'passage' | 'questions') {
    this.activePanel.set(panel);
    this.changeDetector.detectChanges();
  }
  private focus(id: string, scroll = false) {
    const element = Array.from(this.host.nativeElement.querySelectorAll<HTMLElement>('[id]')).find(
      (e) => e.id === id,
    );
    if (scroll) element?.scrollIntoView({ block: 'nearest' });
    element?.focus({ preventScroll: true });
  }
  question(id: string) {
    this.showPanel('questions');
    this.currentQuestion.set(id);
    const input = Array.from(this.host.nativeElement.querySelectorAll<HTMLElement>('[id]')).find(
      (e) => e.id === `answer-${id}`,
    );
    this.focus(input ? `answer-${id}` : `question-${id}`, true);
  }
  jump(id: string) {
    this.showPanel('passage');
    this.highlight.set(id);
    this.focus(`paragraph-${id}`, true);
  }
  questions() {
    this.showPanel('questions');
    this.focus('reading-questions');
  }
  passage() {
    this.showPanel('passage');
    this.focus('reading-passage');
  }
}
