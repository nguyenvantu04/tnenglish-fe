import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  HostListener,
  Injector,
  OnInit,
  afterNextRender,
  computed,
  effect,
  inject,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { CdkTrapFocus } from '@angular/cdk/a11y';
import { Title } from '@angular/platform-browser';
import { ActivatedRoute, Router } from '@angular/router';
import { PERSONAL_EN, PERSONAL_VI } from '../../../personal-media/personal-media.i18n';
import {
  PersonalPracticeData,
  PersonalShadowingAdapter,
} from '../../../personal-media/personal-practice-data';
import { API_CONFIG } from '../../../../core/config/api.config';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { TranslocoDirective, TranslocoService, provideTranslocoScope } from '@jsverse/transloco';
import {
  Subscription,
  catchError,
  exhaustMap,
  from,
  map,
  mergeMap,
  of,
  take,
  takeWhile,
  timeout,
  timer,
} from 'rxjs';
import { NavigationHistory } from '../../../../shared/navigation/navigation-history';
import { QuickDictionaryService } from '../../../wordlist/dictionary/quick-dictionary.service';
import { HomeSidebarComponent } from '../../../home/components/home-sidebar/home-sidebar';
import { ActiveStudyTracker } from '../../../home/services/active-study-tracker';
import { StrokeIcon } from '../../../../shared/components/stroke-icon/stroke-icon';
import { ShadowingTranscriptComponent } from '../../components/shadowing-transcript/shadowing-transcript';
import { DictationSentenceResponse } from '../../../dictation/dto/dictation-lesson.dto';
import {
  DEFAULT_PRE_ROLL_SEC,
  DEFAULT_TAIL_SEC,
  paddedSegmentBounds,
} from '../../../dictation/utils/segment-padding';
import {
  ShadowingAttempt,
  ShadowingLessonContent,
  ShadowingScorer,
  ShadowingScoringOptions,
} from '../../dto/shadowing.dto';
import { ShadowingService } from '../../services/shadowing.service';
import { ShadowingNotificationService } from '../../services/shadowing-notification.service';
import {
  RecorderState,
  ShadowingRecorderComponent,
  ShadowingRecording,
} from '../../components/shadowing-recorder/shadowing-recorder';
import { ShadowingScorePanelComponent } from '../../components/shadowing-score-panel/shadowing-score-panel';
import { ShadowingSamplePlayerComponent } from '../../components/shadowing-sample-player/shadowing-sample-player';
import { ShadowingRecordingPlayerComponent } from '../../components/shadowing-recording-player/shadowing-recording-player';

import { SHADOWING_PRACTICE_EN, SHADOWING_PRACTICE_VI } from './shadowing-practice.i18n';
import { SHADOWING_FEEDBACK_PREVIEW } from '../../utils/shadowing-presentation';

type PlaybackMode = 'video' | 'audio';
interface PracticeConfirmDialog {
  titleKey: string;
  messageKey: string;
  confirmKey: string;
  cancelKey: string;
  danger: boolean;
}
const PLAYBACK_MODE_KEY = 'tnenglish.shadowing.playbackMode';
const SCORER_PREF_KEY = 'tnenglish.shadowing.preferredScorer';
const AZURE_MAX_DURATION_SEC = 30;

