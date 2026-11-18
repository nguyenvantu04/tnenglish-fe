import {
	ChangeDetectionStrategy,
	Component,
	DestroyRef,
	computed,
	inject,
	input,
	output,
	signal,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { TranslocoDirective } from '@jsverse/transloco';
import { pickRecorderMime } from '../../utils/recorder-mime';
import { StrokeIcon } from '../../../../shared/components/stroke-icon/stroke-icon';

export interface ShadowingRecording {
	blob: Blob;
	mimeType: string;
	durationMs: number;
}

type RecorderState = 'idle' | 'recording' | 'recorded' | 'denied' | 'error';

/**
 * Ghi âm mic cho shadowing bằng Web API native (không thêm thư viện):
 * getUserMedia + MediaRecorder (mime detect theo trình duyệt) + AudioContext
 * AnalyserNode vẽ level meter thời gian thực. Dọn track/AudioContext khi destroy.
 */
@Component({
	selector: 'app-shadowing-recorder',
	standalone: true,
	imports: [StrokeIcon, CommonModule, TranslocoDirective],
	templateUrl: './shadowing-recorder.html',
	styleUrl: './shadowing-recorder.css',
	changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ShadowingRecorderComponent {
	private readonly destroyRef = inject(DestroyRef);

	readonly maxDurationSeconds = input<number>(120);
	readonly disabled = input<boolean>(false);

	readonly recordingReady = output<ShadowingRecording>();
	/** Người dùng bấm "Thu lại" — bản ghi cũ phải bị hủy, không cho nộp nhầm. */
	readonly cleared = output<void>();

	readonly state = signal<RecorderState>('idle');
	readonly level = signal(0);
	readonly elapsedMs = signal(0);
	readonly errorMessage = signal<string | null>(null);

	readonly isRecording = computed(() => this.state() === 'recording');
	readonly hasRecording = computed(() => this.state() === 'recorded');

	readonly elapsedSeconds = computed(() => Math.floor(this.elapsedMs() / 1000));
	readonly remainingSeconds = computed(() =>
		Math.max(0, this.maxDurationSeconds() - this.elapsedSeconds()),
	);

	/** 24 cột level meter — chiều cao scale theo mức âm thanh thời gian thực. */
	readonly meterBars: readonly number[] = Array.from({ length: 24 }, (_, i) =>
		0.35 + 0.65 * Math.abs(Math.sin(i * 0.9)),
	);

	/** Chiều cao một cột meter khi đang ghi: bar * mức âm hiện thời (tối thiểu 4%). */
	barHeight(bar: number): number {
		const live = this.level();
		return Math.max(4, Math.round(bar * (0.15 + live * 0.85) * 100));
	}

	private stream: MediaStream | null = null;
	private recorder: MediaRecorder | null = null;
	private chunks: Blob[] = [];
	private mimeType: string | null = null;
	private audioContext: AudioContext | null = null;
	private rafId: number | null = null;
	private startedAt = 0;
	private meterTimer: ReturnType<typeof setInterval> | null = null;

	constructor() {
		this.destroyRef.onDestroy(() => this.cleanup());
	}

	async start(): Promise<void> {
		if (this.disabled() || this.isRecording()) return;

		if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
			this.state.set('error');
			this.errorMessage.set('shadowing.recorder.micError');
			return;
		}

		try {
			this.stream = await navigator.mediaDevices.getUserMedia({
				audio: {
					echoCancellation: true,
					noiseSuppression: true,
					autoGainControl: true,
				},
			});
		} catch {
			this.state.set('denied');
			return;
		}

		this.mimeType =
			typeof MediaRecorder !== 'undefined'
				? pickRecorderMime((m) => MediaRecorder.isTypeSupported(m))
				: null;
		if (!this.mimeType || typeof MediaRecorder === 'undefined') {
			this.state.set('error');
			this.errorMessage.set('shadowing.recorder.micError');
			this.releaseStream();
			return;
		}

		this.chunks = [];
		try {
			this.recorder = new MediaRecorder(this.stream, {
				mimeType: this.mimeType,
				audioBitsPerSecond: 128000,
			});
		} catch {
			this.state.set('error');
			this.errorMessage.set('shadowing.recorder.micError');
			this.releaseStream();
			return;
		}

		this.recorder.ondataavailable = (event: BlobEvent) => {
			if (event.data.size > 0) this.chunks.push(event.data);
		};
		this.recorder.onstop = () => this.finishRecording();

		this.startedAt = performance.now();
		this.elapsedMs.set(0);
		this.errorMessage.set(null);
		this.state.set('recording');
		this.recorder.start(500);
		this.startLevelMeter();
	}

	stop(): void {
		if (!this.isRecording() || !this.recorder) return;
		this.recorder.stop();
	}

	reset(): void {
		if (this.isRecording()) return;
		this.state.set('idle');
		this.elapsedMs.set(0);
		this.level.set(0);
		this.chunks = [];
		this.cleared.emit();
	}

	private finishRecording(): void {
		this.stopLevelMeter();
		this.releaseStream();

		const durationMs = Math.round(performance.now() - this.startedAt);
		const type = this.mimeType?.split(';')[0] || 'audio/webm';
		const blob = new Blob(this.chunks, { type });

		if (blob.size === 0 || durationMs < 400) {
			this.state.set('error');
			this.errorMessage.set('shadowing.recorder.tooShort');
			return;
		}

		this.elapsedMs.set(durationMs);
		this.state.set('recorded');
		this.recordingReady.emit({ blob, mimeType: type, durationMs });
	}

	private startLevelMeter(): void {
		try {
			this.audioContext = new AudioContext();
			const source = this.audioContext.createMediaStreamSource(this.stream!);
			const analyser = this.audioContext.createAnalyser();
			analyser.fftSize = 512;
			source.connect(analyser);
			const data = new Uint8Array(analyser.frequencyBinCount);

			const tick = (): void => {
				if (!this.audioContext) return;
				analyser.getByteTimeDomainData(data);
				let sum = 0;
				for (let i = 0; i < data.length; i++) {
					const v = (data[i] - 128) / 128;
					sum += v * v;
				}
				const rms = Math.sqrt(sum / data.length);
				this.level.set(Math.min(1, rms * 3.5));
				this.rafId = requestAnimationFrame(tick);
			};
			this.rafId = requestAnimationFrame(tick);
		} catch {
			// Level meter là trang trí — lỗi AudioContext không chặn ghi âm.
		}

		// Đồng hồ đếm giây + auto-stop khi hết thời lượng tối đa.
		this.meterTimer = setInterval(() => {
			const elapsed = Math.round(performance.now() - this.startedAt);
			this.elapsedMs.set(elapsed);
			if (elapsed >= this.maxDurationSeconds() * 1000) {
				this.stop();
			}
		}, 250);
	}

	private stopLevelMeter(): void {
		if (this.rafId != null) {
			cancelAnimationFrame(this.rafId);
			this.rafId = null;
		}
		if (this.meterTimer) {
			clearInterval(this.meterTimer);
			this.meterTimer = null;
		}
		this.level.set(0);
		void this.audioContext?.close().catch(() => {});
		this.audioContext = null;
	}

	private releaseStream(): void {
		this.stream?.getTracks().forEach((track) => track.stop());
		this.stream = null;
	}

	private cleanup(): void {
		this.stopLevelMeter();
		if (this.recorder && this.recorder.state !== 'inactive') {
			try {
				this.recorder.stop();
			} catch {
				// Đã inactive.
			}
		}
		this.releaseStream();
	}
}
