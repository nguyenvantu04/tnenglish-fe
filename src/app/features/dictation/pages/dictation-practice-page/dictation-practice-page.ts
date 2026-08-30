import {
	ChangeDetectionStrategy,
	Component,
	computed,
	effect,
	ElementRef,
	inject,
	signal,
	ViewChild,
} from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { Title } from '@angular/platform-browser';

import { HomeSidebarComponent } from '../../../home/components/home-sidebar/home-sidebar';
import { DictationService } from '../../services/dictation.service';
import { DictationLessonResponse, DictationSentenceResponse } from '../../dto/dictation-lesson.dto';
import { YoutubePlayerComponent } from '../../components/youtube-player/youtube-player';
import { DictationSubmitResponse } from '../../dto/dictation-submit.dto';

@Component({
	selector: 'app-dictation-practice-page',
	standalone: true,
	imports: [
		CommonModule,
		FormsModule,
		HomeSidebarComponent,
		RouterLink,
		TranslocoDirective,
		YoutubePlayerComponent,
	],
	templateUrl: './dictation-practice-page.html',
	styleUrl: './dictation-practice-page.css',
	changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DictationPracticePageComponent {
	private readonly route = inject(ActivatedRoute);
	private readonly router = inject(Router);
	private readonly dictationService = inject(DictationService);
	private readonly title = inject(Title);
	private readonly transloco = inject(TranslocoService);

	@ViewChild(YoutubePlayerComponent) youtubePlayer?: YoutubePlayerComponent;
	@ViewChild('answerInput') answerInput?: ElementRef<HTMLInputElement>;

	readonly drawerOpen = signal(false);

	readonly lesson = signal<DictationLessonResponse | null>(null);
	readonly sentences = signal<DictationSentenceResponse[]>([]);
	readonly currentIndex = signal(0);
	readonly isLoading = signal(true);
	readonly error = signal<string | null>(null);

	// Live dictation state
	readonly userTyped = signal('');
	readonly submitResult = signal<DictationSubmitResponse | null>(null);
	readonly isSubmitting = signal(false);

	// For YouTube
	readonly videoId = computed(() => {
		const url = this.lesson()?.youtubeUrl;
		if (!url) return '';
		if (/^[a-zA-Z0-9_-]{11}$/.test(url)) return url;
		const regExp = /(?:youtube\.com\/(?:[^\/]+\/.+\/|(?:v|e(?:mbed)?)\/|.*[?&]v=)|youtu\.be\/)([^"&?\/\s]{11})/i;
		const match = url.match(regExp);
		return match ? match[1] : '';
	});

	readonly currentSentence = computed(() => {
		const list = this.sentences();
		const idx = this.currentIndex();
		return list[idx] ?? null;
	});

	readonly currentTranscript = computed(() => {
		const s = this.currentSentence();
		return s?.transcript || '';
	});

	// Backend hides transcript before first submit. After submit, use response transcript
	// immediately so the user can review feedback without reloading/resetting the page.
	readonly effectiveTranscript = computed(() => {
		const transcript = this.currentTranscript().trim();
		if (transcript) return transcript;
		return this.submitResult()?.correctTranscript?.trim() || '';
	});

	readonly normalizedTranscriptLength = computed(() => this.normalize(this.effectiveTranscript()).length);

	readonly progress = computed(() => {
		const total = this.sentences().length;
		return total > 0 ? `${this.currentIndex() + 1} / ${total}` : '0 / 0';
	});

	readonly isFinished = computed(() => {
		return this.sentences().length > 0 &&
			this.currentIndex() === this.sentences().length - 1 &&
			this.submitResult() !== null;
	});

	// Live matching: longest correct normalized prefix.
	readonly matchedLength = computed(() => {
		const correct = this.normalize(this.effectiveTranscript());
		const typed = this.normalize(this.userTyped());
		let i = 0;
		while (i < correct.length && i < typed.length && correct[i] === typed[i]) {
			i++;
		}
		return i;
	});

	readonly isSentenceComplete = computed(() => {
		const len = this.normalizedTranscriptLength();
		return len > 0 && this.matchedLength() >= len;
	});

	readonly words = computed(() => {
		const text = this.effectiveTranscript().trim();
		if (!text) return [];
		return text.split(/\s+/).map(w => w.replace(/[.,!?;:]$/, ''));
	});

	readonly revealedWordCount = computed(() => {
		let count = 0;
		let pos = 0;
		const matched = this.matchedLength();

		for (const word of this.words()) {
			const w = this.normalize(word);
			if (pos + w.length <= matched) {
				count++;
				pos += w.length + 1;
			} else {
				break;
			}
		}
		return count;
	});

	constructor() {
		const idParam = this.route.snapshot.paramMap.get('id');
		const lessonId = idParam ? Number(idParam) : null;

		if (!lessonId) {
			this.error.set('dictation.invalidLesson');
			this.isLoading.set(false);
			return;
		}

		this.loadLesson(lessonId);

		// Auto play segment when current sentence changes and player is already ready.
		effect(() => {
			const sentence = this.currentSentence();
			const player = this.youtubePlayer;
			if (sentence && player?.isReady()) {
				setTimeout(() => this.youtubePlayer?.playSegment(sentence.startTime, sentence.endTime, this.currentIndex()), 80);
			}
		});
	}

	normalize(str: string): string {
		return (str || '').toLowerCase().replace(/[^a-z0-9\s']/g, '').trim();
	}

	private loadLesson(id: number): void {
		this.isLoading.set(true);
		this.error.set(null);

		this.dictationService.getById(id).subscribe({
			next: (res) => {
				const data = res.data!;
				this.lesson.set(data);
				this.sentences.set(data.sentences ?? []);
				this.currentIndex.set(0);
				this.userTyped.set('');
				this.submitResult.set(null);
				const lessonTitle = this.transloco.translate('dictation.practiceTitle', { title: data.title });
				this.title.setTitle(lessonTitle);
				this.isLoading.set(false);
			},
			error: (err: unknown) => {
				console.error('Failed to load dictation lesson', err);
				this.error.set('dictation.loadError');
				this.isLoading.set(false);
			},
		});
	}

	openDrawer(): void { this.drawerOpen.set(true); }
	closeDrawer(): void { this.drawerOpen.set(false); }

	goToSentence(index: number): void {
		if (index < 0 || index >= this.sentences().length) return;

		this.currentIndex.set(index);
		this.userTyped.set('');
		this.submitResult.set(null);

		const sentence = this.sentences()[index];
		if (sentence && this.youtubePlayer?.isReady()) {
			this.youtubePlayer.playSegment(sentence.startTime, sentence.endTime, index);
		}
		this.focusAnswerInput();
	}

	nextSentence(): void {
		const next = this.currentIndex() + 1;
		if (next < this.sentences().length) {
			this.goToSentence(next);
		}
	}

	onTypingInput(value: string): void {
		this.userTyped.set(value);
	}

	private focusAnswerInput(): void {
		setTimeout(() => {
			const input = this.answerInput?.nativeElement;
			if (!input || input.disabled) return;

			input.focus();
			const cursorPosition = input.value.length;
			input.setSelectionRange(cursorPosition, cursorPosition);
		});
	}

	onAnswerEnter(event: Event): void {
		event.preventDefault();
		if (this.isSubmitting()) return;

		const result = this.submitResult();
		if ((result?.accuracy ?? 0) >= 100) {
			this.nextSentence();
			return;
		}

		if (this.userTyped().trim()) {
			this.submitAnswer();
		}
	}

	hintFirstLetter(): void {
		const correct = this.normalize(this.effectiveTranscript());
		const matched = this.matchedLength();
		if (!correct || matched >= correct.length) return;

		this.userTyped.set(this.userTyped().trimEnd() + correct[matched]);
	}

	hintShowNextWord(): void {
		const correct = this.normalize(this.effectiveTranscript());
		let i = this.matchedLength();
		if (!correct || i >= correct.length) return;

		while (i < correct.length && correct[i] === ' ') i++;
		while (i < correct.length && correct[i] !== ' ') i++;

		this.userTyped.set(correct.substring(0, i).trim());
	}

	submitAnswer(): void {
		const sentence = this.currentSentence();
		const answer = this.userTyped().trim();
		if (!sentence || !answer || this.isSubmitting()) return;

		this.isSubmitting.set(true);

		this.dictationService.submitSentence(sentence.id, {
			userAnswer: answer,
		}).subscribe({
			next: (res) => {
				const result = res.data!;
				this.submitResult.set(result);
				this.patchCurrentSentenceTranscript(sentence.id, result.correctTranscript);
				this.isSubmitting.set(false);
				this.focusAnswerInput();
			},
			error: (err: unknown) => {
				console.error('Submit failed', err);
				this.isSubmitting.set(false);
				this.focusAnswerInput();
			},
		});
	}

	private patchCurrentSentenceTranscript(sentenceId: number, transcript: string | null | undefined): void {
		const unlocked = transcript?.trim();
		if (!unlocked) return;

		this.sentences.update(list => list.map(sentence =>
			sentence.id === sentenceId ? { ...sentence, transcript: unlocked } : sentence
		));
	}

	onPlayerReady(): void {
		this.replayCurrent();
	}

	replayCurrent(): void {
		const sentence = this.currentSentence();
		if (sentence && this.youtubePlayer?.isReady()) {
			this.youtubePlayer.playSegment(sentence.startTime, sentence.endTime, this.currentIndex());
		}
	}

	replaySentence(index: number, event: Event): void {
		event.stopPropagation();
		if (index < 0 || index >= this.sentences().length) return;

		if (index !== this.currentIndex()) {
			this.goToSentence(index);
			return;
		}

		const s = this.sentences()[index];
		if (this.youtubePlayer?.isReady()) {
			this.youtubePlayer.playSegment(s.startTime, s.endTime, index);
		}
	}

	onWordClick(wordIndex: number): void {
		this.replayCurrent();
		const prefix = this.words().slice(0, wordIndex + 1).join(' ').trim();
		if (prefix) {
			this.userTyped.set(prefix);
		}
	}

	goBackToList(): void {
		this.router.navigate(['/home/dictation']);
	}

	getCharacterSlots(): Array<{ text: string; mask: string; allFilled: boolean }> {
		const normalized = this.normalize(this.effectiveTranscript());
		const matched = this.matchedLength();
		const words = normalized.split(/\s+/).filter(w => w.length > 0);
		let pos = 0;
		return words.map(word => {
			const wordStart = pos;
			pos += word.length;
			const allFilled = pos <= matched;
			pos++; // space between words
			return {
				text: word,
				mask: '•'.repeat(word.length),
				allFilled,
			};
		});
	}

	getWordHints(): Array<{ word: string; revealed: boolean; index: number }> {
		return this.words().map((w, i) => ({
			word: w,
			revealed: i < this.revealedWordCount(),
			index: i,
		}));
	}

	private rawIndexForNormalizedLength(source: string, normalizedLength: number): number {
		if (normalizedLength <= 0) return 0;

		let seen = 0;
		for (let i = 0; i < source.length; i++) {
			const normalized = this.normalizeCharacter(source[i]);
			if (!normalized) continue;

			seen += normalized.length;
			if (seen >= normalizedLength) {
				return i + 1;
			}
		}

		return source.length;
	}

	private normalizeCharacter(char: string): string {
		return char.toLowerCase().replace(/[^a-z0-9\s']/g, '');
	}
}
