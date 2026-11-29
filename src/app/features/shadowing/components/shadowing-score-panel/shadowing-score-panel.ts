import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  input,
  output,
  signal,
} from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import {
  ShadowingAttempt,
  ShadowingWordDetail,
  ShadowingWordPhoneme,
} from '../../dto/shadowing.dto';
import { StrokeIcon } from '../../../../shared/components/stroke-icon/stroke-icon';

export interface GradedWordView {
  word: string;
  status: string;
  accuracyScore: number | null;
  phonemes: readonly ShadowingWordPhoneme[];
}

export type ScoreTone = 'good' | 'mid' | 'low' | 'unknown';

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
  readonly canUpgradeToAzure = input(false);
  readonly replayRequested = output<void>();
  readonly upgradeRequested = output<void>();
  readonly selectedWordIndex = signal<number | null>(null);

  readonly words = computed(() => this.attempt()?.wordDetails?.words ?? []);
  readonly isAzure = computed(() => this.attempt()?.scorer === 'azure');
  readonly pronScore = computed(() => {
    const score = this.attempt()?.wordDetails?.pronScore;
    return score == null ? null : Math.round(score);
  });
  readonly gradedWords = computed<readonly GradedWordView[]>(() =>
    this.isAzure()
      ? this.words()
          .filter((word) => word.status !== 'extra')
          .map((word) => ({
            word: word.word,
            status: word.status,
            accuracyScore: word.accuracyScore ?? null,
            phonemes: word.phonemes ?? [],
          }))
      : gradeReferenceWords(this.referenceText(), this.words()),
  );
  readonly selectedWord = computed<GradedWordView | null>(() => {
    const idx = this.selectedWordIndex();
    if (idx == null) return null;
    return this.gradedWords()[idx] ?? null;
  });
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
    this.isAzure()
      ? this.words().filter((word) => word.status !== 'correct' && word.phonemes?.length)
      : [],
  );
  readonly displayScore = computed(() =>
    this.attempt()?.accuracyScore == null
      ? '—'
      : Math.round(this.attempt()!.accuracyScore!).toString(),
  );
  readonly scoreTone = computed<ScoreTone>(() => toneOf(this.attempt()?.accuracyScore));
  // A word-diff is not a transcript. Never reconstruct what the learner said from reference words.
  readonly spokenText = computed(() => this.attempt()?.transcribedText?.trim() ?? '');
  readonly metrics = computed(() =>
    [
      {
        key: 'shadowing.score.accuracy',
        value: this.attempt()?.accuracyScore,
        tone: toneOf(this.attempt()?.accuracyScore),
      },
      {
        key: 'shadowing.score.fluency',
        value: this.attempt()?.fluencyScore,
        tone: toneOf(this.attempt()?.fluencyScore),
      },
      {
        key: 'shadowing.score.completeness',
        value: this.attempt()?.completenessScore,
        tone: toneOf(this.attempt()?.completenessScore),
      },
      {
        key: 'shadowing.score.prosody',
        value: this.attempt()?.prosodyScore,
        tone: toneOf(this.attempt()?.prosodyScore),
      },
    ].filter((metric) => metric.value != null),
  );

  constructor() {
    effect(() => {
      const attempt = this.attempt();
      const graded = this.gradedWords();
      if (!attempt || attempt.scorer !== 'azure') {
        this.selectedWordIndex.set(null);
        return;
      }
      const firstWeak = graded.findIndex(
        (word) =>
          word.status !== 'correct' && (word.phonemes.length > 0 || word.status === 'missing'),
      );
      this.selectedWordIndex.set(firstWeak >= 0 ? firstWeak : null);
    });
  }

  toggleWordInspector(index: number): void {
    if (!this.isAzure()) return;
    this.selectedWordIndex.update((current) => (current === index ? null : index));
  }

  phonemeTone(score: number | null): ScoreTone {
    return toneOf(score);
  }
}

function toneOf(score: number | null | undefined): ScoreTone {
  return score == null ? 'unknown' : score >= 80 ? 'good' : score >= 60 ? 'mid' : 'low';
}

/** Backend diffs are aligned in reference order; a substitution consumes one reference word.
 * Do not use an unordered bag of correct words: repeated words would be marked at the wrong position.
 */
function gradeReferenceWords(
  referenceText: string | null,
  details: readonly ShadowingWordDetail[],
): GradedWordView[] {
  // Keep the reference's case/apostrophes for reading; alignment still follows backend order.
  const reference = (referenceText ?? '')
    .replace(/[,.?!;:"()\[\]/\\—–-]/g, ' ')
    .replace(/[»>]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter((word) => word.replace(/['’‘]/g, '').length > 0);
  const aligned = details.filter((detail) => detail.status !== 'extra');
  if (!reference.length)
    return aligned.map((detail) => ({
      word: detail.word,
      status: detail.status,
      accuracyScore: detail.accuracyScore ?? null,
      phonemes: detail.phonemes ?? [],
    }));
  return reference.map((word, index) => ({
    word,
    status: aligned[index]?.status ?? 'unknown',
    accuracyScore: aligned[index]?.accuracyScore ?? null,
    phonemes: aligned[index]?.phonemes ?? [],
  }));
}
