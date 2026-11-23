import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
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
import { NavigationHistory } from '../../../../shared/navigation/navigation-history';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { CommonModule } from '@angular/common';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { catchError, forkJoin, map, of } from 'rxjs';
import { API_CONFIG } from '../../../../core/config/api.config';

import { HomeSidebarComponent } from '../../../home/components/home-sidebar/home-sidebar';
import { DictationAudioPlayerComponent } from '../../../dictation/components/dictation-audio-player/dictation-audio-player';
import { YoutubePlayerComponent } from '../../../dictation/components/youtube-player/youtube-player';
import { DictationSentenceResponse } from '../../../dictation/dto/dictation-lesson.dto';
import {
  DEFAULT_PRE_ROLL_SEC,
  DEFAULT_TAIL_SEC,
  paddedSegmentBounds,
} from '../../../dictation/utils/segment-padding';
import { ShadowingService } from '../../services/shadowing.service';
import { ShadowingNotificationService } from '../../services/shadowing-notification.service';
import {
  ShadowingAttempt,
  ShadowingLessonContent,
  ShadowingScorer,
  ShadowingScoringOptions,
} from '../../dto/shadowing.dto';
import {
  ShadowingRecorderComponent,
  ShadowingRecording,
} from '../../components/shadowing-recorder/shadowing-recorder';
import { ShadowingScorePanelComponent } from '../../components/shadowing-score-panel/shadowing-score-panel';
import { WordCaptureDirective } from '../../../wordlist/capture/word-capture.directive';
import { ActiveStudyTracker } from '../../../home/services/active-study-tracker';

type PlaybackMode = 'video' | 'audio';

/** localStorage key của lựa chọn nguồn phát (giống cơ chế trang dictation). */
const PLAYBACK_MODE_KEY = 'tnenglish.shadowing.playbackMode';

/**
 * Trang luyện shadowing theo bố cục "studio": media trái (video/audio),
 * console điều khiển phát, panel luyện tập (transcript → ghi âm → chấm điểm),
 * rail danh sách câu bên phải cuộn độc lập. Kết quả chấm đẩy về qua STOMP.
 */
