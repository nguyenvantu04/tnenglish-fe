import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, effect, inject, input, output, signal, viewChild } from '@angular/core';
/** Native private MP4 player implementing the existing practice player's segment contract. */
@Component({
  selector: 'app-personal-video-player',
  template: `<video #media [src]="src() || undefined" playsinline preload="metadata" class="block aspect-video w-full rounded-xl bg-[var(--color-premium-dark)]" (loadedmetadata)="loaded()" (play)="started()" (pause)="paused()" (ended)="ended()" (error)="failed()"></video>`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PersonalVideoPlayer {
  readonly src = input<string | null>(null);
  readonly playbackRate = input(1);
  readonly autoLoop = input(false);
  readonly pauseDelay = input(1.5);
  readonly ready = output<void>();
  readonly loadError = output<void>();
  readonly segmentEnded = output<void>();
  readonly isPlayingChange = output<boolean>();
  readonly currentTimeChange = output<number>();
  readonly media = viewChild<ElementRef<HTMLVideoElement>>('media');
  readonly isReady = signal(false);
  readonly isPlaying = signal(false);
  readonly currentTime = signal(0);
  readonly duration = signal(0);
  readonly error = signal(false);
  readonly activeSegment = signal<{ start: number; end: number } | null>(null);
  readonly activeSegmentIndex = signal(0);
  private frame: number | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private requested = false;
  constructor() {
    effect(() => { this.src(); this.pause(); this.isReady.set(false); this.error.set(false); this.currentTime.set(0); this.activeSegment.set(null); });
    effect(() => { const rate = this.playbackRate(); const video = this.media()?.nativeElement; if (video) video.playbackRate = rate; });
    inject(DestroyRef).onDestroy(() => this.pause());
  }
  loaded() { const video = this.media()?.nativeElement; if (!video) return; this.duration.set(Number.isFinite(video.duration) ? video.duration : 0); this.isReady.set(true); this.error.set(false); this.ready.emit(); }
  started() { if (!this.requested) { this.pause(); return; } this.isPlaying.set(true); this.isPlayingChange.emit(true); this.watch(); }
  paused() { this.isPlaying.set(false); this.isPlayingChange.emit(false); if (this.frame !== null) cancelAnimationFrame(this.frame); this.frame = null; }
  failed() { this.pause(); this.isReady.set(false); this.error.set(true); this.loadError.emit(); }
  retryLoad() { this.pause(); this.isReady.set(false); this.error.set(false); this.media()?.nativeElement.load(); }
  playSegment(start: number, end: number, index = 0) { this.pause(); this.activeSegment.set({ start, end }); this.activeSegmentIndex.set(index); this.seekTo(start); this.play(); }
  playFromBeginning(start: number, end: number, index = 0) { this.activeSegment.set({ start, end }); this.activeSegmentIndex.set(index); this.seekTo(0); this.play(); }
  play() { const video = this.media()?.nativeElement; if (!video || !this.isReady()) return; this.clearLoopTimer(); const segment = this.activeSegment(); if (segment && video.currentTime >= segment.end - .05) this.seekTo(segment.start); this.requested = true; void video.play().catch(() => { this.requested = false; this.error.set(true); }); }
  pause() { this.requested = false; this.clearLoopTimer(); this.media()?.nativeElement.pause(); this.paused(); }
  toggle() { if (this.isPlaying()) this.pause(); else this.play(); }
  seekTo(seconds: number) { const video = this.media()?.nativeElement; if (!video) return; video.currentTime = Math.max(0, seconds); this.currentTime.set(video.currentTime); this.currentTimeChange.emit(video.currentTime); }
  setPlaybackRate(rate: number) { const video = this.media()?.nativeElement; if (video) video.playbackRate = rate; }
  clearLoopTimer() { if (this.timer) clearTimeout(this.timer); this.timer = null; }
  ended() { const segment = this.activeSegment(); this.pause(); this.segmentEnded.emit(); if (segment && this.autoLoop()) this.timer = setTimeout(() => this.playSegment(segment.start, segment.end, this.activeSegmentIndex()), Math.max(.5, this.pauseDelay()) * 1000); }
  private watch() { if (this.frame !== null) cancelAnimationFrame(this.frame); const tick = () => { const video = this.media()?.nativeElement; if (!video || !this.requested) return; this.currentTime.set(video.currentTime); this.currentTimeChange.emit(video.currentTime); const segment = this.activeSegment(); if (segment && video.currentTime >= segment.end) { this.ended(); return; } this.frame = requestAnimationFrame(tick); }; this.frame = requestAnimationFrame(tick); }
}
