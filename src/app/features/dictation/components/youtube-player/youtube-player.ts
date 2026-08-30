import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  inject,
  input,
  output,
  signal,
  viewChild,
  computed,
  AfterViewInit,
  OnDestroy,
} from '@angular/core';
import { CommonModule } from '@angular/common';

/**
 * YouTube IFrame Player API wrapper for precise segment playback in dictation practice.
 * Supports auto-pause at endTime, playback rate control, and segment replay.
 * Self-contained with dynamic API script loading.
 */
@Component({
  selector: 'app-youtube-player',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './youtube-player.html',
  styleUrl: './youtube-player.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class YoutubePlayerComponent implements AfterViewInit, OnDestroy {
  ngOnDestroy(): void {
    this.cleanup();
  }
  // Inputs
  readonly videoId = input.required<string>();
  readonly startTime = input<number>(0);
  readonly endTime = input<number>(0);
  readonly playbackRate = input<number>(1);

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
  readonly error = signal<string | null>(null);
  readonly isSegmentActive = computed(() => this.activeSegment() !== null);
  readonly activeSegmentIndex = signal<number>(0);
  readonly totalSegments = signal<number>(5); // Will be set by parent component

  // Private
  private player: any = null; // YT.Player
  private timeWatcher: any = null;
  private activeEndTime: number | null = null;
  readonly activeSegment = signal<{ start: number; end: number } | null>(null);
  private readonly destroyRef = inject(DestroyRef);
  private readonly container = viewChild<ElementRef>('playerContainer');

  private readonly API_URL = 'https://www.youtube.com/iframe_api';

  constructor() {
    this.destroyRef.onDestroy(() => this.cleanup());
  }

  ngAfterViewInit(): void {
    this.loadYouTubeAPI();
  }

  private loadYouTubeAPI(): void {
    // Check if API already loaded
    if ((window as any).YT && (window as any).YT.Player) {
      this.initializePlayer();
      return;
    }

    // Load script if not present
    const existingScript = document.querySelector(`script[src="${this.API_URL}"]`);
    if (existingScript) {
      // Wait for global callback
      this.waitForYouTubeAPI();
      return;
    }

    const script = document.createElement('script');
    script.src = this.API_URL;
    document.body.appendChild(script);

    (window as any).onYouTubeIframeAPIReady = () => {
      this.initializePlayer();
    };
  }

  private waitForYouTubeAPI(): void {
    const checkInterval = setInterval(() => {
      if ((window as any).YT && (window as any).YT.Player) {
        clearInterval(checkInterval);
        this.initializePlayer();
      }
    }, 100);
  }

  private initializePlayer(): void {
    const container = this.container();
    if (!container || !this.videoId()) return;

    this.player = new (window as any).YT.Player(container.nativeElement, {
      videoId: this.extractVideoId(this.videoId()),
      playerVars: {
        autoplay: 0,
        controls: 1,
        rel: 0,
        modestbranding: 1,
      },
      events: {
        onReady: (event: any) => this.onPlayerReady(event),
        onStateChange: (event: any) => this.onPlayerStateChange(event),
        onError: (event: any) => this.onPlayerError(event),
      },
    });
  }

  private extractVideoId(urlOrId: string): string {
    // If it's already a video ID (11 chars, no special chars)
    if (/^[a-zA-Z0-9_-]{11}$/.test(urlOrId)) {
      return urlOrId;
    }

    // Extract from full URL
    const regExp = /(?:youtube\.com\/(?:[^\/]+\/.+\/|(?:v|e(?:mbed)?)\/|.*[?&]v=)|youtu\.be\/)([^"&?\/\s]{11})/i;
    const match = urlOrId.match(regExp);
    return match ? match[1] : urlOrId;
  }

  private onPlayerReady(event: any): void {
    this.isReady.set(true);
    this.duration.set(event.target.getDuration() || 0);
    this.ready.emit();
    this.setPlaybackRate(this.playbackRate());

    // Initial sync if startTime provided
    const start = this.startTime();
    if (start > 0) {
      event.target.seekTo(start, true);
    }

    this.error.set(null);
  }

  private onPlayerStateChange(event: any): void {
    const playing = event.data === (window as any).YT.PlayerState.PLAYING;
    this.isPlaying.set(playing);
    this.isPlayingChange.emit(playing);

    if (playing) {
      this.startTimeWatcher();
    } else {
      this.stopTimeWatcher();
    }
  }

  private onPlayerError(event: any): void {
    const errorMsg = `YouTube error: ${event.data}`;
    this.error.set(errorMsg);
    console.error(errorMsg);
  }

  retryLoad(): void {
    this.error.set(null);
    this.isReady.set(false);
    if (this.player) {
      this.player.destroy();
      this.player = null;
    }
    this.loadYouTubeAPI();
  }

  private startTimeWatcher(): void {
    this.stopTimeWatcher();

    this.timeWatcher = setInterval(() => {
      if (!this.player || !this.activeEndTime) return;

      const time = this.player.getCurrentTime();
      this.currentTime.set(time);
      this.currentTimeChange.emit(time);

      if (this.activeEndTime && time >= this.activeEndTime - 0.3) {
        this.player.pauseVideo();
        this.segmentEnded.emit();
        this.stopTimeWatcher();
        this.activeEndTime = null;
      }
    }, 250);
  }

  private stopTimeWatcher(): void {
    if (this.timeWatcher) {
      clearInterval(this.timeWatcher);
      this.timeWatcher = null;
    }
  }

  // Public API
  playSegment(start: number, end: number, segmentIndex: number = 0): void {
    if (!this.player || !this.isReady()) {
      console.warn('Player not ready');
      return;
    }

    this.activeEndTime = end;
    this.activeSegment.set({ start, end });
    this.activeSegmentIndex.set(segmentIndex);
    this.player.seekTo(start, true);
    this.player.playVideo();
  }

  play(): void {
    this.player?.playVideo();
  }

  pause(): void {
    this.player?.pauseVideo();
  }

  toggle(): void {
    if (this.isPlaying()) {
      this.pause();
    } else {
      this.play();
    }
  }

  seekTo(seconds: number): void {
    this.player?.seekTo(seconds, true);
    this.activeEndTime = null; // Cancel any active segment
  }

  setPlaybackRate(rate: number): void {
    if (this.player && this.isReady()) {
      this.player.setPlaybackRate(Math.max(0.5, Math.min(2, rate))); // YouTube supports 0.25-2.0
    }
  }

  replayCurrentSegment(): void {
    if (this.activeEndTime && this.player) {
      const start = this.player.getCurrentTime() - 5; // replay from 5s before or current position
      this.player.seekTo(Math.max(0, start), true);
      this.player.playVideo();
    } else {
      this.play();
    }
  }

  // Custom control helpers
  getProgressPercentage(): number {
    const duration = this.duration();
    if (duration === 0) return 0;
    return (this.currentTime() / duration) * 100;
  }

  getSegmentProgress(): number {
    const segment = this.activeSegment();
    if (!segment || !this.player) return 0;
    const current = this.currentTime();
    const progress = ((current - segment.start) / (segment.end - segment.start)) * 100;
    return Math.max(0, Math.min(100, progress));
  }

  seekToPosition(event: MouseEvent): void {
    if (!this.player || !this.duration()) return;

    const container = event.currentTarget as HTMLElement;
    const rect = container.getBoundingClientRect();
    const clickX = event.clientX - rect.left;
    const percentage = clickX / rect.width;
    const targetTime = percentage * this.duration();

    this.seekTo(targetTime);
  }

  formatTime(seconds: number): string {
    const min = Math.floor(seconds / 60);
    const sec = Math.floor(seconds % 60);
    return `${min}:${sec.toString().padStart(2, '0')}`;
  }

  previousSegment(): void {
    // Emit event for parent to handle segment navigation
    // This is a placeholder - actual implementation in dictation-practice-page
    const currentIdx = this.activeSegmentIndex();
    if (currentIdx > 0) {
      // Parent will call playSegment with previous segment data
    }
  }

  nextSegment(): void {
    // Emit event for parent to handle segment navigation
    const currentIdx = this.activeSegmentIndex();
    if (currentIdx < this.totalSegments() - 1) {
      // Parent will call playSegment with next segment data
    }
  }

  hasPreviousSegment(): boolean {
    return this.activeSegmentIndex() > 0;
  }

  hasNextSegment(): boolean {
    return this.activeSegmentIndex() < this.totalSegments() - 1;
  }

  getDuration(): number {
    return this.player?.getDuration() || 0;
  }

  private cleanup(): void {
    this.stopTimeWatcher();
    if (this.player) {
      this.player.destroy();
      this.player = null;
    }
  }
}