@Component({
  selector: 'app-shadowing-practice-page',
  providers: [ActiveStudyTracker],
  standalone: true,
  imports: [
    CommonModule,
    HomeSidebarComponent,
    TranslocoDirective,
    DictationAudioPlayerComponent,
    YoutubePlayerComponent,
    ShadowingRecorderComponent,
    ShadowingScorePanelComponent,
    WordCaptureDirective,
  ],
  templateUrl: './shadowing-practice-page.html',
  styleUrl: './shadowing-practice-page.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ShadowingPracticePageComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly navigationHistory = inject(NavigationHistory);
  private readonly transloco = inject(TranslocoService);
  private readonly title = inject(Title);
  private readonly destroyRef = inject(DestroyRef);
  private readonly shadowingService = inject(ShadowingService);
  private readonly notificationService = inject(ShadowingNotificationService);
  private readonly studyTracker = inject(ActiveStudyTracker);

  readonly recorder = viewChild(ShadowingRecorderComponent);
  readonly ytPlayer = viewChild(YoutubePlayerComponent);
  readonly audioPlayer = viewChild(DictationAudioPlayerComponent);
  readonly railEl = viewChild<ElementRef<HTMLDivElement>>('sentenceRail');

  // ===== Trạng thái giao diện =====
  readonly drawerOpen = signal(false);
  readonly currentLang = signal(this.transloco.getActiveLang());
  readonly playbackMode = signal<PlaybackMode>(this.readStoredPlaybackMode());
  readonly showTranscript = signal(true);
  readonly playbackRate = signal(1);
  readonly autoLoop = signal(false);
  readonly speedOptions: readonly number[] = [0.5, 0.75, 1.0, 1.25, 1.5];

  // ===== Dữ liệu bài học =====
  readonly lesson = signal<ShadowingLessonContent | null>(null);
  readonly sentences = signal<readonly DictationSentenceResponse[]>([]);
  readonly currentIndex = signal(0);
  readonly isLoading = signal(true);
  readonly loadError = signal<string | null>(null);

  // ===== Phát media =====
  readonly isPlaying = signal(false);
  readonly currentTime = signal(0);
  readonly duration = signal(0);

  // ===== Ghi âm / chấm điểm =====
  readonly recording = signal<ShadowingRecording | null>(null);
  readonly scoringOptions = signal<ShadowingScoringOptions | null>(null);
  readonly scoringOptionsError = signal(false);
  readonly selectedScorer = signal<ShadowingScorer>('whisper');
  readonly selectedScorerAvailable = computed(() => {
    const options = this.scoringOptions();
    return this.selectedScorer() === 'azure'
      ? !!options?.premium && options.azureAvailable
      : !!options?.whisperAvailable;
  });
  readonly isSubmitting = signal(false);
  readonly submitError = signal<string | null>(null);
  readonly currentAttempt = signal<ShadowingAttempt | null>(null);
  readonly history = signal<readonly ShadowingAttempt[]>([]);
  /** Điểm đúng mới nhất của từng câu (0–100). Câu chưa nói không có trong map. */
  readonly sentenceScores = signal<ReadonlyMap<number, number>>(new Map());

  /** Sentence id đã có attempt COMPLETED (phiên này + khôi phục từ lịch sử). */
  private readonly practicedIds = signal<ReadonlySet<number>>(new Set());

  private playbackAudio: HTMLAudioElement | null = null;
  /** Nghe lại bản ghi của chính người dùng — phát từ Blob trong bộ nhớ, KHÔNG qua server. */
  private recordingObjectUrl: string | null = null;
  private recordingAudio: HTMLAudioElement | null = null;
  /** URL Blob bản ghi để panel kết quả phát lại (phản ứng theo signal). */
  readonly recordingPlaybackUrl = signal<string | null>(null);

  readonly currentSentence = computed<DictationSentenceResponse | null>(
    () => this.sentences()[this.currentIndex()] ?? null,
  );

  readonly currentWordCount = computed(() => {
    const sentence = this.currentSentence();
    if (!sentence) return 0;
    if (sentence.wordCount != null) return sentence.wordCount;
    return sentence.transcript?.split(/\s+/).filter(Boolean).length ?? 0;
  });

  readonly practicedCount = computed(() => {
    const ids = this.practicedIds();
    return this.sentences().filter((sentence) => ids.has(sentence.id)).length;
  });

  /** Trung bình điểm đúng mới nhất của mọi câu. Câu chưa nói tính 0. */
  readonly overallProgress = computed(() => {
    const sentences = this.sentences();
    if (sentences.length === 0) return 0;
    const scores = this.sentenceScores();
    let sum = 0;
    for (const sentence of sentences) {
      sum += scores.get(sentence.id) ?? 0;
    }
    return Math.round(sum / sentences.length);
  });

  readonly isCurrentPracticed = computed(() => {
    const sentence = this.currentSentence();
    return sentence != null && this.practicedIds().has(sentence.id);
  });

  readonly videoId = computed(() => this.lesson()?.youtubeUrl ?? '');
  readonly audioSrc = computed(() => this.fullAudioUrl());

  /** Cửa sổ phát của câu hiện tại — truyền xuống audio player để không phát cả bài. */
  readonly currentSegmentBounds = computed(() => {
    const sentences = this.sentences();
    const index = this.currentIndex();
    if (index < 0 || index >= sentences.length) return { seekFrom: 0, stopAt: 0 };
    return this.segmentBounds(index);
  });

  readonly canSubmit = computed(
    () =>
      this.recording() !== null &&
      !this.isSubmitting() &&
      this.currentSentence() !== null &&
      this.selectedScorerAvailable(),
  );

  readonly hasRecording = computed(() => this.recording() !== null);

  constructor() {
    effect(() => {
      const lesson = this.lesson();
      if (lesson)
        this.studyTracker.bind(
          'SHADOWING',
          this.route.snapshot.paramMap.get('id') ?? '',
          !this.isLoading() && !this.loadError(),
        );
    });
    this.transloco.langChanges$
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((lang) => this.currentLang.set(lang));

    effect(() => {
      this.currentLang();
      this.title.setTitle(`${this.transloco.translate('shadowing.practiceTitle')} — TN English`);
    });

    // Bài không có YouTube (chỉ audio) thì ép về chế độ audio thay vì khung đen.
    effect(() => {
      const lesson = this.lesson();
      if (lesson && !lesson.youtubeUrl && lesson.audioUrl && this.playbackMode() === 'video') {
        this.playbackMode.set('audio');
      }
    });

    // Tự cuộn rail tới câu hiện tại khi chuyển câu (block: nearest, không giật).
    effect(() => {
      const index = this.currentIndex();
      const rail = this.railEl()?.nativeElement;
      if (!rail) return;
      rail.querySelector(`[data-idx="${index}"]`)?.scrollIntoView({ block: 'nearest' });
    });

    // Kết quả chấm đẩy về qua STOMP broker riêng của shadowing-service.
    this.notificationService.notifications$
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((notification) => this.onScoringNotification(notification));

    this.destroyRef.onDestroy(() => {
      this.notificationService.disconnect();
      this.playbackAudio?.pause();
      this.playbackAudio = null;
      this.revokeRecordingPlaybackUrl();
    });
  }

  ngOnInit(): void {
    this.notificationService.connect();
    this.loadScoringOptions();
    this.loadLesson();
  }

  loadScoringOptions(): void {
    this.scoringOptionsError.set(false);
    this.shadowingService
      .getScoringOptions()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (res) => {
          this.scoringOptions.set(res.data ?? null);
          this.scoringOptionsError.set(!res.data);
          if (!res.data?.premium) this.selectedScorer.set('whisper');
        },
        error: () => {
          this.scoringOptions.set(null);
          this.scoringOptionsError.set(true);
        },
      });
  }

  // ============================ Tải bài học ============================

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
        this.lesson.set(lesson);
        const sentences = [...lesson.sentences].sort((a, b) => a.orderIndex - b.orderIndex);
        this.sentences.set(sentences);
        this.isLoading.set(false);
        this.loadLessonScores(sentences.map((sentence) => sentence.id));
        this.selectSentence(0);
      },
      error: () => {
        this.loadError.set('shadowing.loadError');
        this.isLoading.set(false);
      },
    });
  }

  // ============================ Điều hướng câu ============================

  selectSentence(index: number): void {
    const sentences = this.sentences();
    if (index < 0 || index >= sentences.length) return;
    this.player()?.pause();
    this.currentIndex.set(index);
    this.currentTime.set(0);
    this.recording.set(null);
    this.revokeRecordingPlaybackUrl();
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

  isPracticed(sentence: DictationSentenceResponse): boolean {
    return this.practicedIds().has(sentence.id);
  }

  // ============================ Phát media ============================

  /** Player đang hoạt động theo chế độ video/audio (phân nhánh duy nhất của trang). */
  private player(): YoutubePlayerComponent | DictationAudioPlayerComponent | null {
    return this.playbackMode() === 'video'
      ? (this.ytPlayer() ?? null)
      : (this.audioPlayer() ?? null);
  }

  setPlaybackMode(mode: PlaybackMode): void {
    if (this.playbackMode() === mode) return;
    this.player()?.pause();
    this.isPlaying.set(false);
    this.currentTime.set(0);
    this.duration.set(0);
    this.playbackMode.set(mode);
    try {
      localStorage.setItem(PLAYBACK_MODE_KEY, mode);
    } catch {
      // localStorage có thể bị chặn (privacy mode) — không sao.
    }
  }

  /** Cửa sổ phát đã nới + co theo khoảng trống tới câu kề (không lấn tiếng). */
  private segmentBounds(index: number): { seekFrom: number; stopAt: number } {
    const sentences = this.sentences();
    const sentence = sentences[index];
    const prev = index > 0 ? sentences[index - 1] : null;
    const next = index < sentences.length - 1 ? sentences[index + 1] : null;
    const gapBefore = prev ? Math.max(0, sentence.startTime - prev.endTime) : Number.NaN;
    const gapAfter = next ? Math.max(0, next.startTime - sentence.endTime) : Number.NaN;
    return paddedSegmentBounds(
      sentence.startTime,
      sentence.endTime,
      DEFAULT_PRE_ROLL_SEC,
      DEFAULT_TAIL_SEC,
      gapBefore,
      gapAfter,
    );
  }

  /** Phát câu gốc của một câu bất kỳ (mặc định: câu hiện tại). */
  playSentence(index: number = this.currentIndex()): void {
    const player = this.player();
    if (!player || index < 0 || index >= this.sentences().length) return;
    const bounds = this.segmentBounds(index);
    player.playSegment(bounds.seekFrom, bounds.stopAt, index);
  }

  /** Nút play/pause to giữa console. */
  togglePlay(): void {
    const player = this.player();
    if (!player) return;
    if (player.isPlaying()) {
      player.pause();
    } else {
      this.playSentence();
    }
  }

  replayCurrent(): void {
    this.playSentence();
  }

  /** Nút ▶ trong hàng rail: phát câu đó mà không đổi lựa chọn hiện tại. */
  replaySentence(index: number, event: Event): void {
    event.stopPropagation();
    this.playSentence(index);
  }

  /** Nghe lại N giây cuối của câu — không phải nghe lại cả câu từ đầu. */
  replayLastSeconds(seconds = 3): void {
    const player = this.player();
    const sentence = this.currentSentence();
    if (!player || !sentence) return;
    const bounds = this.segmentBounds(this.currentIndex());
    const from = Math.max(bounds.seekFrom, player.currentTime() - seconds);
    player.playSegment(from, bounds.stopAt, this.currentIndex());
  }

  toggleAutoLoop(): void {
    this.autoLoop.update((v) => !v);
  }

  setPlaybackRate(speed: number): void {
    this.playbackRate.set(speed);
    this.ytPlayer()?.setPlaybackRate(speed);
    this.audioPlayer()?.setPlaybackRate(speed);
  }

  onPlayerReady(): void {
    this.duration.set(this.player()?.duration() ?? 0);
  }

  onTimeChange(time: number): void {
    this.currentTime.set(time);
  }

  /** URL audio gốc của bài (uploads của api). */
  fullAudioUrl(): string | null {
    const url = this.lesson()?.audioUrl ?? null;
    if (!url) return null;
    if (url.startsWith('http')) return url;
    return `${API_CONFIG.baseUrl}/uploads/${url.replace(/^\/?uploads\//i, '')}`;
  }

  formatTime(seconds: number): string {
    if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
    const min = Math.floor(seconds / 60);
    const sec = Math.floor(seconds % 60);
    return `${min}:${sec.toString().padStart(2, '0')}`;
  }

  onSegmentEnded(): void {
    // Auto-loop do player tự xử lý qua input [autoLoop]; trang không cần thêm hành động.
  }

  // ============================ Ghi âm / nộp chấm ============================

  onRecordingReady(recording: ShadowingRecording): void {
    this.recording.set(recording);
    this.refreshRecordingPlaybackUrl();
  }

  /** Recorder bấm "Thu lại" — hủy bản ghi cũ, không cho nghe/nộp nhầm. */
  onRecorderCleared(): void {
    this.recording.set(null);
    this.revokeRecordingPlaybackUrl();
  }

  private refreshRecordingPlaybackUrl(): void {
    this.revokeRecordingPlaybackUrl();
    const recording = this.recording();
    if (recording) {
      this.recordingObjectUrl = URL.createObjectURL(recording.blob);
    }
    this.recordingPlaybackUrl.set(this.recordingObjectUrl);
  }

  private revokeRecordingPlaybackUrl(): void {
    if (this.recordingObjectUrl) {
      URL.revokeObjectURL(this.recordingObjectUrl);
      this.recordingObjectUrl = null;
    }
    this.recordingPlaybackUrl.set(null);
    this.recordingAudio?.pause();
    this.recordingAudio = null;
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
    if (!sentence || !recording || !this.canSubmit()) return;

    this.isSubmitting.set(true);
    this.submitError.set(null);

    this.shadowingService
      .submitAttempt({
        sentenceId: sentence.id,
        lessonId: Number(this.route.snapshot.paramMap.get('id')),
        blob: recording.blob,
        durationMs: recording.durationMs,
        scorer: this.selectedScorer(),
      })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (res) => {
          this.isSubmitting.set(false);
          this.currentAttempt.set(res.data ?? null);
          if (res.data) {
            this.history.set([res.data, ...this.history()]);
            if (res.data.status === 'COMPLETED') {
              this.markPracticed(res.data.sentenceId);
            }
          }
        },
        error: (err) => {
          this.isSubmitting.set(false);
          const code = err?.error?.code;
          if (err?.status === 403 || err?.status === 503) {
            this.submitError.set('shadowing.engine.loadError');
            this.loadScoringOptions();
          } else {
            this.submitError.set(code === 429 ? 'shadowing.dailyLimit' : 'shadowing.submitError');
          }
        },
      });
  }

  sentenceScore(sentenceId: number): number | null {
    return this.sentenceScores().get(sentenceId) ?? null;
  }

  scoreToneClass(score: number): string {
    if (score >= 80) return 'bg-[var(--color-success-50)] text-[var(--color-success-700)]';
    if (score >= 60) return 'bg-[var(--color-warning-50)] text-[var(--color-warning-700)]';
    return 'bg-[var(--color-danger-50)] text-[var(--color-danger-600)]';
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
        next: (res) => {
          const attempts = res.data ?? [];
          this.history.set(attempts);
          this.rememberScore(sentenceId, latestAccuracy(attempts));
        },
        error: () => this.history.set([]),
      });
  }

  /** Điểm mới nhất của mọi câu — để rail và % bài đúng sau khi tải lại. */
  private loadLessonScores(sentenceIds: readonly number[]): void {
    if (sentenceIds.length === 0) return;
    forkJoin(
      sentenceIds.map((sentenceId) =>
        this.shadowingService.getHistory(sentenceId, 10).pipe(
          map((res) => ({ sentenceId, score: latestAccuracy(res.data ?? []) })),
          catchError(() => of({ sentenceId, score: null as number | null })),
        ),
      ),
    )
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((rows) => {
        const next = new Map(this.sentenceScores());
        for (const row of rows) {
          if (row.score == null) next.delete(row.sentenceId);
          else next.set(row.sentenceId, row.score);
        }
        this.sentenceScores.set(next);
        for (const row of rows) {
          if (row.score != null) this.markPracticed(row.sentenceId);
        }
      });
  }

  private rememberScore(sentenceId: number, score: number | null): void {
    this.sentenceScores.update((current) => {
      const next = new Map(current);
      if (score == null) next.delete(sentenceId);
      else next.set(sentenceId, score);
      return next;
    });
    if (score != null) this.markPracticed(sentenceId);
  }

  private onScoringNotification(notification: { attemptId: number; sentenceId: number }): void {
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
          if (attempt.status === 'COMPLETED') {
            this.rememberScore(attempt.sentenceId, latestAccuracy([attempt]));
          }
        },
        error: () => {
          /* Fallback: F5 vẫn thấy kết quả qua REST history. */
        },
      });
  }

  private markPracticed(sentenceId: number): void {
    this.practicedIds.update((ids) => {
      if (ids.has(sentenceId)) return ids;
      const next = new Set(ids);
      next.add(sentenceId);
      return next;
    });
  }

  // ============================ Phím tắt / drawer / điều hướng ============================

  @HostListener('window:keydown', ['$event'])
  onKeydown(event: KeyboardEvent): void {
    const target = event.target as HTMLElement | null;
    if (target && ['BUTTON', 'INPUT', 'TEXTAREA', 'A', 'SELECT'].includes(target.tagName)) {
      return;
    }
    if (event.code === 'Space') {
      event.preventDefault();
      this.togglePlay();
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

  toggleTranscript(): void {
    this.showTranscript.update((v) => !v);
  }

  openDrawer(): void {
    this.drawerOpen.set(true);
  }

  closeDrawer(): void {
    this.drawerOpen.set(false);
  }

  goBack(): void {
    this.navigationHistory.parent('/home/shadowing');
  }

  private readStoredPlaybackMode(): PlaybackMode {
    try {
      return localStorage.getItem(PLAYBACK_MODE_KEY) === 'audio' ? 'audio' : 'video';
    } catch {
      return 'video';
    }
  }
}

/** Điểm đúng của lần COMPLETED mới nhất. History API trả mới nhất trước. */
function latestAccuracy(attempts: readonly ShadowingAttempt[]): number | null {
  for (const attempt of attempts) {
    if (attempt.status === 'COMPLETED' && attempt.accuracyScore != null) {
      return Math.round(attempt.accuracyScore);
    }
  }
  return null;
}
