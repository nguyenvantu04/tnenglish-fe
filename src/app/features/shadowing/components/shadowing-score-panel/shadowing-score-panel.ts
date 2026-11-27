import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import { ShadowingAttempt, ShadowingWordDetail } from '../../dto/shadowing.dto';
import { StrokeIcon } from '../../../../shared/components/stroke-icon/stroke-icon';

/** Feedback follows the actual scorer, including a server fallback; never invents phoneme advice. */
@Component({
  selector: 'app-shadowing-score-panel',
  imports: [TranslocoDirective, StrokeIcon],
  templateUrl: './shadowing-score-panel.html',
  styleUrl: './shadowing-score-panel.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ShadowingScorePanelComponent {
  readonly attempt = input.required<ShadowingAttempt | null>();
  readonly referenceText = input<string | null>(null);
  readonly replayDisabled = input(false);
  readonly replayRequested = output<void>();
  readonly words = computed(() => this.attempt()?.wordDetails?.words ?? []);
  readonly isAzure = computed(() => this.attempt()?.scorer === 'azure');
  readonly gradedWords = computed(() =>
    this.isAzure()
      ? this.words()
          .filter((word) => word.status !== 'extra')
          .map((word) => ({ word: word.word, status: word.status }))
      : gradeReferenceWords(this.referenceText(), this.words()),
  );
  readonly weakReferenceWords = computed(() =>
    this.gradedWords()
      .filter((word) => word.status !== 'correct' && word.status !== 'unknown')
      .map((word) => word.word),
  );
  readonly correctCount = computed(
    () => this.gradedWords().filter((word) => word.status === 'correct').length,
  );
  readonly hasWordFeedback = computed(() =>
    this.gradedWords().some((word) => word.status !== 'unknown'),
  );
  readonly extraWords = computed(() => this.words().filter((word) => word.status === 'extra'));
  readonly extraText = computed(() =>
    this.extraWords()
      .map((word) => word.word)
      .join(' '),
  );
  readonly weakWords = computed(() =>
    this.words().filter((word) => word.status !== 'correct' && word.phonemes?.length),
  );
  readonly displayScore = computed(() =>
    this.attempt()?.accuracyScore == null
      ? '—'
      : Math.round(this.attempt()!.accuracyScore!).toString(),
  );
  readonly scoreTone = computed(() => {
    const score = this.attempt()?.accuracyScore;
    return score == null ? 'unknown' : score >= 80 ? 'good' : score >= 60 ? 'mid' : 'low';
  });
  readonly spokenText = computed(
    () =>
      this.attempt()?.transcribedText?.trim() ||
      (this.isAzure()
        ? ''
        : this.words()
            .filter((word) => word.status !== 'missing')
            .map((word) => word.word)
            .join(' ')),
  );
  readonly metrics = computed(() =>
    [
      { key: 'shadowing.score.fluency', value: this.attempt()?.fluencyScore },
      { key: 'shadowing.score.completeness', value: this.attempt()?.completenessScore },
      { key: 'shadowing.score.prosody', value: this.attempt()?.prosodyScore },
    ].filter((metric) => metric.value != null),
  );
}

/** Backend diffs are aligned in reference order; a substitution consumes one reference word.
 * Do not use an unordered bag of correct words: repeated words would be marked at the wrong position.
 */
function gradeReferenceWords(
  referenceText: string | null,
  details: readonly ShadowingWordDetail[],
): { word: string; status: string }[] {
  // Keep the reference's case/apostrophes for reading; alignment still follows backend order.
  const reference = (referenceText ?? '')
    .replace(/[,.?!;:"()\[\]/\\—–-]/g, ' ')
    .replace(/[»>]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter((word) => word.replace(/['’‘]/g, '').length > 0);
  const aligned = details.filter((detail) => detail.status !== 'extra');
  if (!reference.length)
    return aligned.map((detail) => ({ word: detail.word, status: detail.status }));
  return reference.map((word, index) => ({ word, status: aligned[index]?.status ?? 'unknown' }));
}
