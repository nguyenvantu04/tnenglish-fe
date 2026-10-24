import {
	ChangeDetectionStrategy,
	Component,
	DestroyRef,
	HostListener,
	OnInit,
	computed,
	effect,
	inject,
	signal,
	viewChild,
} from '@angular/core';
import { Title } from '@angular/platform-browser';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { CommonModule } from '@angular/common';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { API_CONFIG } from '../../../../core/config/api.config';

import { HomeSidebarComponent } from '../../../home/components/home-sidebar/home-sidebar';
import {
	DictationAudioPlayerComponent,
} from '../../../dictation/components/dictation-audio-player/dictation-audio-player';
import { DictationSentenceResponse } from '../../../dictation/dto/dictation-lesson.dto';
import { WordTiming } from '../../../dictation/dto/dictation-submit.dto';
import { paddedSegmentBounds } from '../../../dictation/utils/segment-padding';
import { ShadowingService } from '../../services/shadowing.service';
import { ShadowingNotificationService } from '../../services/shadowing-notification.service';
import { ShadowingAttempt } from '../../dto/shadowing.dto';
import {
	ShadowingRecorderComponent,
	ShadowingRecording,
} from '../../components/shadowing-recorder/shadowing-recorder';
import { ShadowingScorePanelComponent } from '../../components/shadowing-score-panel/shadowing-score-panel';

/**
 * Trang luyện shadowing: nghe câu gốc → ghi âm → chấm điểm (async qua STOMP) → A/B.
 * Nội dung lấy từ api (transcript HIỆN đầy đủ), bản ghi + điểm từ shadowing-service.
 */
