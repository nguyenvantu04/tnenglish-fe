import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { TranslocoDirective } from '@jsverse/transloco';
import { finalize } from 'rxjs';
import { HomeSidebarComponent } from '../../home/components/home-sidebar/home-sidebar';
import { LanguageSwitcherComponent } from '../../../shared/components/language-switcher/language-switcher';
import { StrokeIcon } from '../../../shared/components/stroke-icon/stroke-icon';
import { WordCaptureDirective } from '../../wordlist/capture/word-capture.directive';
import { SpeakingApi } from '../speaking.api';
import {
  SpeakingCorrection,
  SpeakingObjectiveProgress,
  SpeakingObjectiveResult,
  SpeakingReport,
  SpeakingSession,
  SpeakingTurn,
} from '../speaking.models';

@Component({
  selector: 'app-speaking-report-page',
  standalone: true,
  imports: [
    RouterLink,
    TranslocoDirective,
    WordCaptureDirective,
    HomeSidebarComponent,
    LanguageSwitcherComponent,
    StrokeIcon,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './speaking-report-page.html',
})
export class SpeakingReportPage {
  private readonly api = inject(SpeakingApi);
  private readonly destroy = inject(DestroyRef);
  readonly id = inject(ActivatedRoute).snapshot.paramMap.get('id') ?? '';

  readonly drawer = signal(false);
  readonly session = signal<SpeakingSession | null>(null);
  readonly turns = signal<SpeakingTurn[]>([]);
  readonly sessionProgress = signal<SpeakingObjectiveProgress | null>(null);
  readonly report = signal<SpeakingReport | null>(null);
  readonly rubricDimensions = [
    'taskCompletion',
    'intelligibility',
    'grammarAccuracy',
    'vocabularyRange',
    'interactionalCoherence',
  ];
  readonly error = signal('');
  readonly busy = signal(false);
  readonly refreshing = signal(false);
  readonly contextReady = signal(false);
  private readonly sessionContextError = signal(false);
  private readonly conversationContextError = signal(false);
  readonly contextError = computed(
    () => this.sessionContextError() || this.conversationContextError(),
  );
  readonly pollingEnded = signal(false);
  readonly practiceTarget = signal('');
  readonly practiceState = signal<'idle' | 'pending' | 'recording' | 'ready'>('idle');

  readonly userTurnCount = computed(() => this.turns().filter((t) => t.role === 'USER').length);

  readonly resolvedObjectives = computed<Array<SpeakingObjectiveResult & { label: string }>>(() => {
    const repItems = this.report()?.detail?.objectives;
    const progItems = (this.sessionProgress() ?? this.session()?.objectiveProgress)?.items ?? [];
    const titleById = new Map(progItems.map((item) => [item.id, item.title]));
    if (repItems) {
      return repItems.map((item) => ({ ...item, label: titleById.get(item.id) || item.id }));
    }
    return progItems.map((item) => ({ ...item, label: item.title || item.id }));
  });

  readonly achievedObjectivesCount = computed(
    () => this.resolvedObjectives().filter((item) => item.status === 'ACHIEVED').length,
  );

  readonly activeSession = computed(() =>
    ['READY', 'IN_PROGRESS'].includes(this.report()?.sessionStatus ?? this.session()?.status ?? ''),
  );
  readonly cancelledSession = computed(
    () => (this.report()?.sessionStatus ?? this.session()?.status) === 'CANCELLED',
  );
  readonly emptyEndedSession = computed(
    () =>
      this.contextReady() &&
      !this.userTurnCount() &&
      ['COMPLETED', 'SCORING_FAILED', 'CANCELLED'].includes(
        this.report()?.sessionStatus ?? this.session()?.status ?? '',
      ),
  );
  readonly isGenerating = computed(() => {
    const st = this.report()?.status;
    return (
      !this.activeSession() && !this.cancelledSession() && (st === 'PENDING' || st === 'WAITING')
    );
  });
  readonly resultHeading = computed(() => {
    if (this.activeSession()) return 'speaking.resultActiveHeading';
    if (!this.report())
      return this.error() ? 'speaking.resultUnavailableHeading' : 'speaking.resultLoadingHeading';
    if (this.isGenerating()) return 'speaking.resultProcessingHeading';
    if (this.cancelledSession()) return 'speaking.resultCancelledHeading';
    if (this.emptyEndedSession()) return 'speaking.resultEmptyHeading';
    if (this.session()?.endReason === 'USER') return 'speaking.resultEndedHeading';
    return 'speaking.teacherHeading';
  });

  readonly teacherCommentary = computed(
    () => this.report()?.detail?.feedback?.trim() || this.report()?.summary?.trim() || '',
  );

  readonly strengths = computed(() => this.report()?.detail?.strengths ?? []);

  readonly nextStepTip = computed(() => this.report()?.detail?.nextStepTip?.trim() ?? '');

  readonly averageRubricScore = computed<string | null>(() => {
    const scores = this.report()?.detail?.rubricScores;
    if (!scores) return null;
    const values = this.rubricDimensions
      .map((dim) => scores[dim])
      .filter((val): val is number => typeof val === 'number' && Number.isFinite(val));
    if (!values.length) return null;
    const avg = values.reduce((sum, v) => sum + v, 0) / values.length;
    return avg.toFixed(1);
  });

  readonly resolvedCorrections = computed<SpeakingCorrection[]>(() => {
    const repFixes = this.report()?.detail?.corrections;
    if (repFixes) return repFixes;
    return this.turns().flatMap((turn) => turn.evaluation?.corrections ?? []);
  });

  readonly practiceItems = computed<Array<{ turnId: string; text: string }>>(() => {
    const evidence = this.report()?.detail?.evidence;
    if (evidence?.length) return evidence;
    return this.turns()
      .filter((turn) => turn.role === 'USER' && !!turn.text)
      .map((turn) => ({ turnId: turn.id, text: turn.text! }));
  });

  private alive = true;
  private loading = false;
  private attempts = 0;
  private timer = 0;
  private practiceTimer = 0;
  private practiceGeneration = 0;
  private practiceStream?: MediaStream;
  private practiceRecorder?: MediaRecorder;
  private practiceAudio?: HTMLAudioElement;
  private practiceUrl = '';

  constructor() {
    this.loadSessionContext();
    this.load();
    this.destroy.onDestroy(() => {
      this.alive = false;
      window.clearTimeout(this.timer);
      this.clearPractice();
    });
  }

  private loadSessionContext() {
    this.api
      .session(this.id)
      .pipe(takeUntilDestroyed(this.destroy))
      .subscribe({
        next: (value) => {
          this.session.set(value);
          this.sessionContextError.set(false);
          if (value.objectiveProgress) this.sessionProgress.set(value.objectiveProgress);
        },
        error: () => this.sessionContextError.set(true),
      });
    this.api
      .conversation(this.id)
      .pipe(takeUntilDestroyed(this.destroy))
      .subscribe({
        next: (value) => {
          this.turns.set(value.turns);
          this.contextReady.set(true);
          this.conversationContextError.set(false);
          if (value.objectiveProgress) this.sessionProgress.set(value.objectiveProgress);
        },
        error: () => this.conversationContextError.set(true),
      });
  }

  refresh() {
    if (this.loading || this.busy()) return;
    this.attempts = 0;
    this.pollingEnded.set(false);
    this.loadSessionContext();
    this.load();
  }

  private load() {
    if (!this.alive || this.loading || this.busy()) return;
    window.clearTimeout(this.timer);
    this.loading = true;
    this.refreshing.set(true);
    this.api
      .report(this.id)
      .pipe(
        takeUntilDestroyed(this.destroy),
        finalize(() => {
          this.loading = false;
          this.refreshing.set(false);
        }),
      )
      .subscribe({
        next: (value) => {
          this.report.set(value);
          this.error.set('');
          if (this.isGenerating()) {
            if (++this.attempts < 20) {
              const delayMs =
                this.attempts <= 4 ? 700 : Math.min(2500, 700 + (this.attempts - 4) * 350);
              this.timer = window.setTimeout(() => this.load(), delayMs);
            } else {
              this.pollingEnded.set(true);
            }
          } else if (this.attempts > 0) {
            this.loadSessionContext();
          }
        },
        error: () => {
          this.error.set('load');
          this.pollingEnded.set(true);
        },
      });
  }

  retry() {
    if (this.busy() || this.loading || !this.report()?.retryable) return;
    window.clearTimeout(this.timer);
    this.busy.set(true);
    this.api
      .retryReport(this.id)
      .pipe(takeUntilDestroyed(this.destroy))
      .subscribe({
        next: (value) => {
          this.report.set(value);
          this.busy.set(false);
          this.attempts = 0;
          this.pollingEnded.set(false);
          this.error.set('');
          this.load();
        },
        error: () => {
          this.busy.set(false);
          this.error.set('retry');
          this.pollingEnded.set(true);
        },
      });
  }

  async practice(evidenceId: string) {
    if (this.practiceState() === 'pending' || this.practiceState() === 'recording') return;
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      this.error.set('practiceUnavailable');
      return;
    }
    this.clearPractice();
    const generation = this.practiceGeneration;
    this.practiceTarget.set(evidenceId);
    this.practiceState.set('pending');
    let stream: MediaStream | undefined;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!this.alive || generation !== this.practiceGeneration) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      const recorder = new MediaRecorder(stream);
      const chunks: Blob[] = [];
      this.practiceStream = stream;
      this.practiceRecorder = recorder;
      recorder.ondataavailable = (event) => {
        if (event.data.size) chunks.push(event.data);
      };
      recorder.onerror = () => {
        this.clearPractice();
        this.error.set('practiceUnavailable');
      };
      recorder.onstop = () => {
        stream?.getTracks().forEach((track) => track.stop());
        window.clearTimeout(this.practiceTimer);
        if (!this.alive || generation !== this.practiceGeneration) return;
        this.practiceRecorder = undefined;
        this.practiceStream = undefined;
        if (!chunks.length) {
          this.practiceState.set('idle');
          this.error.set('practiceUnavailable');
          return;
        }
        this.practiceUrl = URL.createObjectURL(new Blob(chunks, { type: recorder.mimeType }));
        this.practiceAudio = new Audio(this.practiceUrl);
        this.practiceAudio.onerror = () => {
          this.clearPractice();
          this.error.set('practiceUnavailable');
        };
        this.practiceState.set('ready');
      };
      recorder.start();
      this.practiceState.set('recording');
      this.error.set('');
      this.practiceTimer = window.setTimeout(() => this.stopPractice(), 20000);
    } catch {
      stream?.getTracks().forEach((track) => track.stop());
      if (this.alive && generation === this.practiceGeneration) {
        this.clearPractice();
        this.error.set('mic');
      }
    }
  }

  stopPractice() {
    window.clearTimeout(this.practiceTimer);
    if (this.practiceState() === 'pending') {
      this.clearPractice();
      return;
    }
    if (this.practiceRecorder?.state === 'recording') this.practiceRecorder.stop();
  }

  listenPractice() {
    const audio = this.practiceAudio;
    if (!audio) return;
    audio.currentTime = 0;
    void audio.play().catch(() => {
      if (this.alive && this.practiceAudio === audio) this.error.set('practiceUnavailable');
    });
  }

  private clearPractice() {
    this.practiceGeneration++;
    window.clearTimeout(this.practiceTimer);
    const recorder = this.practiceRecorder;
    this.practiceRecorder = undefined;
    if (recorder?.state === 'recording') recorder.stop();
    this.practiceStream?.getTracks().forEach((track) => track.stop());
    this.practiceStream = undefined;
    this.practiceAudio?.pause();
    this.practiceAudio = undefined;
    if (this.practiceUrl) URL.revokeObjectURL(this.practiceUrl);
    this.practiceUrl = '';
    this.practiceState.set('idle');
  }
}
