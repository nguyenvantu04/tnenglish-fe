import {
	AfterViewInit,
	ChangeDetectionStrategy,
	Component,
	ElementRef,
	OnDestroy,
	ViewChild,
	computed,
	effect,
	input,
	output,
	signal,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { TranslocoDirective } from '@jsverse/transloco';

/**
 * HTML5 Audio player dùng cho chế độ "Audio" của chép chính tả.
 *
 * Vì dùng thẻ <audio> native nên độ trễ khi dừng gần như bằng 0 (không phải qua
 * postMessage như YouTube IFrame API). Nhờ vậy có thể phát trọn vẹn tới đúng
 * endTime của câu mà không nuốt mất âm cuối.
 *
 * API công khai được thiết kế song song với {@link YoutubePlayerComponent} để
 * trang practice có thể điều khiển player đang hoạt động mà không cần phân nhánh.
 */
@Component({
	selector: 'app-dictation-audio-player',
	standalone: true,
	imports: [CommonModule, TranslocoDirective],
	templateUrl: './dictation-audio-player.html',
	styleUrl: './dictation-audio-player.css',
	changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DictationAudioPlayerComponent implements AfterViewInit, OnDestroy {
	// Inputs
	readonly src = input.required<string | null>();
	readonly playbackRate = input<number>(1);
	readonly autoLoop = input<boolean>(false);
	readonly pauseDelay = input<number>(1.5);
	readonly maxLoops = input<number>(0);
	readonly showControls = input<boolean>(true);
	/**
	 * Dịch sớm bao nhiêu giây so với mốc bắt đầu câu khi phát.
	 * Bù lệch trễ của auto-caption YouTube (0.2–0.6 s) để không cắt mất âm đầu.
	 */
	/**
	 * Dừng muộn bao nhiêu giây so với mốc kết thúc câu khi phát.
	 * Bù việc cửa sổ cue kết thúc sớm hơn lời nói để không nuốt mất âm cuối.
	 */
	/** Khoang trong toi cau TRUOC (giay) - dung de co khoang noi, tranh lan cau ke. */
	/** Khoang trong toi cau SAU (giay) - dung de co khoang noi, tranh lan cau ke. */

	// Outputs
	readonly ready = output<void>();
	readonly segmentEnded = output<void>();
	readonly isPlayingChange = output<boolean>();
	readonly currentTimeChange = output<number>();

	// Signals
	readonly isReady = signal(false);
	readonly isPlaying = signal(false);
	readonly currentTime = signal(0);
	readonly duration = signal(0);
	readonly activeSegment = signal<{ start: number; end: number } | null>(null);
	readonly activeSegmentIndex = signal(0);
	readonly isWaitingForLoop = signal(false);
	readonly countdownRemaining = signal(0);

	/** Tiến độ (0-100) trong phạm vi câu đang phát. */
	readonly segmentProgress = computed(() => {
		const segment = this.activeSegment();
		if (!segment || segment.end <= segment.start) return 0;
		const progress = ((this.currentTime() - segment.start) / (segment.end - segment.start)) * 100;
		return Math.max(0, Math.min(100, progress));
	});

	/** Thanh sóng âm trang trí (deterministic) — tô sáng theo tiến độ câu. */
	readonly waveformBars: readonly number[] = Array.from({ length: 48 }, (_, i) => {
		const wave = Math.abs(Math.sin(i * 0.62) * Math.cos(i * 0.27 + 0.4));
		return Math.round(22 + wave * 78);
	});

	readonly activeBarCount = computed(() =>
		Math.round((this.segmentProgress() / 100) * this.waveformBars.length),
	);

	readonly speedOptions: readonly number[] = [0.75, 1, 1.25, 1.5];

	@ViewChild('audioEl') audioEl?: ElementRef<HTMLAudioElement>;

	private audio?: HTMLAudioElement;
	private rafId: number | null = null;
	private countdownTimer: ReturnType<typeof setInterval> | null = null;
	private activeEndTime: number | null = null;
	/** #1: seek đang chờ hạ cánh — chặn arm trên thời gian CŨ. */
	private pendingSeek: { target: number; at: number } | null = null;
	private hasEnteredSegment = false;
	/** Mốc bắt đầu phát thực tế sau khi nới pre-roll (dùng để "arm" cờ theo dõi). */
	private playFromTime = 0;
	private loopIteration = 1;

	constructor() {
		// Đồng bộ tốc độ phát khi input thay đổi.
		effect(() => {
			const rate = this.playbackRate();
			if (this.audio) {
				this.audio.playbackRate = rate;
			}
		});

		// Đổi nguồn audio: reset trạng thái để chờ metadata mới.
		effect(() => {
			const src = this.src();
			if (!this.audio) return;
			this.resetForNewSource();
			if (src) {
				this.audio.load();
			}
		});
	}

	ngAfterViewInit(): void {
		this.audio = this.audioEl?.nativeElement;
		if (!this.audio) return;

		this.audio.playbackRate = this.playbackRate();

		this.audio.addEventListener('loadedmetadata', () => this.onLoadedMetadata());
		this.audio.addEventListener('durationchange', () => this.onLoadedMetadata());

		// timeupdate chỉ cập nhật khi rAF không chạy (rAF mượt hơn khi theo dõi câu).
		this.audio.addEventListener('timeupdate', () => {
			if (!this.rafId && this.audio) {
				this.currentTime.set(this.audio.currentTime);
			}
		});

		this.audio.addEventListener('play', () => {
			this.isPlaying.set(true);
			this.isPlayingChange.emit(true);
			if (this.isWaitingForLoop()) {
				return;
			}
			if (this.activeEndTime != null) {
				this.startTimeWatcher();
				return;
			}
			// B1: sau khi một câu phát XONG, activeEndTime đã bị xoá. Nếu người học bấm play
			// (Space khi focus ở body, hoặc bất kỳ play() nào) mà KHÔNG arm lại thì audio chạy
			// tới HẾT FILE mà không có watcher — đúng lỗi "chạy hết file, không dừng".
			if (this.activeSegment()) {
				this.replayCurrentSegment();
			}
		});

		this.audio.addEventListener('pause', () => {
			this.isPlaying.set(false);
			this.isPlayingChange.emit(false);
			this.stopTimeWatcher();
		});

		this.audio.addEventListener('ended', () => {
			this.isPlaying.set(false);
			this.isPlayingChange.emit(false);
			// F2: file hết TRƯỚC khi chạm activeEndTime (tail 0.40s có thể vượt quá độ dài media)
			// — vẫn phải coi là HẾT CÂU, nếu không segmentEnded/auto-loop không bao giờ chạy.
			if (this.activeEndTime != null) {
				this.onSegmentReachedEnd();
				return;
			}
			this.stopTimeWatcher();
		});

		// Nguồn có thể đã load sẵn từ cache trước khi listener gắn.
		if (this.audio.readyState >= 1) {
			this.onLoadedMetadata();
		}
	}

	ngOnDestroy(): void {
		this.cleanup();
	}

	private onLoadedMetadata(): void {
		if (!this.audio) return;
		const d = this.audio.duration;
		this.duration.set(Number.isFinite(d) ? d : 0);
		if (!this.isReady()) {
			this.isReady.set(true);
			this.ready.emit();
		}
	}

	private resetForNewSource(): void {
		this.stopTimeWatcher();
		this.clearLoopTimer();
		this.activeEndTime = null;
		this.activeSegment.set(null);
		this.hasEnteredSegment = false;
		this.pendingSeek = null;
		// #2: nguồn mới chưa seek được ⇒ phải bỏ ready, nếu không player báo ready sớm.
		this.isReady.set(false);
		this.loopIteration = 1;
		this.isPlaying.set(false);
		this.duration.set(0);
		this.currentTime.set(0);
	}

	private startTimeWatcher(): void {
		this.stopTimeWatcher();

		const loop = (): void => {
			if (!this.audio || this.activeEndTime == null) {
				this.rafId = null;
				return;
			}

			const time = this.audio.currentTime;
			if (Number.isFinite(time)) {
				this.currentTime.set(time);
				this.currentTimeChange.emit(time);
			}

			const segment = this.activeSegment();
			if (!segment) {
				this.rafId = null;
				return;
			}

			// "Arm" cờ sau khi thời gian thực sự đi vào đầu câu (chống race khi vừa seek).
			// `playFromTime` là mốc BẮT ĐẦU CUỐI CÙNG do PAGE tính (đã gồm pre-roll 0.10s,
			// bị co theo khoảng trống thật) — player KHÔNG tự nới thêm.
			// #1: chờ seek THẬT SỰ hạ cánh trước khi arm. `currentTime` setter có thể bị clamp/hoãn,
			// và nếu arm trên thời gian CŨ thì câu có thể dừng ngay lập tức (không nghe được gì).
			if (this.pendingSeek) {
				const arrived = Math.abs(time - this.pendingSeek.target) <= 0.20;
				const elapsed = performance.now() - this.pendingSeek.at;
				if (!arrived && elapsed < 800) {
					this.rafId = requestAnimationFrame(loop);
					return;
				}
				this.pendingSeek = null;
			}

			if (!this.hasEnteredSegment) {
				// F3: arm chỉ khi thời gian NẰM TRONG câu (chưa qua mốc dừng). Nếu thời gian cũ còn
				// sót ở cuối câu trước (lớn hơn mốc dừng) thì SEEK LẠI về đầu câu thay vì arm rồi
				// dừng ngay lập tức.
				if (time >= this.playFromTime - 0.05 && time < this.activeEndTime) {
					this.hasEnteredSegment = true;
				} else if (time > this.activeEndTime) {
					try {
						this.audio.currentTime = this.playFromTime;
					} catch {
						// Bỏ qua nếu audio chưa sẵn sàng.
					}
					this.pendingSeek = { target: this.playFromTime, at: performance.now() };
					this.rafId = requestAnimationFrame(loop);
					return;
				} else {
					this.rafId = requestAnimationFrame(loop);
					return;
				}
			}

			// Audio native cập nhật currentTime ngay, dừng chính xác tại endTime.
			if (time >= this.activeEndTime) {
				this.onSegmentReachedEnd();
				return;
			}

			this.rafId = requestAnimationFrame(loop);
		};

		this.rafId = requestAnimationFrame(loop);
	}

	private stopTimeWatcher(): void {
		if (this.rafId != null) {
			cancelAnimationFrame(this.rafId);
			this.rafId = null;
		}
	}

	private onSegmentReachedEnd(): void {
		this.hasEnteredSegment = false;
		this.stopTimeWatcher();

		if (this.audio) {
			this.audio.pause();
			if (this.activeEndTime != null && Number.isFinite(this.activeEndTime)) {
				// Neo đúng mốc cuối câu để lần phát kế tiếp bắt đầu sạch, không lệch.
				try {
					this.audio.currentTime = this.activeEndTime;
				} catch {
					// Bỏ qua nếu metadata chưa sẵn sàng.
				}
				this.currentTime.set(this.activeEndTime);
			}
		}

		this.segmentEnded.emit();

		const segment = this.activeSegment();
		if (!segment || !this.autoLoop()) {
			this.activeEndTime = null;
			return;
		}

		const max = this.maxLoops();
		if (max > 0 && this.loopIteration >= max) {
			this.activeEndTime = null;
			return;
		}

		this.startLoopCountdown(segment.start, segment.end);
	}

	private startLoopCountdown(start: number, end: number): void {
		this.clearLoopTimer();
		const delay = Math.max(0.5, this.pauseDelay());
		this.isWaitingForLoop.set(true);
		this.countdownRemaining.set(delay);

		const stepMs = 100;
		let remainingMs = Math.round(delay * 1000);

		this.countdownTimer = setInterval(() => {
			remainingMs -= stepMs;
			if (remainingMs <= 0) {
				this.clearLoopTimer();
				this.loopIteration += 1;

				if (this.audio && this.isReady() && this.activeSegment()) {
					this.activeEndTime = end;
					this.hasEnteredSegment = false;
					try {
						this.audio.currentTime = start;
					} catch {
						// Bỏ qua nếu audio chưa sẵn sàng.
					}
					this.currentTime.set(start);
					// F4: set pendingSeek cho lần seek lại này, nếu không rAF đầu tiên có thể đọc
					// mốc cũ (cuối câu) và dừng ngay ⇒ lặp vô tận không nghe được gì.
					this.pendingSeek = { target: start, at: performance.now() };
					this.play();
					this.startTimeWatcher();
				}
			} else {
				this.countdownRemaining.set(Math.round((remainingMs / 1000) * 10) / 10);
			}
		}, stepMs);
	}

	clearLoopTimer(): void {
		if (this.countdownTimer) {
			clearInterval(this.countdownTimer);
			this.countdownTimer = null;
		}
		this.isWaitingForLoop.set(false);
		this.countdownRemaining.set(0);
	}

	// Public API

	playSegment(start: number, end: number, segmentIndex: number = 0): void {
		if (!this.audio || !this.isReady()) {
			console.warn('Audio player not ready');
			return;
		}

		this.clearLoopTimer();
		const bounds = { seekFrom: Math.max(0, start), stopAt: Math.max(end, start) }; // Page da noi + chan; player KHONG noi them
		this.activeEndTime = bounds.stopAt;
		this.activeSegment.set({ start, end });
		this.activeSegmentIndex.set(segmentIndex);
		this.loopIteration = 1;
		this.hasEnteredSegment = false;
		this.playFromTime = bounds.seekFrom;

		try {
			this.audio.currentTime = bounds.seekFrom;
		} catch {
			// Bỏ qua nếu audio chưa sẵn sàng.
		}
		this.currentTime.set(bounds.seekFrom);
		this.pendingSeek = { target: bounds.seekFrom, at: performance.now() };
		this.play();
		this.startTimeWatcher();
	}

	/**
	 * Phát từ 0s nhưng vẫn bám mốc câu: chỉ khi thời gian phát tự nhiên chạm startTime
	 * thì mới bắt đầu theo dõi và dừng ở endTime. Dùng cho lần mở bài đầu tiên.
	 */
	playFromBeginning(start: number, end: number, segmentIndex: number = 0): void {
		if (!this.audio || !this.isReady()) {
			console.warn('Audio player not ready');
			return;
		}

		this.clearLoopTimer();
		const bounds = { seekFrom: Math.max(0, start), stopAt: Math.max(end, start) }; // Page da noi + chan; player KHONG noi them
		this.activeEndTime = bounds.stopAt;
		this.activeSegment.set({ start, end });
		this.activeSegmentIndex.set(segmentIndex);
		this.loopIteration = 1;
		this.hasEnteredSegment = false;
		this.playFromTime = 0;

		try {
			this.audio.currentTime = 0;
		} catch {
			// Bỏ qua nếu audio chưa sẵn sàng.
		}
		this.currentTime.set(0);
		this.play();
		this.startTimeWatcher();
	}

	play(): void {
		this.audio?.play().catch(() => {});
	}

	pause(): void {
		this.clearLoopTimer();
		this.audio?.pause();
	}

	toggle(): void {
		if (this.isPlaying()) {
			this.pause();
		} else {
			this.play();
		}
	}

	seekTo(seconds: number): void {
		if (!this.audio) return;
		this.clearLoopTimer();
		const seg = this.activeSegment();
		// F5: tua tới/quá mốc dừng của câu ⇒ phát lại câu từ đầu (giống player video),
		// thay vì pause ngay lập tức.
		if (seg && seconds >= seg.end - 0.05) {
			this.playSegment(seg.start, seg.end, this.activeSegmentIndex());
			return;
		}
		this.audio.currentTime = Math.max(0, seconds);
		this.currentTime.set(this.audio.currentTime);
		if (seg) {
			this.activeEndTime = seg.end;
			this.hasEnteredSegment = false;
			this.pendingSeek = { target: this.audio.currentTime, at: performance.now() };
			this.startTimeWatcher();
		}
	}

	setPlaybackRate(rate: number): void {
		if (this.audio) {
			this.audio.playbackRate = Math.max(0.5, Math.min(2, rate));
		}
	}

	replayCurrentSegment(): void {
		const segment = this.activeSegment();
		if (segment) {
			this.playSegment(segment.start, segment.end, this.activeSegmentIndex());
		} else {
			this.play();
		}
	}

	formatTime(seconds: number): string {
		if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
		const min = Math.floor(seconds / 60);
		const sec = Math.floor(seconds % 60);
		return `${min}:${sec.toString().padStart(2, '0')}`;
	}

	private cleanup(): void {
		this.stopTimeWatcher();
		this.clearLoopTimer();
		this.activeEndTime = null;
		if (this.audio) {
			this.audio.pause();
			this.audio = undefined;
		}
	}
}
