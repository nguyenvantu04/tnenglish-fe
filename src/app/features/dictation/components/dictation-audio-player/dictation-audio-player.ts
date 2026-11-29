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
  readonly headless = input<boolean>(false);
  /**
   * Đoạn câu hiện tại (giây) do trang truyền vào.
   * Giúp player hiển thị đúng phạm vi câu và tua trong câu NGAY khi chưa bấm phát,
   * tránh hiển thị/phát toàn bộ file audio của bài.
   */
  readonly segmentStart = input<number | null>(null);
  readonly segmentEnd = input<number | null>(null);
  readonly segmentIndex = input<number>(0);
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

  /**
   * Tiến độ hiển thị: trong câu nếu đã có segment, nếu không thì theo cả file.
   * Playhead và phần đã nghe dùng chung một tỉ lệ này.
   */
  readonly displayProgress = computed(() => {
    const segment = this.activeSegment();
    if (segment && segment.end > segment.start) return this.segmentProgress();
    const total = this.duration();
    if (total <= 0) return 0;
    return Math.max(0, Math.min(100, (this.currentTime() / total) * 100));
  });

  readonly segmentElapsed = computed(() => {
    const segment = this.activeSegment();
    const time = this.currentTime();
    if (!segment) return Math.max(0, time);
    return Math.max(0, Math.min(time, segment.end) - segment.start);
  });

  readonly segmentSpan = computed(() => {
    const segment = this.activeSegment();
    if (!segment || segment.end <= segment.start) return Math.max(0, this.duration());
    return segment.end - segment.start;
  });

  readonly sliderValue = computed(() => Math.round(this.displayProgress()));

  /**
   * Sóng trang trí nhưng đổi hình theo bài + câu, không phải một sin cố định.
   * Không đọc PCM — chỉ để người học phân biệt được đã sang câu khác.
   */
  readonly waveformBars = computed(() =>
    this.buildWaveform(this.src() ?? '', this.activeSegmentIndex()),
  );

  readonly activeBarCount = computed(() =>
    Math.round((this.displayProgress() / 100) * this.waveformBars().length),
  );

  readonly scrubbing = signal(false);
  private scrubShouldResume = false;

  readonly speedOptions: readonly number[] = [0.75, 1, 1.25, 1.5];

  @ViewChild('audioEl') audioEl?: ElementRef<HTMLAudioElement>;

  private audio?: HTMLAudioElement;
  private rafId: number | null = null;
  private countdownTimer: ReturnType<typeof setInterval> | null = null;
  private activeEndTime: number | null = null;
  /** #1: seek đang chờ hạ cánh — chặn arm trên thời gian CŨ. */
  private pendingSeek: { target: number; at: number } | null = null;
  private hasEnteredSegment = false;
  private reseekDone = false;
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

    // Trang đổi câu/đoạn: luôn giới hạn player trong đúng đoạn câu hiện tại.
    effect(() => {
      const start = this.segmentStart();
      const end = this.segmentEnd();
      const index = this.segmentIndex();
      // Đọc src để effect chạy lại sau khi nguồn mới được nạp lại.
      this.src();
      if (start == null || end == null || end <= start || !this.audio) return;
      this.applySegment(start, end, index);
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

    // Áp đoạn câu hiện tại ngay khi player sẵn sàng (effect có thể chạy trước khi có audio).
    this.applySegmentFromInputs();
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
    this.reseekDone = false;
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
        const arrived = Math.abs(time - this.pendingSeek.target) <= 0.2;
        const elapsed = performance.now() - this.pendingSeek.at;
        if (!arrived && elapsed < 800) {
          this.rafId = requestAnimationFrame(loop);
          return;
        }
        this.pendingSeek = null;
      }

      if (!this.hasEnteredSegment) {
        if (time >= this.playFromTime - 0.05 && time < this.activeEndTime) {
          this.hasEnteredSegment = true;
        } else if (
          time > this.activeEndTime &&
          !this.reseekDone &&
          time > this.activeEndTime + 0.5
        ) {
          this.reseekDone = true;
          try {
            this.audio.currentTime = this.playFromTime;
          } catch {
            // Bỏ qua nếu audio chưa sẵn sàng.
          }
          this.pendingSeek = { target: this.playFromTime, at: performance.now() };
          this.rafId = requestAnimationFrame(loop);
          return;
        } else if (time >= this.activeEndTime) {
          this.onSegmentReachedEnd();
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
          this.reseekDone = false;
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

  /** Áp đoạn câu từ input nếu trang có truyền (dùng khi player vừa khởi tạo). */
  private applySegmentFromInputs(): void {
    const start = this.segmentStart();
    const end = this.segmentEnd();
    if (start == null || end == null || end <= start) return;
    this.applySegment(start, end, this.segmentIndex());
  }

  /**
   * Gán đoạn câu hiện tại mà KHÔNG tự phát: waveform, thời lượng và thao tác tua
   * bị giới hạn trong [start, end]. Nhờ vậy không thể phát/tua toàn bộ file bài.
   */
  private applySegment(start: number, end: number, segmentIndex: number): void {
    const current = this.activeSegment();
    if (current && Math.abs(current.start - start) < 0.001 && Math.abs(current.end - end) < 0.001) {
      this.activeSegmentIndex.set(segmentIndex);
      return;
    }

    this.clearLoopTimer();
    this.stopTimeWatcher();
    this.activeSegment.set({ start, end });
    this.activeSegmentIndex.set(segmentIndex);
    this.activeEndTime = end;
    this.playFromTime = start;
    this.hasEnteredSegment = false;
    this.reseekDone = false;
    this.pendingSeek = null;

    // Đang không phát thì neo playhead về đầu câu để UI hiển thị đúng đoạn câu.
    if (this.audio && !this.isPlaying()) {
      try {
        this.audio.currentTime = start;
      } catch {
        // Bỏ qua nếu audio chưa sẵn sàng.
      }
      this.currentTime.set(start);
    }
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
    this.reseekDone = false;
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
    this.reseekDone = false;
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
    this.seekInternal(seconds, true);
  }

  /** Bấm/kéo trên sóng: tua trong câu, không kích hoạt nhánh phát lại từ đầu khi chạm mốc cuối. */
  onWavePointerDown(event: PointerEvent): void {
    if (!this.canScrub()) return;
    const el = event.currentTarget as HTMLElement;
    el.setPointerCapture(event.pointerId);
    el.focus({ preventScroll: true });
    event.preventDefault();
    this.scrubbing.set(true);
    this.scrubShouldResume = !this.isPlaying();
    this.seekFromClientX(event.clientX, this.waveTrack(el));
  }

  onWavePointerMove(event: PointerEvent): void {
    if (!this.scrubbing()) return;
    this.seekFromClientX(event.clientX, this.waveTrack(event.currentTarget as HTMLElement));
  }

  onWavePointerUp(): void {
    if (!this.scrubbing()) return;
    this.scrubbing.set(false);
    if (this.scrubShouldResume) {
      this.scrubShouldResume = false;
      this.play();
    }
  }

  onWaveKeydown(event: KeyboardEvent): void {
    if (!this.canScrub()) return;
    const { start, end } = this.scrubBounds();
    const span = Math.max(0.5, end - start);
    const step = Math.max(0.4, span * 0.05);
    const time = this.currentTime();
    let target: number | null = null;
    if (event.key === 'ArrowLeft' || event.key === 'ArrowDown') {
      target = Math.max(start, time - step);
    } else if (event.key === 'ArrowRight' || event.key === 'ArrowUp') {
      target = Math.min(end - 0.08, time + step);
    } else if (event.key === 'Home') {
      target = start;
    } else if (event.key === 'End') {
      target = Math.max(start, end - 0.08);
    }
    if (target == null) return;
    event.preventDefault();
    event.stopPropagation();
    this.seekInternal(target, false);
  }

  trackBar(index: number): number {
    return index;
  }

  waveformValueText(): string {
    return `${this.formatTime(this.segmentElapsed())} / ${this.formatTime(this.segmentSpan())}`;
  }

  waveformStatusKey(): string {
    if (this.isPlaying()) return 'dictation.listening';
    if (this.displayProgress() > 0) return 'dictation.pausedClip';
    return 'dictation.waveformReady';
  }

  private canScrub(): boolean {
    return this.src() != null && this.src() !== '' && this.isReady() && this.audio != null;
  }

  private scrubBounds(): { start: number; end: number } {
    const segment = this.activeSegment();
    if (segment && segment.end > segment.start) {
      return { start: segment.start, end: segment.end };
    }
    return { start: 0, end: Math.max(this.duration(), 0.08) };
  }

  private waveTrack(host: HTMLElement): HTMLElement {
    return host.querySelector('.waveform__bars') ?? host;
  }

  private seekFromClientX(clientX: number, el: HTMLElement): void {
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return;
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    const { start, end } = this.scrubBounds();
    const target = Math.min(start + ratio * (end - start), end - 0.08);
    this.seekInternal(Math.max(start, target), false);
  }

  private seekInternal(seconds: number, restartAtEnd: boolean): void {
    if (!this.audio) return;
    this.clearLoopTimer();
    const seg = this.activeSegment();
    // F5: tua tới/quá mốc dừng của câu ⇒ phát lại câu từ đầu (giống player video),
    // thay vì pause ngay lập tức. Kéo trên sóng không đi nhánh này.
    if (restartAtEnd && seg && seconds >= seg.end - 0.05) {
      this.playSegment(seg.start, seg.end, this.activeSegmentIndex());
      return;
    }
    try {
      this.audio.currentTime = Math.max(0, seconds);
    } catch {
      return;
    }
    this.currentTime.set(this.audio.currentTime);
    this.currentTimeChange.emit(this.audio.currentTime);
    if (seg) {
      this.activeEndTime = seg.end;
      this.hasEnteredSegment = false;
      this.reseekDone = false;
      this.pendingSeek = { target: this.audio.currentTime, at: performance.now() };
      this.startTimeWatcher();
    }
  }

  private buildWaveform(src: string, segmentIndex: number): number[] {
    const count = 72;
    const rand = mulberry32(hashSeed(src, segmentIndex));
    const syllables = 3 + (segmentIndex % 4);
    const bars: number[] = [];
    let level = 0.35;
    for (let i = 0; i < count; i++) {
      const phase = (i / count) * Math.PI * syllables;
      const envelope = Math.sin(phase) ** 2;
      level = level * 0.55 + rand() * 0.45;
      const height = 16 + (0.22 + envelope * 0.5 + level * 0.34) * 78;
      bars.push(Math.round(Math.max(16, Math.min(100, height))));
    }
    return bars;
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

function hashSeed(text: string, index: number): number {
  let h = Math.imul(index + 1, 0x9e3779b1);
  for (let i = 0; i < text.length; i++) {
    h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  }
  return h >>> 0;
}

function mulberry32(seed: number): () => number {
  let a = seed || 1;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
