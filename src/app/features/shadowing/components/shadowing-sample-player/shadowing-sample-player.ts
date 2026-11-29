import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import { PersonalVideoPlayer } from '../../../personal-media/personal-video-player';
import { YoutubePlayerComponent } from '../../../dictation/components/youtube-player/youtube-player';
import { StrokeIcon } from '../../../../shared/components/stroke-icon/stroke-icon';

/** Sentence-only playback. Independent from Dictation's decorative waveform player. */
@Component({
  selector: 'app-shadowing-sample-player',
  imports: [TranslocoDirective, YoutubePlayerComponent, PersonalVideoPlayer, StrokeIcon],
  templateUrl: './shadowing-sample-player.html',
  styleUrl: './shadowing-sample-player.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ShadowingSamplePlayerComponent {
  /** Decorative bars, not an amplitude analysis; progress and seeking use the actual segment. */
  readonly waveBars = [
    12, 16, 22, 30, 38, 28, 18, 14, 20, 32, 40, 34, 22, 16, 24, 36, 42, 32, 20, 14, 18, 28, 38, 30,
    20, 14, 22, 34, 40, 32, 22, 16, 26, 38, 44, 36, 24, 16, 20, 30, 38, 28, 18, 14, 22, 34, 42, 32,
    20, 14, 18, 28, 36, 28, 18, 14, 20, 30, 38, 30, 22, 16, 12, 10,
  ];
  readonly src = input<string | null>(null);
  readonly videoId = input('');
  readonly videoSrc = input<string | null>(null);
  readonly refreshableSource = input(false);
  readonly sourceRefreshRequested = output<void>();
  readonly nativeVideo = viewChild(PersonalVideoPlayer);
  readonly mode = input<'audio' | 'video'>('audio');
  readonly start = input(0);
  readonly end = input(0);
  readonly sentenceId = input(0);
  readonly sentenceIndex = input(0);
  readonly disabled = input(false);
  readonly playbackStarted = output<void>();
  readonly audioEl = viewChild<ElementRef<HTMLAudioElement>>('audioEl');
  readonly youtube = viewChild(YoutubePlayerComponent);
  readonly playing = signal(false);
  readonly ready = signal(false);
  readonly error = signal(false);
  readonly elapsed = signal(0);
  readonly rate = signal(1);
  readonly loop = signal(false);
  readonly waiting = signal(false);
  readonly span = computed(() => Math.max(0, this.end() - this.start()));
  readonly progress = computed(() =>
    this.span() ? Math.min(100, (this.elapsed() / this.span()) * 100) : 0,
  );
  readonly sourceAvailable = computed(() =>
    this.mode() === 'audio' ? !!this.src() : !!this.videoSrc() || !!this.videoId(),
  );
  private readonly destroyRef = inject(DestroyRef);
  private raf: number | null = null;
  private loopTimer: ReturnType<typeof setTimeout> | null = null;
  private pendingSeek: { target: number; at: number } | null = null;
  private armed = false;
  private videoArmed = false;
  private audioRequested = false;
  private generation = 0;

  constructor() {
    effect(() => {
      this.sentenceId();
      this.start();
      this.end();
      this.mode();
      this.src();
      this.videoId();
      this.videoSrc();
      this.pause();
      this.elapsed.set(0);
      this.error.set(false);
      this.armed = false;
      this.generation++;
      const audio = this.audioEl()?.nativeElement;
      this.ready.set(
        this.mode() === 'audio'
          ? !!audio && audio.readyState >= 1
          : this.videoSrc()
            ? !!this.nativeVideo()?.isReady()
            : !!this.youtube()?.isReady(),
      );
    });
    effect(() => {
      if (this.disabled()) this.pause();
    });
    this.destroyRef.onDestroy(() => this.pause());
  }

  toggle(): void {
    if (this.disabled()) return;
    if (this.playing() || this.waiting()) this.pause();
    else this.playFrom(this.elapsed() >= this.span() - 0.08 ? 0 : this.elapsed());
  }

  replay(): void {
    this.playFrom(0);
  }

  playFrom(offset: number): void {
    if (this.disabled() || !this.ready() || !this.span()) return;
    this.pause();
    this.error.set(false);
    this.playbackStarted.emit();
    const relative = Math.max(0, Math.min(offset, Math.max(0, this.span() - 0.08)));
    this.elapsed.set(relative);
    const target = this.start() + relative;
    if (this.mode() === 'video') {
      this.videoArmed = true;
      if (this.videoSrc())
        this.nativeVideo()?.playSegment(target, this.end(), this.sentenceIndex());
      else this.youtube()?.playSegment(target, this.end(), this.sentenceIndex());
      return;
    }
    const audio = this.audioEl()?.nativeElement;
    if (!audio) return;
    const generation = this.generation;
    try {
      audio.currentTime = target;
      audio.playbackRate = this.rate();
      this.pendingSeek = { target, at: performance.now() };
      this.armed = true;
      this.audioRequested = true;
      void audio
        .play()
        .then(() => {
          if (generation === this.generation && this.disabled()) this.pause();
        })
        .catch(() => {
          if (generation !== this.generation) return;
          this.pause();
          this.error.set(true);
        });
    } catch {
      this.error.set(true);
    }
  }

  pause(): void {
    this.generation++;
    this.videoArmed = false;
    this.audioRequested = false;
    this.armed = false;
    this.pendingSeek = null;
    this.clearLoop();
    this.stopWatcher();
    this.audioEl()?.nativeElement.pause();
    this.nativeVideo()?.pause();
    const youtube = this.youtube();
    // A newly mounted iframe has no pauseVideo method until the YouTube API is ready.
    if (youtube?.isReady()) youtube.pause();
    this.playing.set(false);
  }

  onAudioPlay(): void {
    if (this.disabled() || !this.audioRequested) {
      this.pause();
      return;
    }
    this.playing.set(true);
    this.watch();
  }

  onAudioPause(): void {
    this.playing.set(false);
    this.stopWatcher();
  }
  onAudioReady(): void {
    this.ready.set(true);
    this.error.set(false);
  }
  onVideoReady(): void {
    this.ready.set(true);
    this.error.set(false);
  }
  onVideoTime(time: number): void {
    if (!this.videoArmed || !Number.isFinite(time)) return;
    this.elapsed.set(Math.max(0, Math.min(this.span(), time - this.start())));
  }
  onVideoPlaying(playing: boolean): void {
    if (playing && (this.disabled() || !this.videoArmed)) {
      this.pause();
      return;
    }
    if (playing) this.playbackStarted.emit();
    this.playing.set(playing);
  }
  onAudioTime(): void {
    const audio = this.audioEl()?.nativeElement;
    if (audio && this.armed)
      this.elapsed.set(Math.max(0, Math.min(this.span(), audio.currentTime - this.start())));
  }
  onError(): void {
    this.pause();
    this.error.set(true);
    this.ready.set(false);
  }
  retry(): void {
    if (this.disabled()) return;
    this.pause();
    if (this.refreshableSource()) {
      this.sourceRefreshRequested.emit();
      return;
    }
    this.error.set(false);
    this.ready.set(false);
    if (this.mode() === 'video') {
      if (this.videoSrc()) this.nativeVideo()?.retryLoad();
      else this.youtube()?.retryLoad();
    } else this.audioEl()?.nativeElement.load();
  }

  seek(event: Event): void {
    const offset = Number((event.target as HTMLInputElement).value);
    if (!Number.isFinite(offset) || this.disabled() || !this.ready()) return;
    const resume = this.playing();
    this.pause();
    const relative = Math.max(0, Math.min(offset, Math.max(0, this.span() - 0.08)));
    this.elapsed.set(relative);
    if (resume) this.playFrom(relative);
    // A paused seek only changes the next starting position; never plays audio unexpectedly.
  }

  cycleRate(): void {
    const rates = [0.5, 0.75, 1, 1.25, 1.5];
    this.rate.set(rates[(rates.indexOf(this.rate()) + 1) % rates.length]);
    const audio = this.audioEl()?.nativeElement;
    if (audio) audio.playbackRate = this.rate();
    this.youtube()?.setPlaybackRate(this.rate());
    this.nativeVideo()?.setPlaybackRate(this.rate());
  }

  toggleLoop(): void {
    this.loop.update((value) => !value);
    if (!this.loop()) this.clearLoop();
  }

  ended(): void {
    if (this.mode() === 'audio' ? !this.armed : !this.videoArmed) return;
    this.armed = false;
    this.pause();
    this.elapsed.set(this.span());
    if (this.loop() && !this.disabled()) {
      this.waiting.set(true);
      this.loopTimer = setTimeout(() => {
        this.waiting.set(false);
        this.playFrom(0);
      }, 1500);
    }
  }

  formatTime(value: number): string {
    const seconds = Math.max(0, Math.floor(Number.isFinite(value) ? value : 0));
    return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
  }

  private watch(): void {
    this.stopWatcher();
    const tick = (): void => {
      const audio = this.audioEl()?.nativeElement;
      if (!audio || !this.armed || audio.paused) return;
      const pending = this.pendingSeek;
      if (
        pending &&
        Math.abs(audio.currentTime - pending.target) > 0.2 &&
        performance.now() - pending.at < 1000
      ) {
        this.raf = requestAnimationFrame(tick);
        return;
      }
      this.pendingSeek = null;
      this.onAudioTime();
      if (audio.currentTime >= this.end()) {
        this.ended();
        return;
      }
      this.raf = requestAnimationFrame(tick);
    };
    this.raf = requestAnimationFrame(tick);
  }

  private stopWatcher(): void {
    if (this.raf != null) cancelAnimationFrame(this.raf);
    this.raf = null;
  }
  private clearLoop(): void {
    if (this.loopTimer) clearTimeout(this.loopTimer);
    this.loopTimer = null;
    this.waiting.set(false);
  }
}