@Component({
  selector: 'app-shadowing-practice-page',
  providers: [
    PersonalPracticeData,
    PersonalShadowingAdapter,
    provideTranslocoScope({
      scope: 'personal',
      loader: { vi: () => Promise.resolve(PERSONAL_VI), en: () => Promise.resolve(PERSONAL_EN) },
    }),
    {
      provide: ShadowingService,
      useFactory: () =>
        inject(ActivatedRoute).snapshot.data['personalMode']
          ? inject(PersonalShadowingAdapter)
          : new ShadowingService(),
    },
    {
      provide: ActiveStudyTracker,
      useFactory: () =>
        inject(SHADOWING_FEEDBACK_PREVIEW) ? { bind: () => undefined } : new ActiveStudyTracker(),
    },
    provideTranslocoScope({
      scope: 'shadowing-practice',
      alias: 'shadowingPractice',
      loader: {
        vi: () => Promise.resolve(SHADOWING_PRACTICE_VI),
        en: () => Promise.resolve(SHADOWING_PRACTICE_EN),
      },
    }),
  ],
  imports: [
    CommonModule,
    CdkTrapFocus,
    HomeSidebarComponent,
    TranslocoDirective,
    StrokeIcon,
    ShadowingTranscriptComponent,
    ShadowingRecorderComponent,
    ShadowingScorePanelComponent,
    ShadowingSamplePlayerComponent,
    ShadowingRecordingPlayerComponent,
  ],
  templateUrl: './shadowing-practice-page.html',
  styleUrl: './shadowing-practice-page.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ShadowingPracticePageComponent implements OnInit {
  readonly dictionary = inject(QuickDictionaryService);
  readonly feedbackPreview = inject(SHADOWING_FEEDBACK_PREVIEW);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly navigationHistory = inject(NavigationHistory);
  private readonly transloco = inject(TranslocoService);
  private readonly title = inject(Title);
  private readonly destroyRef = inject(DestroyRef);
  private readonly injector = inject(Injector);
  private readonly shadowingService = inject(ShadowingService);
  readonly personal = this.route.snapshot.data['personalMode']
    ? inject(PersonalPracticeData)
    : null;
  private readonly notificationService = inject(ShadowingNotificationService);
  private readonly studyTracker = inject(ActiveStudyTracker);
  readonly sidebar = viewChild(HomeSidebarComponent);
  readonly recorder = viewChild(ShadowingRecorderComponent);
  readonly samplePlayer = viewChild(ShadowingSamplePlayerComponent);
  readonly recordingPlayer = viewChild(ShadowingRecordingPlayerComponent);
  readonly transcriptReader = viewChild(ShadowingTranscriptComponent);
  readonly stageControl = viewChild<ElementRef<HTMLElement>>('stageControl');
  readonly stageRegion = viewChild<ElementRef<HTMLElement>>('stageRegion');
  readonly sentenceHeading = viewChild<ElementRef<HTMLElement>>('sentenceHeading');
  readonly resultHeading = viewChild<ElementRef<HTMLElement>>('resultHeading');
  readonly optionsMenu = viewChild<ElementRef<HTMLDetailsElement>>('optionsMenu');
  readonly railEl = viewChild<ElementRef<HTMLOListElement>>('sentenceRail');
  readonly confirmCancelBtn = viewChild<ElementRef<HTMLButtonElement>>('confirmCancelBtn');
  readonly drawerOpen = signal(false);
  readonly listOpen = signal(false);
  readonly confirmDialog = signal<PracticeConfirmDialog | null>(null);
  private confirmResolver: ((accepted: boolean) => void) | null = null;
  private confirmOpener: HTMLElement | null = null;
  readonly focusMode = signal(false);
  readonly showTranscript = signal(true);
  readonly playbackMode = signal<PlaybackMode>(this.readStoredPlaybackMode());
  readonly lesson = signal<ShadowingLessonContent | null>(null);
  readonly sentences = signal<readonly DictationSentenceResponse[]>([]);
  readonly currentIndex = signal(0);
  readonly isLoading = signal(true);
  readonly loadError = signal<string | null>(null);
  readonly recording = signal<ShadowingRecording | null>(null);
  readonly recorderState = signal<RecorderState>('idle');
  readonly scoringOptions = signal<ShadowingScoringOptions | null>(null);
  readonly scoringOptionsError = signal(false);
  readonly selectedScorer = signal<ShadowingScorer>('whisper');
  readonly premiumPromptOpen = signal(false);
  readonly isSubmitting = signal(false);
  readonly submissionUncertain = signal(false);
  readonly submitError = signal<string | null>(null);
  readonly currentAttempt = signal<ShadowingAttempt | null>(null);
  readonly histories = signal<ReadonlyMap<number, readonly ShadowingAttempt[]>>(new Map());
  readonly historyLoading = signal(false);
  readonly historyError = signal(false);
  readonly historyOpen = signal(false);
  readonly scoresLoading = signal(false);
  readonly scoreLoadErrors = signal<ReadonlySet<number>>(new Set());
  readonly deletingId = signal<number | null>(null);
  readonly pollExhausted = signal<ReadonlySet<number>>(new Set());
  readonly recordingPlaybackUrl = signal<string | null>(null);
  readonly currentSentence = computed<DictationSentenceResponse | null>(
    () => this.sentences()[this.currentIndex()] ?? null,
  );
  readonly currentWordCount = computed(
    () =>
      this.currentSentence()?.wordCount ??
      this.currentSentence()?.transcript?.split(/\s+/).filter(Boolean).length ??
      0,
  );
  readonly history = computed(() => this.histories().get(this.currentSentence()?.id ?? 0) ?? []);
  readonly latestCompleted = computed(
    () => this.history().find((attempt) => attempt.status === 'COMPLETED') ?? null,
  );
  readonly microphoneBusy = computed(() =>
    ['requesting', 'recording', 'stopping'].includes(this.recorderState()),
  );
  readonly navigationLocked = computed(
    () => this.microphoneBusy() || this.isSubmitting() || this.deletingId() != null,
  );
  readonly isPending = computed(() => this.currentAttempt()?.status === 'PENDING');
  readonly selectedScorerAvailable = computed(() =>
    this.selectedScorer() === 'azure'
      ? !!this.scoringOptions()?.premium && !!this.scoringOptions()?.azureAvailable
      : !!this.scoringOptions()?.whisperAvailable,
  );
  readonly effectiveMaxDurationSeconds = computed(() =>
    this.selectedScorer() === 'azure' ? AZURE_MAX_DURATION_SEC : 120,
  );
  readonly azureDurationExceeded = computed(() => {
    const rec = this.recording();
    return (
      this.selectedScorer() === 'azure' && !!rec && rec.durationMs > AZURE_MAX_DURATION_SEC * 1000
    );
  });
  readonly recordedSeconds = computed(() => Math.ceil((this.recording()?.durationMs ?? 0) / 1000));
  readonly canSubmit = computed(
    () =>
      !!this.recording() &&
      !this.currentAttempt() &&
      !this.isSubmitting() &&
      !this.submissionUncertain() &&
      !this.historyLoading() &&
      !this.historyError() &&
      this.deletingId() == null &&
      this.selectedScorerAvailable() &&
      !this.azureDurationExceeded() &&
      !this.microphoneBusy(),
  );
  readonly sentenceScores = computed(() => {
    const scores = new Map<number, number>();
    for (const [id, attempts] of this.histories()) {
      const latest = attempts.find(
        (attempt) => attempt.status === 'COMPLETED' && attempt.accuracyScore != null,
      );
      if (latest) scores.set(id, latest.accuracyScore!);
    }
    return scores;
  });
  readonly practicedCount = computed(
    () =>
      this.sentences().filter(
        (sentence) =>
          this.personal?.completed().includes(sentence.id - 1) ||
          this.histories()
            .get(sentence.id)
            ?.some((attempt) => attempt.status === 'COMPLETED'),
      ).length,
  );
  readonly completion = computed(() =>
    this.sentences().length
      ? Math.round((this.practicedCount() / this.sentences().length) * 100)
      : 0,
  );
  readonly averageScore = computed(() => {
    const scores = [...this.sentenceScores().values()];
    return scores.length
      ? Math.round((scores.reduce((sum, score) => sum + score, 0) / scores.length) * 10) / 10
      : null;
  });
  readonly segmentBounds = computed(() => {
    const rows = this.sentences();
    const i = this.currentIndex();
    const row = rows[i];
    if (!row) return { seekFrom: 0, stopAt: 0 };
    return paddedSegmentBounds(
      row.startTime,
      row.endTime,
      DEFAULT_PRE_ROLL_SEC,
      DEFAULT_TAIL_SEC,
      i > 0 ? Math.max(0, row.startTime - rows[i - 1].endTime) : NaN,
      i < rows.length - 1 ? Math.max(0, rows[i + 1].startTime - row.endTime) : NaN,
    );
  });
  readonly audioSrc = computed(() =>
    this.personal ? this.personal.audioUrl() : this.mediaUrl(this.lesson()?.audioUrl),
  );
  readonly videoId = computed(() =>
    this.personal?.videoUrl() ? 'personal-video' : (this.lesson()?.youtubeUrl ?? ''),
  );
  readonly activeRecordingUrl = computed(() => {
    const attempt = this.currentAttempt();
    // The server removes audio after scoring. Keep this session's Blob for replay.
    if (attempt)
      return attempt.id === this.draftAttemptId() && this.recordingPlaybackUrl()
        ? this.recordingPlaybackUrl()
        : attempt.audioUrl
          ? this.shadowingService.recordingUrl(attempt.audioUrl)
          : null;
    return this.recordingPlaybackUrl();
  });
  readonly activeDurationMs = computed(
    () => this.currentAttempt()?.durationMs ?? this.recording()?.durationMs ?? null,
  );
  readonly stage = computed(() =>
    this.isSubmitting() || this.isPending()
      ? 'processing'
      : this.currentAttempt()
        ? 'result'
        : this.recording()
          ? 'recorded'
          : this.microphoneBusy()
            ? 'recording'
            : 'ready',
  );
  private readonly polls = new Map<number, Subscription>();
  private readonly historyRequests = new Map<number, number>();
  private readonly revisions = new Map<number, number>();
  private listOpener: HTMLElement | null = null;
  private draftSentenceId: number | null = null;
  private submissionBaseline = new Set<number>();
  private submissionDurationMs: number | null = null;
  private suppressAutoRestore = false;
  private readonly draftAttemptId = signal<number | null>(null);
  private readonly deletedAttempts = new Set<number>();

  constructor() {
    effect(() => this.sidebar()?.active.set(this.personal ? '/home/videos' : '/home/shadowing'));
    effect(() => {
      if (this.personal?.invalidated())
        untracked(() => {
          this.polls.forEach((p) => p.unsubscribe());
          this.polls.clear();
          this.recorder()?.cancel();
          this.samplePlayer()?.pause();
          this.clearDraft();
          this.histories.set(new Map());
          this.lesson.set(null);
          this.sentences.set([]);
          this.isLoading.set(false);
          this.loadError.set('personal.errors.auth');
        });
    });
    effect((onCleanup) => {
      if (!this.listOpen() && !this.confirmDialog()) return;
      const previous = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
      onCleanup(() => (document.body.style.overflow = previous));
    });
    this.transloco
      .selectTranslate('shadowing.practiceTitle')
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((title) => this.title.setTitle(`${title} — TN English`));
    effect(() => {
      if (this.lesson() && !this.personal)
        this.studyTracker.bind(
          'SHADOWING',
          String(this.lesson()!.id),
          !this.isLoading() && !this.loadError(),
        );
    });
    effect(() => {
      const index = this.currentIndex();
      const rail = this.railEl()?.nativeElement;
      const row = rail?.querySelector<HTMLElement>(`[data-idx="${index}"]`);
      this.listOpen();
      if (!row || !rail) return;
      // Only scroll the rail itself, never scrollIntoView (which also moves the document).
      const top = row.offsetTop - rail.offsetTop;
      if (top < rail.scrollTop) rail.scrollTop = top;
      else if (top + row.offsetHeight > rail.scrollTop + rail.clientHeight)
        rail.scrollTop = top + row.offsetHeight - rail.clientHeight;
    });
    this.notificationService.notifications$
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((notification) => {
        if (
          this.personal ||
          !this.sentences().some((sentence) => sentence.id === notification.sentenceId)
        )
          return;
        this.refreshAttempt(notification.attemptId);
      });
    this.destroyRef.onDestroy(() => {
      this.resolveConfirm(false);
      this.polls.forEach((poll) => poll.unsubscribe());
      this.polls.clear();
      if (!this.personal) this.notificationService.disconnect();
      this.recorder()?.cancel();
      this.samplePlayer()?.pause();
      this.revokeRecording();
    });
  }

  ngOnInit(): void {
    if (!this.personal) this.notificationService.connect();
    this.loadScoringOptions();
    this.loadLesson();
  }

  loadScoringOptions(): void {
    this.scoringOptionsError.set(false);
    this.shadowingService
      .getScoringOptions()
      .pipe(timeout(15000), takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (response) => {
          const opts = response.data ?? null;
          this.scoringOptions.set(opts);
          this.scoringOptionsError.set(!opts);
          if (!opts) return;
          if (!opts.premium || !opts.azureAvailable) {
            this.selectedScorer.set('whisper');
            return;
          }
          this.premiumPromptOpen.set(false);
          const stored = this.readStoredScorer();
          if (stored === 'whisper' && opts.whisperAvailable) {
            this.selectedScorer.set('whisper');
          } else if (stored === 'azure' || !opts.whisperAvailable) {
            this.selectedScorer.set('azure');
          } else {
            // Tài khoản Premium có Azure khả dụng và chưa tự chọn Whisper: ưu tiên Azure.
            this.selectedScorer.set('azure');
          }
        },
        error: () => {
          this.scoringOptions.set(null);
          this.scoringOptionsError.set(true);
        },
      });
  }

  chooseScorer(scorer: ShadowingScorer): void {
    if (this.isSubmitting() || this.isPending() || this.microphoneBusy()) return;
    const opts = this.scoringOptions();
    if (scorer === 'azure') {
      if (opts && !opts.premium) {
        this.premiumPromptOpen.set(true);
        return;
      }
      if (!opts?.azureAvailable) return;
      this.premiumPromptOpen.set(false);
      this.selectedScorer.set('azure');
      this.saveStoredScorer('azure');
      return;
    }
    if (opts && !opts.whisperAvailable) return;
    this.premiumPromptOpen.set(false);
    this.selectedScorer.set('whisper');
    this.saveStoredScorer('whisper');
  }

  dismissPremiumPrompt(): void {
    this.premiumPromptOpen.set(false);
  }

  openPremiumUpgrade(): void {
    this.premiumPromptOpen.set(false);
    void this.router.navigate(['/home/premium']);
  }

  loadLesson(): void {
    const id = this.personal
      ? 1
      : this.feedbackPreview
        ? 41
        : Number(this.route.snapshot.paramMap.get('id'));
    if (!Number.isSafeInteger(id) || id <= 0) {
      this.loadError.set('shadowing.invalidLesson');
      this.isLoading.set(false);
      return;
    }
    this.isLoading.set(true);
    this.loadError.set(null);
    this.shadowingService
      .getShadowingContent(id)
      .pipe(timeout(20000), takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (response) => {
          const lesson = response.data;
          if (!lesson?.sentences?.length) {
            this.loadError.set('shadowing.emptyLesson');
            this.isLoading.set(false);
            return;
          }
          this.lesson.set(lesson);
          this.sentences.set([...lesson.sentences].sort((a, b) => a.orderIndex - b.orderIndex));
          this.currentIndex.set(
            this.personal ? Math.min(this.personal.resumeIndex(), lesson.sentences.length - 1) : 0,
          );
          if (!lesson.youtubeUrl && !this.personal?.videoUrl() && lesson.audioUrl)
            this.playbackMode.set('audio');
          if (!lesson.audioUrl && lesson.youtubeUrl) this.playbackMode.set('video');
          this.isLoading.set(false);
          this.loadHistory(this.currentSentence()!.id);
          this.loadLessonScores();
        },
        error: () => {
          this.loadError.set('shadowing.flow.lessonLoadError');
          this.isLoading.set(false);
        },
      });
  }

  selectSentence(index: number): void {
    if (index < 0 || index >= this.sentences().length || this.navigationLocked()) return;
    if (index === this.currentIndex()) {
      this.closeList();
      return;
    }
    if (!this.needsDiscardConfirm()) {
      this.applySelectSentence(index);
      return;
    }
    void this.confirmDiscardAsync().then((confirmed) => {
      if (!confirmed || this.navigationLocked() || index < 0 || index >= this.sentences().length)
        return;
      this.applySelectSentence(index);
    });
  }
  private applySelectSentence(index: number): void {
    this.samplePlayer()?.pause();
    this.recordingPlayer()?.pause();
    this.clearDraft();
    this.suppressAutoRestore = false;
    this.currentIndex.set(index);
    this.personal?.progress(index);
    this.submitError.set(null);
    this.historyError.set(false);
    this.currentAttempt.set(this.history().find((attempt) => attempt.status === 'PENDING') ?? null);
    this.closeList(false);
    this.loadHistory(this.currentSentence()!.id);
    this.focusSentence();
  }
  nextSentence(): void {
    this.selectSentence(this.currentIndex() + 1);
  }
  previousSentence(): void {
    this.selectSentence(this.currentIndex() - 1);
  }
  sentenceScore(id: number): number | null {
    const score = this.sentenceScores().get(id);
    return score == null ? null : Math.round(score);
  }
  replaySample(): void {
    this.recordingPlayer()?.pause();
    this.samplePlayer()?.replay();
  }
  isPracticed(sentence: DictationSentenceResponse): boolean {
    return !!this.histories()
      .get(sentence.id)
      ?.some((attempt) => attempt.status === 'COMPLETED');
  }
  setPlaybackMode(mode: PlaybackMode): void {
    if (this.navigationLocked() || mode === this.playbackMode()) return;
    if ((mode === 'audio' && !this.audioSrc()) || (mode === 'video' && !this.videoId())) return;
    this.samplePlayer()?.pause();
    this.playbackMode.set(mode);
    try {
      if (!this.feedbackPreview) localStorage.setItem(PLAYBACK_MODE_KEY, mode);
    } catch {
      /* privacy mode */
    }
  }
  onRecordingStarting(): void {
    this.samplePlayer()?.pause();
    this.recordingPlayer()?.pause();
    this.suppressAutoRestore = true;
    this.currentAttempt.set(null);
    this.submitError.set(null);
    this.draftSentenceId = this.currentSentence()?.id ?? null;
  }
  onRecorderState(state: RecorderState): void {
    this.recorderState.set(state);
  }
  onRecordingReady(recording: ShadowingRecording): void {
    if (this.draftSentenceId !== this.currentSentence()?.id) return;
    this.revokeRecording();
    this.recording.set(recording);
    this.recordingPlaybackUrl.set(URL.createObjectURL(recording.blob));
    this.focusStage();
  }
  onRecorderCleared(): void {
    this.recording.set(null);
    this.revokeRecording();
  }
  resetRecording(): void {
    if (this.navigationLocked()) return;
    if (!this.needsDiscardConfirm()) {
      this.applyResetRecording();
      return;
    }
    void this.confirmDiscardAsync().then((confirmed) => {
      if (!confirmed || this.navigationLocked()) return;
      this.applyResetRecording();
    });
  }
  private applyResetRecording(): void {
    this.suppressAutoRestore = true;
    this.clearDraft();
    this.currentAttempt.set(null);
    this.submitError.set(null);
    this.focusRecordingControl();
  }
  submitAttempt(): void {
    const sentence = this.currentSentence();
    const recording = this.recording();
    if (!sentence || !recording || !this.canSubmit()) return;
    this.samplePlayer()?.pause();
    this.recordingPlayer()?.pause();
    this.submissionBaseline = new Set(this.history().map((attempt) => attempt.id));
    this.submissionDurationMs = recording.durationMs;
    this.isSubmitting.set(true);
    this.submitError.set(null);
    // POST is non-idempotent: never retry automatically, even on a timeout.
    this.shadowingService
      .submitAttempt({
        sentenceId: sentence.id,
        lessonId: this.lesson()!.id,
        blob: recording.blob,
        durationMs: recording.durationMs,
        scorer: this.selectedScorer(),
      })
      .pipe(timeout(60000), takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (response) => {
          this.isSubmitting.set(false);
          if (!response.data) {
            this.markSubmissionUncertain();
            return;
          }
          this.draftAttemptId.set(response.data.id);
          this.receiveAttempt(response.data);
          if (this.currentSentence()?.id === sentence.id)
            this.currentAttempt.set(this.findAttempt(response.data.id) ?? response.data);
          this.focusStage();
        },
        error: (error) => {
          this.isSubmitting.set(false);
          const status = error?.status;
          if (!status || status === 408 || status >= 500) {
            this.markSubmissionUncertain();
            return;
          }
          if (status === 403) {
            this.submitError.set('shadowingPractice.azurePremiumRequired');
            this.premiumPromptOpen.set(true);
            this.loadScoringOptions();
          } else
            this.submitError.set(
              status === 429 || error?.error?.code === 429
                ? 'shadowing.dailyLimit'
                : 'shadowing.submitError',
            );
          this.focusStage();
        },
      });
  }

  private markSubmissionUncertain(): void {
    this.submissionUncertain.set(true);
    this.submitError.set('shadowing.flow.submissionUncertain');
    this.focusStage();
    this.reloadHistory();
  }
  reloadHistory(): void {
    const id = this.currentSentence()?.id;
    if (id) this.loadHistory(id);
  }

  private loadHistory(sentenceId: number): void {
    const request = (this.historyRequests.get(sentenceId) ?? 0) + 1;
    this.historyRequests.set(sentenceId, request);
    const revision = this.revisions.get(sentenceId) ?? 0;
    if (this.currentSentence()?.id === sentenceId) {
      this.historyLoading.set(true);
      this.historyError.set(false);
    }
    this.shadowingService
      .getHistory(sentenceId, 10)
      .pipe(timeout(15000), takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (response) => {
          if (this.historyRequests.get(sentenceId) !== request) return;
          const rows = response.data ?? [];
          this.storeHistory(sentenceId, rows, revision !== (this.revisions.get(sentenceId) ?? 0));
          this.scoreLoadErrors.update((errors) => {
            const next = new Set(errors);
            next.delete(sentenceId);
            return next;
          });
          if (this.currentSentence()?.id !== sentenceId) return;
          this.historyLoading.set(false);
          this.restoreHistorySelection(rows);
        },
        error: () => {
          if (this.historyRequests.get(sentenceId) !== request) return;
          this.scoreLoadErrors.update((errors) => new Set(errors).add(sentenceId));
          if (this.currentSentence()?.id === sentenceId) {
            this.historyLoading.set(false);
            this.historyError.set(true);
          }
        },
      });
  }

  private restoreHistorySelection(rows: readonly ShadowingAttempt[]): void {
    if (this.submissionUncertain()) {
      const recovered = rows.find(
        (attempt) =>
          !this.submissionBaseline.has(attempt.id) &&
          attempt.durationMs === this.submissionDurationMs,
      );
      if (recovered) {
        this.draftAttemptId.set(recovered.id);
        this.submissionUncertain.set(false);
        this.submitError.set(null);
        this.currentAttempt.set(this.findAttempt(recovered.id) ?? recovered);
      }
      return;
    }
    if (this.recording() || this.microphoneBusy()) return;
    const selected = this.currentAttempt();
    this.currentAttempt.set(
      selected
        ? (this.history().find((row) => row.id === selected.id) ?? null)
        : this.suppressAutoRestore
          ? null
          : (this.history().find((attempt) => attempt.status === 'PENDING') ?? null),
    );
  }

  loadLessonScores(): void {
    if (this.scoresLoading()) return;
    this.scoresLoading.set(true);
    const ids = this.sentences()
      .map((sentence) => sentence.id)
      .filter((id) => id !== this.currentSentence()?.id);
    if (this.scoreLoadErrors().has(this.currentSentence()?.id ?? 0)) this.reloadHistory();
    from(ids)
      .pipe(
        mergeMap((id) => {
          const revision = this.revisions.get(id) ?? 0;
          return this.shadowingService.getHistory(id, 10).pipe(
            timeout(15000),
            map((response) => ({ id, revision, rows: response.data ?? [], failed: false })),
            catchError(() => of({ id, revision, rows: [] as ShadowingAttempt[], failed: true })),
          );
        }, 4),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (row) => {
          if (row.failed) this.scoreLoadErrors.update((errors) => new Set(errors).add(row.id));
          else {
            this.storeHistory(row.id, row.rows, row.revision !== (this.revisions.get(row.id) ?? 0));
            this.scoreLoadErrors.update((errors) => {
              const next = new Set(errors);
              next.delete(row.id);
              return next;
            });
          }
        },
        complete: () => this.scoresLoading.set(false),
      });
  }

  private storeHistory(sentenceId: number, rows: readonly ShadowingAttempt[], merge = false): void {
    const previous = this.histories().get(sentenceId) ?? [];
    const byId = new Map<number, ShadowingAttempt>();
    for (const row of rows) {
      if (this.deletedAttempts.has(row.id)) continue;
      const cached = previous.find((attempt) => attempt.id === row.id);
      byId.set(
        row.id,
        row.status === 'PENDING' && cached && cached.status !== 'PENDING' ? cached : row,
      );
    }
    if (merge)
      for (const row of previous) {
        const incoming = byId.get(row.id);
        // A stale PENDING must not downgrade a completed WebSocket/REST result.
        if (!incoming || (incoming.status === 'PENDING' && row.status !== 'PENDING'))
          byId.set(row.id, row);
      }
    const sorted = [...byId.values()]
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt) || b.id - a.id)
      .slice(0, 10);
    this.revisions.set(sentenceId, (this.revisions.get(sentenceId) ?? 0) + 1);
    this.histories.update((current) => new Map(current).set(sentenceId, sorted));
    sorted.filter((row) => row.status === 'PENDING').forEach((row) => this.watchAttempt(row.id));
  }

  private receiveAttempt(attempt: ShadowingAttempt): void {
    if (
      this.deletedAttempts.has(attempt.id) ||
      !this.sentences().some((sentence) => sentence.id === attempt.sentenceId)
    )
      return;
    const existing = this.findAttempt(attempt.id);
    if (existing?.status !== 'PENDING' && existing && attempt.status === 'PENDING') return;
    this.revisions.set(attempt.sentenceId, (this.revisions.get(attempt.sentenceId) ?? 0) + 1);
    this.storeHistory(attempt.sentenceId, [attempt], true);
    if (this.currentAttempt()?.id === attempt.id) {
      const finished = this.currentAttempt()?.status === 'PENDING' && attempt.status !== 'PENDING';
      this.currentAttempt.set(attempt);
      // Do not steal focus from another control when a background result arrives.
      if (
        finished &&
        (document.activeElement?.closest('.pending-state') ||
          document.activeElement === this.stageControl()?.nativeElement)
      )
        this.focusStage();
    }
    if (attempt.status !== 'PENDING') {
      this.polls.get(attempt.id)?.unsubscribe();
      this.polls.delete(attempt.id);
    }
  }
  private findAttempt(id: number): ShadowingAttempt | undefined {
    for (const rows of this.histories().values()) {
      const found = rows.find((row) => row.id === id);
      if (found) return found;
    }
    return undefined;
  }
  private watchAttempt(id: number): void {
    if (this.polls.has(id) || this.pollExhausted().has(id)) return;
    const poll = timer(2000, 3000)
      .pipe(
        take(40),
        exhaustMap(() =>
          this.shadowingService.getAttempt(id).pipe(
            timeout(10000),
            map((response) => response.data ?? null),
            catchError(() => of(null)),
          ),
        ),
        takeWhile((attempt) => !attempt || attempt.status === 'PENDING', true),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (attempt) => {
          if (attempt) this.receiveAttempt(attempt);
        },
        complete: () => {
          this.polls.delete(id);
          if (this.findAttempt(id)?.status === 'PENDING')
            this.pollExhausted.update((ids) => new Set(ids).add(id));
        },
      });
    this.polls.set(id, poll);
  }
  refreshAttempt(id: number): void {
    this.shadowingService
      .getAttempt(id)
      .pipe(timeout(15000), takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (response) => {
          if (!response.data) return;
          if (
            this.currentAttempt()?.id === id &&
            this.submitError() === 'shadowing.flow.statusError'
          )
            this.submitError.set(null);
          this.receiveAttempt(response.data);
        },
        error: () => {
          if (this.currentAttempt()?.id === id) this.submitError.set('shadowing.flow.statusError');
        },
      });
  }
  showAttempt(attempt: ShadowingAttempt): void {
    if (this.navigationLocked()) return;
    if (this.currentAttempt()?.id === attempt.id) {
      this.focusStage();
      return;
    }
    if (!this.needsDiscardConfirm()) {
      this.applyShowAttempt(attempt);
      return;
    }
    void this.confirmDiscardAsync().then((confirmed) => {
      if (!confirmed || this.navigationLocked()) return;
      this.applyShowAttempt(attempt);
    });
  }
  private applyShowAttempt(attempt: ShadowingAttempt): void {
    this.suppressAutoRestore = false;
    this.samplePlayer()?.pause();
    this.clearDraft();
    this.currentAttempt.set(attempt);
    this.submitError.set(null);
    this.focusStage();
  }
  deleteAttempt(attempt: ShadowingAttempt): void {
    if (this.navigationLocked() || attempt.status === 'PENDING') return;
    void this.askConfirm({
      titleKey: 'shadowingPractice.confirmDeleteTitle',
      messageKey: 'shadowing.flow.deleteConfirm',
      confirmKey: 'shadowingPractice.confirmDeleteAction',
      cancelKey: 'shadowingPractice.cancel',
      danger: true,
    }).then((confirmed) => {
      if (!confirmed || this.navigationLocked() || attempt.status === 'PENDING') return;
      this.executeDeleteAttempt(attempt);
    });
  }
  private executeDeleteAttempt(attempt: ShadowingAttempt): void {
    this.deletingId.set(attempt.id);
    this.recordingPlayer()?.pause();
    this.shadowingService
      .deleteAttempt(attempt.id)
      .pipe(timeout(15000), takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.deletingId.set(null);
          this.deletedAttempts.add(attempt.id);
          this.revisions.set(attempt.sentenceId, (this.revisions.get(attempt.sentenceId) ?? 0) + 1);
          const remaining = (this.histories().get(attempt.sentenceId) ?? []).filter(
            (row) => row.id !== attempt.id,
          );
          this.storeHistory(attempt.sentenceId, remaining);
          if (this.currentAttempt()?.id === attempt.id) {
            this.clearDraft();
            this.currentAttempt.set(remaining[0] ?? null);
            this.focusStage();
          }
          this.loadHistory(attempt.sentenceId);
        },
        error: () => {
          this.deletingId.set(null);
          this.submitError.set('shadowing.deleteError');
          this.loadHistory(attempt.sentenceId);
        },
      });
  }

  private clearDraft(): void {
    this.recordingPlayer()?.pause();
    this.recording.set(null);
    this.submissionUncertain.set(false);
    this.draftAttemptId.set(null);
    this.draftSentenceId = null;
    this.revokeRecording();
    this.recorder()?.reset(false);
  }
  private revokeRecording(): void {
    const url = this.recordingPlaybackUrl();
    if (url) URL.revokeObjectURL(url);
    this.recordingPlaybackUrl.set(null);
  }
  private needsDiscardConfirm(): boolean {
    return Boolean((this.recording() && !this.currentAttempt()) || this.submissionUncertain());
  }
  private askConfirm(dialog: PracticeConfirmDialog): Promise<boolean> {
    if (this.confirmResolver) return Promise.resolve(false);
    this.confirmOpener =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    this.confirmDialog.set(dialog);
    afterNextRender(() => this.confirmCancelBtn()?.nativeElement.focus({ preventScroll: true }), {
      injector: this.injector,
    });
    return new Promise<boolean>((resolve) => {
      this.confirmResolver = resolve;
    });
  }
  resolveConfirm(accepted: boolean): void {
    if (!this.confirmDialog() && !this.confirmResolver) return;
    this.confirmDialog.set(null);
    const resolve = this.confirmResolver;
    this.confirmResolver = null;
    const opener = this.confirmOpener;
    this.confirmOpener = null;
    resolve?.(accepted);
    if (!accepted && opener?.isConnected) {
      afterNextRender(() => opener.focus({ preventScroll: true }), { injector: this.injector });
    }
  }
  private confirmDiscardAsync(): Promise<boolean> {
    if (!this.needsDiscardConfirm()) return Promise.resolve(true);
    return this.askConfirm({
      titleKey: 'shadowingPractice.confirmDiscardTitle',
      messageKey: this.submissionUncertain()
        ? 'shadowing.flow.discardUncertain'
        : 'shadowing.flow.discardRecording',
      confirmKey: 'shadowingPractice.confirmDiscardAction',
      cancelKey: 'shadowingPractice.keepPracticing',
      danger: true,
    });
  }
  canLeave(): boolean | Promise<boolean> {
    if (this.navigationLocked()) {
      return this.askConfirm({
        titleKey: 'shadowingPractice.confirmLeaveTitle',
        messageKey: 'shadowing.flow.leaveBusy',
        confirmKey: 'shadowingPractice.confirmLeaveAction',
        cancelKey: 'shadowingPractice.keepPracticing',
        danger: true,
      });
    }
    if (this.needsDiscardConfirm()) return this.confirmDiscardAsync();
    return true;
  }
  @HostListener('window:beforeunload', ['$event'])
  beforeUnload(event: BeforeUnloadEvent): void {
    if (this.navigationLocked() || (this.recording() && !this.currentAttempt())) {
      event.preventDefault();
      event.returnValue = '';
    }
  }
  @HostListener('window:keydown', ['$event'])
  onKeydown(event: KeyboardEvent): void {
    if (this.confirmDialog()) {
      if (event.key === 'Escape') {
        event.preventDefault();
        this.resolveConfirm(false);
      }
      return;
    }
    // Native transcript dialog owns Escape and keyboard scrolling while modal.
    if (this.transcriptReader()?.dialog()?.nativeElement.open) return;
    if (event.key === 'Escape') {
      if (this.listOpen()) {
        event.preventDefault();
        this.closeList();
      } else if (this.optionsMenu()?.nativeElement.open) {
        event.preventDefault();
        this.closeOptions(true);
      }
      return;
    }
    if (
      event.repeat ||
      event.ctrlKey ||
      event.metaKey ||
      event.altKey ||
      event.shiftKey ||
      this.drawerOpen() ||
      this.listOpen() ||
      this.optionsMenu()?.nativeElement.open
    )
      return;
    const target = event.target as HTMLElement | null;
    // Starting recording focuses its Stop button; R must still stop it there.
    if (
      event.key.toLowerCase() === 'r' &&
      this.recorder()?.isRecording() &&
      target?.closest('.record-action')
    ) {
      event.preventDefault();
      this.recorder()?.stop();
      return;
    }
    if (
      target?.closest(
        'button,input,textarea,a,select,summary,[contenteditable="true"],[role="slider"],[role="dialog"],.transcript-viewport',
      )
    )
      return;
    if (event.code === 'Space') {
      event.preventDefault();
      this.samplePlayer()?.toggle();
    } else if (event.key.toLowerCase() === 'r') {
      event.preventDefault();
      if (this.recorder()?.isRecording()) this.recorder()?.stop();
      else if (!this.recording() && !this.currentAttempt() && !this.navigationLocked())
        void this.recorder()?.start();
    } else if (event.key === 'ArrowRight') {
      event.preventDefault();
      this.nextSentence();
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault();
      this.previousSentence();
    }
  }
  openList(): void {
    this.closeOptions();
    this.listOpener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    this.listOpen.set(true);
  }
  closeList(restore = true): void {
    if (!this.listOpen()) return;
    this.listOpen.set(false);
    const opener = this.listOpener;
    this.listOpener = null;
    if (restore)
      afterNextRender(() => opener?.focus({ preventScroll: true }), { injector: this.injector });
  }
  private focusSentence(): void {
    afterNextRender(
      () => {
        const el = this.sentenceHeading()?.nativeElement;
        el?.focus({ preventScroll: true });
        el?.scrollIntoView({ block: 'nearest', behavior: 'instant' });
      },
      { injector: this.injector },
    );
  }
  focusRecordingControl(): void {
    afterNextRender(() => this.stageControl()?.nativeElement.focus(), { injector: this.injector });
  }
  toggleRecording(): void {
    if (this.recorder()?.isRecording()) this.recorder()?.stop();
    else if (!this.navigationLocked() && !this.recording() && !this.currentAttempt())
      void this.recorder()?.start();
  }
  toggleFocus(): void {
    this.focusMode.update((value) => !value);
    this.drawerOpen.set(false);
    this.closeOptions(true);
  }
  toggleLanguage(): void {
    this.transloco.setActiveLang(this.transloco.getActiveLang() === 'vi' ? 'en' : 'vi');
    this.closeOptions(true);
  }
  @HostListener('document:click', ['$event'])
  dismissOptions(event: MouseEvent): void {
    const menu = this.optionsMenu()?.nativeElement;
    if (menu?.open && event.target instanceof Node && !menu.contains(event.target))
      this.closeOptions();
  }
  private closeOptions(restore = false): void {
    const menu = this.optionsMenu()?.nativeElement;
    if (!menu?.open) return;
    menu.open = false;
    if (restore)
      afterNextRender(() => menu.querySelector('summary')?.focus(), { injector: this.injector });
  }
  private focusStage(): void {
    afterNextRender(
      () => {
        const control = this.stageControl()?.nativeElement;
        const target =
          this.resultHeading()?.nativeElement ??
          (control && !control.matches(':disabled') ? control : this.stageRegion()?.nativeElement);
        target?.focus();
      },
      { injector: this.injector },
    );
  }
  goBack(): void {
    if (this.personal) {
      void this.router.navigateByUrl('/home/videos');
      return;
    }
    this.navigationHistory.parent('/home/shadowing');
  }
  formatTime(seconds: number): string {
    const s = Math.max(0, Math.floor(seconds || 0));
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  }
  private mediaUrl(url: string | null | undefined): string | null {
    if (!url) return null;
    if (url.startsWith('/shadowing/catalog-media/')) return `${this.apiBase}${url}`;
    return /^https?:\/\//i.test(url)
      ? url
      : `${this.apiBase}/uploads/${url.replace(/^\/?uploads\//i, '')}`;
  }
  private readonly apiBase = API_CONFIG.baseUrl;
  private readStoredPlaybackMode(): PlaybackMode {
    if (this.feedbackPreview) return 'video';
    try {
      return localStorage.getItem(PLAYBACK_MODE_KEY) === 'video' ? 'video' : 'audio';
    } catch {
      return 'audio';
    }
  }
  private readStoredScorer(): ShadowingScorer | null {
    if (this.feedbackPreview) return null;
    try {
      const value = localStorage.getItem(SCORER_PREF_KEY);
      return value === 'azure' || value === 'whisper' ? value : null;
    } catch {
      return null;
    }
  }
  private saveStoredScorer(scorer: ShadowingScorer): void {
    if (this.feedbackPreview) return;
    try {
      localStorage.setItem(SCORER_PREF_KEY, scorer);
    } catch {
      /* privacy mode */
    }
  }
}