@Component({
	selector: 'app-shadowing-practice-page',
	standalone: true,
	imports: [
		CommonModule,
		HomeSidebarComponent,
		TranslocoDirective,
		DictationAudioPlayerComponent,
		ShadowingRecorderComponent,
		ShadowingScorePanelComponent,
	],
	templateUrl: './shadowing-practice-page.html',
	styleUrl: './shadowing-practice-page.css',
	changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ShadowingPracticePageComponent implements OnInit {
	private readonly route = inject(ActivatedRoute);
	private readonly router = inject(Router);
	private readonly transloco = inject(TranslocoService);
	private readonly title = inject(Title);
	private readonly destroyRef = inject(DestroyRef);
	private readonly shadowingService = inject(ShadowingService);
	private readonly notificationService = inject(ShadowingNotificationService);

	readonly audioPlayer = viewChild(DictationAudioPlayerComponent);
	readonly recorder = viewChild(ShadowingRecorderComponent);

	readonly drawerOpen = signal(false);
	readonly currentLang = signal(this.transloco.getActiveLang());

	readonly lessonTitle = signal<string | null>(null);
	readonly lessonAudioUrl = signal<string | null>(null);
	readonly sentences = signal<readonly DictationSentenceResponse[]>([]);
	readonly currentIndex = signal(0);
	readonly isLoading = signal(true);
	readonly loadError = signal<string | null>(null);

	readonly recording = signal<ShadowingRecording | null>(null);
	readonly isSubmitting = signal(false);
	readonly submitError = signal<string | null>(null);
	readonly currentAttempt = signal<ShadowingAttempt | null>(null);
	readonly history = signal<readonly ShadowingAttempt[]>([]);

	private playbackAudio: HTMLAudioElement | null = null;

	readonly currentSentence = computed<DictationSentenceResponse | null>(
		() => this.sentences()[this.currentIndex()] ?? null,
	);

	readonly progress = computed(() =>
		this.sentences().length === 0
			? 0
			: Math.round(((this.currentIndex() + 1) / this.sentences().length) * 100),
	);

	readonly currentWordTimings = computed<readonly WordTiming[]>(
		() => this.currentSentence()?.wordTimings ?? [],
	);

	readonly canSubmit = computed(
		() => this.recording() !== null && !this.isSubmitting() && this.currentSentence() !== null,
	);

	constructor() {
		this.transloco.langChanges$
			.pipe(takeUntilDestroyed(this.destroyRef))
			.subscribe((lang) => this.currentLang.set(lang));

		effect(() => {
			this.currentLang();
			this.title.setTitle(
				`${this.transloco.translate('shadowing.practiceTitle')} — TN English`,
			);
		});

		// Kết quả chấm đẩy về qua STOMP broker riêng của shadowing-service.
		this.notificationService.notifications$
			.pipe(takeUntilDestroyed(this.destroyRef))
			.subscribe((notification) => this.onScoringNotification(notification));

		this.destroyRef.onDestroy(() => {
			this.notificationService.disconnect();
			this.playbackAudio?.pause();
			this.playbackAudio = null;
		});
	}

	ngOnInit(): void {
		this.notificationService.connect();
		this.loadLesson();
	}

	loadLesson(): void {
		const id = Number(this.route.snapshot.paramMap.get('id'));
		if (!Number.isFinite(id) || id <= 0) {
			this.loadError.set('shadowing.invalidLesson');
			this.isLoading.set(false);
			return;
		}

		this.isLoading.set(true);
		this.loadError.set(null);

		this.shadowingService.getShadowingContent(id).subscribe({
			next: (res) => {
				const lesson = res.data;
				if (!lesson || !lesson.sentences || lesson.sentences.length === 0) {
					this.loadError.set('shadowing.emptyLesson');
					this.isLoading.set(false);
					return;
				}
				this.lessonTitle.set(lesson.title);
				this.lessonAudioUrl.set(lesson.audioUrl);
				this.sentences.set([...lesson.sentences].sort((a, b) => a.orderIndex - b.orderIndex));
				this.isLoading.set(false);
				this.selectSentence(0);
			},
			error: () => {
				this.loadError.set('shadowing.loadError');
				this.isLoading.set(false);
			},
		});
	}

	selectSentence(index: number): void {
		const sentences = this.sentences();
		if (index < 0 || index >= sentences.length) return;
		this.currentIndex.set(index);
		this.recording.set(null);
		this.currentAttempt.set(null);
		this.submitError.set(null);
		this.recorder()?.reset();
		this.loadHistory(sentences[index].id);
	}

	nextSentence(): void {
		if (this.currentIndex() < this.sentences().length - 1) {
			this.selectSentence(this.currentIndex() + 1);
		}
	}

	previousSentence(): void {
		if (this.currentIndex() > 0) {
			this.selectSentence(this.currentIndex() - 1);
		}
	}

	/** Phát câu gốc (có pre-roll/tail như dictation để không cắt âm đầu/cuối). */
	playOriginalSegment(): void {
		const sentence = this.currentSentence();
		const player = this.audioPlayer();
		if (!sentence || !player) return;
		const bounds = paddedSegmentBounds(sentence.startTime, sentence.endTime);
		player.playSegment(bounds.seekFrom, bounds.stopAt, this.currentIndex());
	}

	onWordTimingClick(timing: WordTiming): void {
		const sentence = this.currentSentence();
		const player = this.audioPlayer();
		if (!sentence || !player) return;
		const maxStart = sentence.endTime - 0.05;
		const start = Math.min(Math.max(timing.start - 0.02, sentence.startTime), maxStart);
		const end = Math.min(timing.end + 0.08, sentence.endTime);
		player.playSegment(start, Math.max(end, start + 0.1), this.currentIndex());
	}

	/** URL audio gốc của bài (uploads của api). */
	fullAudioUrl(): string | null {
		const url = this.lessonAudioUrl();
		if (!url) return null;
		if (url.startsWith('http')) return url;
		return `${API_CONFIG.baseUrl}/uploads/${url.replace(/^\/?uploads\//i, '')}`;
	}

	/** Hết câu gốc — nếu vừa có bản ghi chờ, tập trung nút submit. */
	onSegmentEnded(): void {
		// Chỉ giữ nhịp UX; không cần hành động thêm.
	}

	onRecordingReady(recording: ShadowingRecording): void {
		this.recording.set(recording);
	}

	/** Phát lại bản ghi của chính người dùng (A trong so sánh A/B). */
	playRecording(attempt: ShadowingAttempt): void {
		this.playbackAudio?.pause();
		const audio = new Audio(this.shadowingService.recordingUrl(attempt.audioUrl));
		this.playbackAudio = audio;
		void audio.play().catch(() => {
			this.submitError.set('shadowing.playbackError');
		});
	}

	submitAttempt(): void {
		const sentence = this.currentSentence();
		const recording = this.recording();
		if (!sentence || !recording || this.isSubmitting()) return;

		this.isSubmitting.set(true);
		this.submitError.set(null);

		this.shadowingService
			.submitAttempt({
				sentenceId: sentence.id,
				lessonId: Number(this.route.snapshot.paramMap.get('id')),
				blob: recording.blob,
				durationMs: recording.durationMs,
			})
			.pipe(takeUntilDestroyed(this.destroyRef))
			.subscribe({
				next: (res) => {
					this.isSubmitting.set(false);
					this.currentAttempt.set(res.data ?? null);
					if (res.data) {
						this.history.set([res.data, ...this.history()]);
					}
				},
				error: (err) => {
					this.isSubmitting.set(false);
					const code = err?.error?.code;
					this.submitError.set(
						code === 429 ? 'shadowing.dailyLimit' : 'shadowing.submitError',
					);
				},
			});
	}

	deleteAttempt(attempt: ShadowingAttempt): void {
		this.shadowingService
			.deleteAttempt(attempt.id)
			.pipe(takeUntilDestroyed(this.destroyRef))
			.subscribe({
				next: () => {
					this.history.update((list) => list.filter((a) => a.id !== attempt.id));
					if (this.currentAttempt()?.id === attempt.id) {
						this.currentAttempt.set(null);
					}
				},
				error: () => this.submitError.set('shadowing.deleteError'),
			});
	}

	private loadHistory(sentenceId: number): void {
		this.shadowingService
			.getHistory(sentenceId, 10)
			.pipe(takeUntilDestroyed(this.destroyRef))
			.subscribe({
				next: (res) => this.history.set(res.data ?? []),
				error: () => this.history.set([]),
			});
	}

	private onScoringNotification(notification: {
		attemptId: number;
		sentenceId: number;
	}): void {
		const sentence = this.currentSentence();
		if (!sentence || notification.sentenceId !== sentence.id) return;

		this.shadowingService
			.getAttempt(notification.attemptId)
			.pipe(takeUntilDestroyed(this.destroyRef))
			.subscribe({
				next: (res) => {
					if (!res.data) return;
					const attempt = res.data;
					this.currentAttempt.set(attempt);
					this.history.update((list) => {
						const rest = list.filter((a) => a.id !== attempt.id);
						return [attempt, ...rest];
					});
				},
				error: () => {
					/* Fallback: F5 vẫn thấy kết quả qua REST history. */
				},
			});
	}

	@HostListener('window:keydown', ['$event'])
	onKeydown(event: KeyboardEvent): void {
		const target = event.target as HTMLElement | null;
		if (target && ['BUTTON', 'INPUT', 'TEXTAREA', 'A', 'SELECT'].includes(target.tagName)) {
			return;
		}
		if (event.code === 'Space') {
			event.preventDefault();
			this.playOriginalSegment();
		} else if (event.key.toLowerCase() === 'r') {
			event.preventDefault();
			if (this.recorder()?.isRecording()) {
				this.recorder()?.stop();
			} else {
				void this.recorder()?.start();
			}
		} else if (event.key === 'ArrowRight') {
			this.nextSentence();
		} else if (event.key === 'ArrowLeft') {
			this.previousSentence();
		}
	}

	openDrawer(): void {
		this.drawerOpen.set(true);
	}

	closeDrawer(): void {
		this.drawerOpen.set(false);
	}

	goBack(): void {
		this.router.navigate(['/home/shadowing']);
	}
}
