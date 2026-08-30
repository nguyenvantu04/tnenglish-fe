import {
	ChangeDetectionStrategy,
	Component,
	ElementRef,
	ViewChild,
	effect,
	input,
	signal,
} from '@angular/core';
import { CommonModule } from '@angular/common';

@Component({
	selector: 'app-dictation-audio-player',
	standalone: true,
	imports: [CommonModule],
	templateUrl: './dictation-audio-player.html',
	styleUrl: './dictation-audio-player.css',
	changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DictationAudioPlayerComponent {
	readonly src = input.required<string | null>();
	readonly playbackRate = input<number>(1);

	@ViewChild('audioEl') audioEl?: ElementRef<HTMLAudioElement>;

	readonly isPlaying = signal(false);
	readonly currentTime = signal(0);
	readonly duration = signal(0);

	private audio?: HTMLAudioElement;

	constructor() {
		effect(() => {
			const rate = this.playbackRate();
			if (this.audio) {
				this.audio.playbackRate = rate;
			}
		});
	}

	ngAfterViewInit() {
		if (this.audioEl) {
			this.audio = this.audioEl.nativeElement;
			this.audio.playbackRate = this.playbackRate();

			this.audio.addEventListener('timeupdate', () => {
				this.currentTime.set(this.audio!.currentTime);
			});

			this.audio.addEventListener('loadedmetadata', () => {
				this.duration.set(this.audio!.duration || 0);
			});

			this.audio.addEventListener('play', () => this.isPlaying.set(true));
			this.audio.addEventListener('pause', () => this.isPlaying.set(false));
			this.audio.addEventListener('ended', () => this.isPlaying.set(false));
		}
	}

	play(): void {
		this.audio?.play().catch(() => {});
	}

	pause(): void {
		this.audio?.pause();
	}

	toggle(): void {
		if (this.isPlaying()) {
			this.pause();
		} else {
			this.play();
		}
	}

	replay(): void {
		if (this.audio) {
			this.audio.currentTime = 0;
			this.play();
		}
	}

	setPlaybackRate(rate: number): void {
		if (this.audio) {
			this.audio.playbackRate = rate;
		}
	}

	formatTime(seconds: number): string {
		if (!isFinite(seconds)) return '0:00';
		const min = Math.floor(seconds / 60);
		const sec = Math.floor(seconds % 60);
		return `${min}:${sec.toString().padStart(2, '0')}`;
	}
}
