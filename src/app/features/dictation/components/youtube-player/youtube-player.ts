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
  readonly autoLoop = input<boolean>(false);
  readonly pauseDelay = input<number>(1.5);
  readonly maxLoops = input<number>(0);

  // Outputs
  readonly ready = output<void>();
  readonly segmentEnded = output<void>();
  readonly isPlayingChange = output<boolean>();
  readonly currentTimeChange = output<number>();
  readonly previousSegmentClick = output<void>();
  readonly nextSegmentClick = output<void>();

  // Signals
  readonly isReady = signal(false);
  readonly isPlaying = signal(false);
  readonly currentTime = signal(0);
  readonly duration = signal(0);
  readonly error = signal<string | null>(null);
  readonly isSegmentActive = computed(() => this.activeSegment() !== null);
  readonly activeSegmentIndex = signal<number>(0);
  readonly totalSegments = signal<number>(0);
  readonly isWaitingForLoop = signal<boolean>(false);
  readonly countdownRemaining = signal<number>(0);
  readonly currentLoopIteration = signal<number>(1);

  // Private
  private player: any = null; // YT.Player
  private timeWatcher: any = null;
  private countdownTimer: any = null;
  private activeEndTime: number | null = null;
  // Cờ "đã thực sự đi vào câu": chống race condition sau seekTo(start) khi
  // currentTime vài frame đầu vẫn là vị trí cũ (thường >= end).
  private hasEnteredSegment = false;
  readonly activeSegment = signal<{ start: number; end: number } | null>(null);
  private readonly destroyRef = inject(DestroyRef);
  private readonly container = viewChild<ElementRef>('playerContainer');

  // Dừng sớm trước endTime để audio không lọt sang từ đầu của câu kế tiếp,
  // bù cho độ trễ bất đồng bộ của pauseVideo() trong IFrame API.
  private static readonly SEGMENT_END_BUFFER = 0.02;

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
      width: '100%',
      height: '100%',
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
    const regExp =
      /(?:youtube\.com\/(?:[^\/]+\/.+\/|(?:v|e(?:mbed)?)\/|.*[?&]v=)|youtu\.be\/)([^"&?\/\s]{11})/i;
    const match = urlOrId.match(regExp);
    return match ? match[1] : urlOrId;
  }

  private onPlayerReady(event: any): void {
    this.isReady.set(true);
    this.duration.set(event.target.getDuration() || 0);
    this.ready.emit();
    this.setPlaybackRate(this.playbackRate());

    // Keep the video at 0s on load; do not jump into the middle and skip the intro.
    // Segment playback (including any start offset) is triggered by the parent.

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

    // Tần suất 40ms (~25fps) giúp kiểm soát mốc dừng chính xác đến từng mili-giây, không nuốt âm cuối câu
    this.timeWatcher = setInterval(() => {
      if (!this.player || this.activeEndTime == null) return;

      const time = this.player.getCurrentTime();
      this.currentTime.set(time);
      this.currentTimeChange.emit(time);

      const segment = this.activeSegment();
      if (this.activeEndTime == null || !segment) return;

      const end = this.activeEndTime;
      // Dừng sớm 0.1s trước endTime để không lấn sang từ đầu tiên của câu kế tiếp.
      const stopAt = Math.max(0, end - YoutubePlayerComponent.SEGMENT_END_BUFFER);

      // Bước 1 — "arm": chỉ bật cờ sau khi currentTime thực sự nằm ở đầu câu
      // [start - 0.25, start + 0.6]. Tránh trường hợp vừa từ câu trước chuyển sang,
      // currentTime cũ còn sót lại ở cuối câu khiến cờ bị bật sớm và phát nhảy cóc.
      if (!this.hasEnteredSegment) {
        const armMax = segment.start + Math.max(0.6, (stopAt - segment.start) * 0.35);
        if (time >= segment.start - 0.25 && time <= armMax) {
          this.hasEnteredSegment = true;
        } else {
          return;
        }
      }

      // Bước 2 — dừng khi chạm HOẶC vượt mốc dừng. KHÔNG còn ràng buộc `time < stopAt`
      // nên nếu một tick nhảy vọt qua mốc vẫn bắt kịp và dừng đúng.
      if (time >= stopAt) {
        this.onSegmentReachedEnd(time);
      }
    }, 40);
  }

  private stopTimeWatcher(): void {
    if (this.timeWatcher) {
      clearInterval(this.timeWatcher);
      this.timeWatcher = null;
    }
  }

  clearLoopTimer(): void {
    if (this.countdownTimer) {
      clearInterval(this.countdownTimer);
      this.countdownTimer = null;
    }
    this.isWaitingForLoop.set(false);
    this.countdownRemaining.set(0);
  }

  private onSegmentReachedEnd(reachedTime?: number): void {
    const segment = this.activeSegment();
    const end = this.activeEndTime;
    this.hasEnteredSegment = false;
    this.stopTimeWatcher();
    this.player?.pauseVideo();

    // Điểm 2: pauseVideo() của IFrame API là bất đồng bộ (độ trễ ~50-300ms tuỳ mạng/buffer),
    // nên audio có thể chạy lố qua end. Nếu đã lố, tua về mốc dừng (end - 0.1s) để không
    // lấn sang từ đầu của câu sau.
    const stopAt =
      end != null ? Math.max(0, end - YoutubePlayerComponent.SEGMENT_END_BUFFER) : null;
    if (segment && stopAt != null && reachedTime != null && reachedTime > stopAt + 0.001) {
      this.player?.seekTo(stopAt, false);
    }

    this.segmentEnded.emit();

    if (!segment || !this.autoLoop()) {
      this.activeEndTime = null;
      return;
    }

    const max = this.maxLoops();
    if (max > 0 && this.currentLoopIteration() >= max) {
      this.activeEndTime = null;
      return;
    }

    // Bắt đầu đếm ngược thời gian dừng nghỉ trước khi lặp lại câu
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
        this.currentLoopIteration.update((c) => c + 1);

        if (this.player && this.isReady() && this.activeSegment()) {
          this.activeEndTime = end;
          this.hasEnteredSegment = false;
          this.player.seekTo(start, true);
          this.player.playVideo();
          this.startTimeWatcher();
        }
      } else {
        this.countdownRemaining.set(Math.round((remainingMs / 1000) * 10) / 10);
      }
    }, stepMs);
  }

  // Public API
  playSegment(start: number, end: number, segmentIndex: number = 0): void {
    if (!this.player || !this.isReady()) {
      console.warn('Player not ready');
      return;
    }

    this.clearLoopTimer();
    this.activeEndTime = end;
    this.activeSegment.set({ start, end });
    this.activeSegmentIndex.set(segmentIndex);
    this.currentLoopIteration.set(1);
    this.hasEnteredSegment = false;
    this.player.seekTo(start, true);
    this.player.playVideo();
    this.startTimeWatcher();
  }

  /**
   * Phát từ đầu video (0s) thay vì nhảy vào startTime của câu đầu, để nghe trọn
   * phần intro/mở đầu. Segment vẫn được "arm": chỉ khi thời gian phát tự nhiên
   * chạm startTime của câu thì timeWatcher mới bám mốc và dừng ở endTime.
   * Dùng cho lần mở bài đầu tiên; các lần replay/chuyển câu dùng {@link #playSegment}.
   */
  playFromBeginning(start: number, end: number, segmentIndex: number = 0): void {
    if (!this.player || !this.isReady()) {
      console.warn('Player not ready');
      return;
    }

    this.clearLoopTimer();
    this.activeEndTime = end;
    this.activeSegment.set({ start, end });
    this.activeSegmentIndex.set(segmentIndex);
    this.currentLoopIteration.set(1);
    this.hasEnteredSegment = false;
    this.player.seekTo(0, true);
    this.player.playVideo();
    this.startTimeWatcher();
  }

  play(): void {
    this.player?.playVideo();
  }

  pause(): void {
    this.clearLoopTimer();
    this.player?.pauseVideo();
  }

  toggle(): void {
    this.clearLoopTimer();
    if (this.isPlaying()) {
      this.pause();
    } else {
      this.play();
    }
  }

  seekTo(seconds: number): void {
    this.clearLoopTimer();
    this.player?.seekTo(seconds, true);
    this.activeEndTime = null; // Cancel any active segment
  }

  setPlaybackRate(rate: number): void {
    if (this.player && this.isReady()) {
      this.player.setPlaybackRate(Math.max(0.5, Math.min(2, rate))); // YouTube supports 0.25-2.0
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
    this.clearLoopTimer();
    this.previousSegmentClick.emit();
  }

  nextSegment(): void {
    this.clearLoopTimer();
    this.nextSegmentClick.emit();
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
    this.clearLoopTimer();
    this.stopTimeWatcher();
    if (this.player) {
      this.player.destroy();
      this.player = null;
    }
  }
}
