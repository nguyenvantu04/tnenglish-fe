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
import { TranslocoDirective } from '@jsverse/transloco';

/**
 * YouTube IFrame Player API wrapper for precise segment playback in dictation practice.
 * Supports auto-pause at endTime, playback rate control, and segment replay.
 * Self-contained with dynamic API script loading.
 */
@Component({
  selector: 'app-youtube-player',
  standalone: true,
  imports: [CommonModule, TranslocoDirective],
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
  readonly playbackRate = input<number>(1);
  readonly autoLoop = input<boolean>(false);
  readonly pauseDelay = input<number>(1.5);
  readonly maxLoops = input<number>(0);
  readonly showOverlayControls = input<boolean>(true);
  readonly nativeControls = input<boolean>(false);

  // Outputs
  readonly ready = output<void>();
  readonly segmentEnded = output<void>();
  readonly isPlayingChange = output<boolean>();
  readonly currentTimeChange = output<number>();
  readonly playbackRateChange = output<number>();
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
  private timeWatcher: number | null = null; // requestAnimationFrame id
  private countdownTimer: any = null;
  private activeEndTime: number | null = null;
  // Cờ "đã thực sự đi vào câu": chống race condition sau seekTo(start) khi
  // currentTime vài frame đầu vẫn là vị trí cũ (thường >= end).
  private hasEnteredSegment = false;
  private reseekDone = false;
  private wasMutedBySegmentEnd = false;
  // Seek Lock Guard: sau khi seekTo(start), YouTube IFrame API cập nhật currentTime
  // bất đồng bộ nên vài frame đầu vẫn trả về vị trí cũ (thường >= end). Giữ mốc seek
  // đích để tạm bỏ qua kiểm tra mốc dừng, tránh false stop làm giật/nhảy sub.
  private seekTarget: { target: number; at: number } | null = null;
  readonly activeSegment = signal<{ start: number; end: number } | null>(null);
  private readonly destroyRef = inject(DestroyRef);
  private readonly container = viewChild<ElementRef>('playerContainer');

  // Seek Lock Guard: sai số cho phép coi như đã nhảy tới mốc seek, và thời gian tối đa
  // chờ player cập nhật vị trí mới trước khi bỏ khoá (tránh kẹt vĩnh viễn).
  private static readonly SEEK_LOCK_TOLERANCE = 0.15; // < độ dài từ ngắn nhất (M6): 0.5s từng làm word-replay bị false-stop
  private static readonly SEEK_LOCK_TIMEOUT_MS = 2000;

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
        controls: this.nativeControls() || this.showOverlayControls() ? 1 : 0,
        fs: this.nativeControls() ? 1 : 0,
        playsinline: 1,
        rel: 0,
        modestbranding: 1,
        cc_load_policy: 0,
        iv_load_policy: 3,
      },
      events: {
        onReady: (event: any) => this.onPlayerReady(event),
        onStateChange: (event: any) => this.onPlayerStateChange(event),
        onPlaybackRateChange: (event: any) => this.onPlayerRateChange(event),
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

    if (!this.nativeControls()) {
      try {
        this.player?.unloadModule('captions');
        this.player?.unloadModule('cc');
      } catch {
        // Bỏ qua nếu trình duyệt/phiên bản API chưa hỗ trợ unloadModule.
      }
    }

    this.ready.emit();
    this.setPlaybackRate(this.playbackRate());
    this.unmuteForPlayback();

    // Keep the video at 0s on load; do not jump into the middle and skip the intro.
    // Segment playback (including any start offset) is triggered by the parent.

    this.error.set(null);
  }

  private onPlayerStateChange(event: any): void {
    const playing = event.data === (window as any).YT.PlayerState.PLAYING;
    this.isPlaying.set(playing);
    this.isPlayingChange.emit(playing);

    if (playing) {
      if (this.wasMutedBySegmentEnd) {
        this.unmuteForPlayback();
      }
      const seg = this.activeSegment();
      if (this.activeEndTime == null && seg) {
        const now = Number(this.player?.getCurrentTime?.() ?? 0);
        if (Math.abs(now - seg.end) <= 0.65) {
          this.playSegment(seg.start, seg.end, this.activeSegmentIndex());
          return;
        }
        if (now >= Math.max(0, seg.start - 0.5) && now < seg.end - 0.12) {
          this.activeEndTime = seg.end;
          this.hasEnteredSegment = true;
        }
      }
      this.startTimeWatcher();
    } else {
      this.stopTimeWatcher();
    }
  }

  private onPlayerRateChange(event: any): void {
    const nextRate = Number(event?.data);
    if (Number.isFinite(nextRate) && nextRate > 0) {
      this.playbackRateChange.emit(nextRate);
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

    // Dùng requestAnimationFrame (60fps, ~16.6ms) thay vì setInterval(40ms) để theo dõi
    // thời gian theo từng khung hình, kiểm soát mốc dừng chính xác, không nuốt âm cuối câu.
    const loop = (): void => {
      if (!this.player || !this.isPlaying()) {
        this.timeWatcher = null;
        return;
      }

      const time = this.player.getCurrentTime();
      this.currentTime.set(time);
      this.currentTimeChange.emit(time);

      const segment = this.activeSegment();
      if (!segment) {
        this.timeWatcher = requestAnimationFrame(loop);
        return;
      }

      if (this.activeEndTime == null) {
        if (time >= segment.start && time < segment.end - 0.15) {
          this.activeEndTime = segment.end;
          this.hasEnteredSegment = true;
        } else {
          this.timeWatcher = requestAnimationFrame(loop);
          return;
        }
      }

      // Seek Lock Guard: sau seekTo(start), bỏ qua kiểm tra mốc dừng cho tới khi player
      // thực sự nhảy tới gần mốc seek (hoặc quá thời gian chờ). Tránh false stop do
      // currentTime vài frame đầu còn là vị trí cũ (>= end).
      if (this.isSeekLocked(time)) {
        this.timeWatcher = requestAnimationFrame(loop);
        return;
      }

      const end = this.activeEndTime;
      // `end` đã bao gồm khoảng đệm nhả âm cuối do trang practice tính sẵn (và đã chặn
      // dưới mốc bắt đầu câu kế tiếp), nên dừng đúng tại đây. Khi chạm mốc, player được
      // mute tức thì nên không trôi sang câu sau.
      const stopAt = end;

      // Bước 1 — "arm": chỉ bật cờ sau khi currentTime thực sự nằm ở đầu câu
      // cờ chỉ đòi `time >= start - 0.25` (KHÔNG còn chặn trên). Trước đây còn chặn trên
      // bằng armMax nên khi currentTime đã vượt armMax thì cờ KHÔNG BAO GIỜ bật, watcher
      // thoát sớm mãi và video chạy tới HẾT FILE. Việc chống thời gian cũ do isSeekLocked lo.
      if (!this.hasEnteredSegment) {
        if (time >= segment.start - 0.25 && time < stopAt) {
          this.hasEnteredSegment = true;
        } else if (time > stopAt && !this.reseekDone && time > stopAt + 0.8) {
          // Thời gian cũ từ câu sau còn sót lại: chỉ seek lại TỐI ĐA 1 lần để tránh vòng lặp vô tận.
          this.reseekDone = true;
          this.seekTarget = { target: segment.start, at: performance.now() };
          try {
            this.player.seekTo(segment.start, true);
          } catch {
            // Bỏ qua nếu player chưa sẵn sàng.
          }
          this.timeWatcher = requestAnimationFrame(loop);
          return;
        } else if (time >= stopAt) {
          // Đoạn rất ngắn đã phát vượt qua stopAt ngay sau khi seek xong ⇒ dừng chuẩn, không lặp lại.
          this.onSegmentReachedEnd();
          return;
        } else {
          this.timeWatcher = requestAnimationFrame(loop);
          return;
        }
      }

      // Bước 2 — dừng khi chạm HOẶC vượt mốc dừng. KHÔNG còn ràng buộc `time < stopAt`
      // nên nếu một tick nhảy vọt qua mốc vẫn bắt kịp và dừng đúng. Không tua lùi
      // để tránh giật âm thanh.
      if (time >= stopAt) {
        this.onSegmentReachedEnd();
        return;
      }

      this.timeWatcher = requestAnimationFrame(loop);
    };

    this.timeWatcher = requestAnimationFrame(loop);
  }

  /**
   * Trả về true khi vẫn đang trong giai đoạn khoá seek (player chưa nhảy tới mốc đích).
   * Tự động bỏ khoá khi đã vào khoảng mốc seek hoặc khi quá thời gian chờ tối đa.
   */
  private isSeekLocked(time: number): boolean {
    if (!this.seekTarget) return false;

    const elapsed = performance.now() - this.seekTarget.at;
    const segment = this.activeSegment();
    const upperBound = segment
      ? Math.max(
          this.seekTarget.target + YoutubePlayerComponent.SEEK_LOCK_TOLERANCE,
          Math.min(segment.end, this.seekTarget.target + 0.55),
        )
      : this.seekTarget.target + YoutubePlayerComponent.SEEK_LOCK_TOLERANCE;
    const arrived =
      time >= this.seekTarget.target - YoutubePlayerComponent.SEEK_LOCK_TOLERANCE &&
      time <= upperBound;

    if (arrived || elapsed > YoutubePlayerComponent.SEEK_LOCK_TIMEOUT_MS) {
      this.seekTarget = null;
      return false;
    }
    return true;
  }

  private stopTimeWatcher(): void {
    if (this.timeWatcher != null) {
      cancelAnimationFrame(this.timeWatcher);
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

  private onSegmentReachedEnd(): void {
    const segment = this.activeSegment();
    this.hasEnteredSegment = false;
    this.stopTimeWatcher();
    // Mute NGAY khi chạm mốc dừng để ngắt âm tức thì trong 0ms. pauseVideo() của IFrame
    // API đi qua postMessage nên trễ ~100-250ms; nếu chỉ pause, âm thanh sẽ trôi sang
    // câu kế tiếp (thừa âm đầu câu sau). Mute là lệnh đồng bộ nên cắt tiếng ngay lập tức.
    try {
      this.wasMutedBySegmentEnd = true;
      this.player?.mute();
    } catch {
      // Bỏ qua nếu player chưa sẵn sàng.
    }
    // KHÔNG tua lùi về mốc end (thao tác tua lùi qua postMessage gây giật âm thanh).
    // Câu kế tiếp luôn bắt đầu từ đúng startTime của nó.
    this.player?.pauseVideo();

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
          this.reseekDone = false;
          this.seekTarget = { target: start, at: performance.now() };
          this.unmuteForPlayback();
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
    this.reseekDone = false;
    this.seekTarget = { target: start, at: performance.now() };
    this.unmuteForPlayback();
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
    this.reseekDone = false;
    this.seekTarget = { target: 0, at: performance.now() };
    this.unmuteForPlayback();
    this.player.seekTo(0, true);
    this.player.playVideo();
    this.startTimeWatcher();
  }

  play(): void {
    if (!this.player) return;
    // B1: câu đã phát XONG (activeEndTime đã bị xoá) mà người học bấm play ⇒ phải ARM LẠI
    // watcher, nếu không video chạy tới HẾT FILE mà không dừng — đúng lỗi "chạy hết file".
    const segment = this.activeSegment();
    if (this.activeEndTime == null && segment) {
      this.replayCurrentSegment();
      return;
    }
    this.unmuteForPlayback();
    this.player.playVideo();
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

  /**
   * Bật lại tiếng trước mỗi lần phát câu mới. Cần thiết vì {@link #onSegmentReachedEnd}
   * mute player để ngắt âm tức thì; nếu không unmute, câu sau sẽ phát trong im lặng.
   */
  private unmuteForPlayback(): void {
    this.wasMutedBySegmentEnd = false;
    try {
      this.player?.unMute();
    } catch {
      // Bỏ qua nếu player chưa sẵn sàng.
    }
  }

  seekTo(seconds: number): void {
    this.clearLoopTimer();
    const seg = this.activeSegment();
    // M4: tua tới/quá mốc dừng của câu ⇒ dừng ngay lập tức là vô nghĩa. Phát lại câu từ đầu.
    if (seg && seconds >= seg.end - 0.05) {
      this.playSegment(seg.start, seg.end, this.activeSegmentIndex());
      return;
    }
    this.player?.seekTo(seconds, true);
    this.seekTarget = { target: seconds, at: performance.now() };
    if (seg) {
      this.activeEndTime = seg.end;
      this.hasEnteredSegment = true;
      this.startTimeWatcher();
    }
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

  private cleanup(): void {
    this.clearLoopTimer();
    this.stopTimeWatcher();
    this.seekTarget = null;
    if (this.player) {
      this.player.destroy();
      this.player = null;
    }
  }
}
