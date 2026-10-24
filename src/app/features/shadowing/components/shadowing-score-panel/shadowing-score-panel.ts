import {
	ChangeDetectionStrategy,
	Component,
	computed,
	input,
	output,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { TranslocoDirective } from '@jsverse/transloco';
import { ShadowingAttempt, ShadowingWordDetail } from '../../dto/shadowing.dto';
import { wordStatusChipClass, scoreTone } from '../../utils/attempt-status';
import { WordTiming } from '../../../dictation/dto/dictation-submit.dto';

/** Panel kết quả chấm điểm: vòng accuracy + sub-score + word chips + phoneme. */
@Component({
	selector: 'app-shadowing-score-panel',
	standalone: true,
	imports: [CommonModule, TranslocoDirective],
	templateUrl: './shadowing-score-panel.html',
	styleUrl: './shadowing-score-panel.css',
	changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ShadowingScorePanelComponent {
	readonly attempt = input.required<ShadowingAttempt | null>();
	/** Mốc thời gian từng từ của câu gốc — để bấm từ nghe lại. */
	readonly wordTimings = input<readonly WordTiming[]>([]);

	readonly wordClick = output<WordTiming>();

	readonly words = computed<ShadowingWordDetail[]>(() =>
		this.attempt()?.wordDetails?.words ?? [],
	);

	readonly isAzure = computed(() => this.attempt()?.scorer === 'azure');

	readonly subScores = computed(() => {
		const attempt = this.attempt();
		if (!attempt || !this.isAzure()) return [];
		return [
			{ key: 'shadowing.score.fluency', value: attempt.fluencyScore },
			{ key: 'shadowing.score.completeness', value: attempt.completenessScore },
			{ key: 'shadowing.score.prosody', value: attempt.prosodyScore },
		].filter((s): s is { key: string; value: number } => s.value != null);
	});

	/** Những từ chưa chuẩn có phoneme — chỉ hiện khi Azure. */
	readonly weakWords = computed(() =>
		this.words().filter(
			(w) => w.status !== 'correct' && w.phonemes && w.phonemes.length > 0,
		),
	);

	readonly toneClass = computed(() => {
		const score = this.attempt()?.accuracyScore;
		if (score == null) return '';
		return `ring--${scoreTone(score)}`;
	});

	/** Ánh xạ word (đã chuẩn hoá) → mốc thời gian để bấm nghe lại đúng từ. */
	timingForWord(word: string, index: number): WordTiming | null {
		const timings = this.wordTimings();
		if (timings.length === 0) return null;
		const byIndex = timings.find((t) => t.index === index);
		if (byIndex && byIndex.word === word) return byIndex;
		return timings.find((t) => t.word === word) ?? null;
	}

	onWordClick(word: string, index: number): void {
		const timing = this.timingForWord(word, index);
		if (timing) this.wordClick.emit(timing);
	}

	chipClass(status: string): string {
		return wordStatusChipClass(status as ShadowingWordDetail['status']);
	}

	displayScore(score: number | null | undefined): string {
		return score == null ? '—' : Math.round(score).toString();
	}
}
