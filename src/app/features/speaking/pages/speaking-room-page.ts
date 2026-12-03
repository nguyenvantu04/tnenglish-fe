import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subscription, timeout } from 'rxjs';
import { FormsModule } from '@angular/forms';
import { NgTemplateOutlet } from '@angular/common';
import { A11yModule } from '@angular/cdk/a11y';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { TranslocoDirective } from '@jsverse/transloco';
import { HomeSidebarComponent } from '../../home/components/home-sidebar/home-sidebar';
import { LanguageSwitcherComponent } from '../../../shared/components/language-switcher/language-switcher';
import { MascotComponent } from '../../../shared/components/mascot/mascot';
import { StrokeIcon } from '../../../shared/components/stroke-icon/stroke-icon';
import { WordCaptureDirective } from '../../wordlist/capture/word-capture.directive';
import { QuickDictionaryService } from '../../wordlist/dictionary/quick-dictionary.service';
import { ActiveStudyTracker } from '../../home/services/active-study-tracker';
import { SpeakingApi } from '../speaking.api';
import { SpeakingDeviceVoices } from '../audio/speaking-device-voices';
import { SpeakingSessionCoordinator } from '../speaking-session.coordinator';
import {
  SpeakingCorrection,
  SpeakingObjectiveProgress,
  SpeakingOptions,
  SpeakingSession,
  SpeakingTurn,
} from '../speaking.models';

@Component({
  selector: 'app-speaking-room-page',
  standalone: true,
  imports: [
    FormsModule,
    NgTemplateOutlet,
    A11yModule,
    RouterLink,
    TranslocoDirective,
    WordCaptureDirective,
    HomeSidebarComponent,
    LanguageSwitcherComponent,
    MascotComponent,
    StrokeIcon,
  ],
  providers: [SpeakingSessionCoordinator, ActiveStudyTracker],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './speaking-room-page.html',
})
export class SpeakingRoomPage {
  private readonly api = inject(SpeakingApi);
  private readonly deviceVoices = inject(SpeakingDeviceVoices);
  private readonly router = inject(Router);
  private readonly destroy = inject(DestroyRef);
  private readonly tracker = inject(ActiveStudyTracker);
  readonly coordinator = inject(SpeakingSessionCoordinator);
  readonly dictionary = inject(QuickDictionaryService);

  readonly drawer = signal(false);
  readonly mobilePanelOpen = signal(false);
  readonly endAction = signal<'finish' | 'cancel' | null>(null);
  readonly modalOpen = computed(() => this.mobilePanelOpen() || this.endAction() !== null);
  readonly sessionActive = computed(() =>
    ['READY', 'IN_PROGRESS'].includes(this.session()?.status ?? ''),
  );
  readonly evaluationPending = computed(
    () =>
      !!this.objectiveProgress()?.evaluationPending &&
      ['IN_PROGRESS', 'FINISHING', 'SCORING'].includes(this.session()?.status ?? ''),
  );
  readonly showTypedInput = signal(false);
  readonly vocabSupportOpen = signal(true);
  readonly feedbackTiming = signal<'turn' | 'end'>('turn');

  readonly options = signal<SpeakingOptions | null>(null);
  readonly session = signal<SpeakingSession | null>(null);
  readonly turns = signal<SpeakingTurn[]>([]);
  readonly objectiveProgress = signal<SpeakingObjectiveProgress | null>(null);
  readonly hint = signal<{ objective: string; phrase: string; remaining: number } | null>(null);
  readonly hintBusy = signal(false);
  readonly hintAvailableAt = signal(0);
  readonly hintCooldown = signal(0);
  readonly text = signal('');
  readonly preview = signal('');
  readonly originalTranscript = signal('');
  readonly transcriptEdited = computed(
    () => !!this.originalTranscript() && this.preview().trim() !== this.originalTranscript(),
  );
  readonly canRetryTranscription = signal(false);
  private transcriptionId?: string;
  private pendingTranscription?: { audio: Blob; key: string; generation: number };
  readonly correction = signal('');
  readonly mode = signal<'REALTIME' | 'TURN_BASED'>('TURN_BASED');
  readonly error = signal('');
  readonly busy = signal(false);
  readonly recording = signal<'idle' | 'pending' | 'recording' | 'transcribing'>('idle');
  readonly selectedTurn = signal('');
  readonly remainingSeconds = signal(0);
  readonly pollingEnded = signal(false);

  readonly effectiveMode = computed(() =>
    this.coordinator.phase() === 'TURN_BASED' ? 'TURN_BASED' : this.mode(),
  );
  readonly currentPhase = computed(() =>
    this.effectiveMode() === 'TURN_BASED' ? 'TURN_BASED' : this.coordinator.phase(),
  );
  readonly formattedClock = computed(() => {
    const total = Math.max(0, this.remainingSeconds());
    const mins = Math.floor(total / 60);
    const secs = total % 60;
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  });
  readonly voiceInitial = computed(() =>
    (this.session()?.voiceName || 'A').charAt(0).toUpperCase(),
  );
  readonly achievedGoalsCount = computed(
    () => this.objectiveProgress()?.items.filter((item) => item.status === 'ACHIEVED').length ?? 0,
  );
  readonly totalGoalsCount = computed(() => this.objectiveProgress()?.items.length ?? 0);
  readonly progressPercent = computed(() => {
    const total = this.totalGoalsCount();
    if (!total) return 0;
    return Math.round((this.achievedGoalsCount() / total) * 100);
  });
  readonly allCorrections = computed<SpeakingCorrection[]>(() => [
    ...new Map(
      this.turns()
        .flatMap((turn) => turn.evaluation?.corrections ?? [])
        .map((fix) => [JSON.stringify([fix.turnId, fix.type, fix.original, fix.correction]), fix]),
    ).values(),
  ]);
  readonly turnFeedbackNotes = computed(() =>
    this.turns()
      .filter((turn) => !!turn.evaluation?.feedback)
      .map((turn) => ({ id: turn.id, feedback: turn.evaluation!.feedback })),
  );
  readonly visibleTurns = computed(() => {
    const list = this.turns();
    if (!list.length) return list;
    const last = list[list.length - 1];
    if (
      last.inputMode !== 'SYSTEM' ||
      this.effectiveMode() !== 'REALTIME' ||
      this.session()?.status !== 'IN_PROGRESS'
    ) {
      return list;
    }
    if (last.spoken) {
      return list;
    }
    const streamText = this.coordinator.openingStreamText();
    if (streamText) {
      return [
        ...list.slice(0, -1),
        { ...last, text: streamText, streaming: !this.coordinator.openingSpoken() },
      ];
    }
    return list.slice(0, -1);
  });
  readonly displayTurns = computed<(SpeakingTurn & { renderKey: string; liveOnly?: boolean })[]>(
    () => {
      const committed = this.visibleTurns().map((turn) => ({
        ...turn,
        renderKey: this.coordinator.renderKeyFor(turn.id),
        liveOnly: false,
      }));
      const live = this.coordinator.turns().map((turn) => ({
        ...turn,
        renderKey: turn.renderKey ?? turn.id,
        liveOnly: true,
      }));
      return [...committed, ...live];
    },
  );
  readonly userTurnCount = computed(
    () =>
      this.turns().filter((t) => t.role === 'USER').length +
      this.coordinator.turns().filter((t) => t.role === 'USER').length,
  );

  private recorder?: MediaRecorder;
  private recordStream?: MediaStream;
  private recordTimer = 0;
  private recordGeneration = 0;
  private playback?: HTMLAudioElement;
  private playbackUrl = '';
  private playbackGeneration = 0;
  private playbackRequest?: Subscription;
  private playbackTimer = 0;
  readonly playbackActive = signal(false);
  readonly playbackNotice = signal('');
  private alive = true;
  private finishing = false;
  private pendingAnswer?: {
    key: string;
    expectedVersion: number;
    inputMode: 'VOICE' | 'TEXT';
    text: string;
    transcriptionId?: string;
  };
  private statusTimer = 0;
  private watchAttempts = 0;
  private watching = false;
  private serverOffset = 0;
  private deadlineClosing = false;
  private lastScrollSignature = '';

  constructor() {
    const id = inject(ActivatedRoute).snapshot.paramMap.get('id') ?? '';
    try {
      const saved = sessionStorage.getItem('tn_speaking_fb_' + id);
      if (saved === 'end' || saved === 'turn') this.feedbackTiming.set(saved);
    } catch {
      // Storage is optional; use per-turn feedback when unavailable.
    }

    effect(() => {
      const serverTurns = this.coordinator.serverTurns();
      if (serverTurns.length) this.turns.set(serverTurns);
      const progress = this.coordinator.serverProgress();
      if (progress) this.objectiveProgress.set(progress);
    });

    effect(() => {
      const items = this.displayTurns();
      const signature = items.map((t) => `${t.renderKey}:${t.text?.length ?? 0}`).join('|');
      if (signature !== this.lastScrollSignature) {
        const prevCount = this.lastScrollSignature ? this.lastScrollSignature.split('|').length : 0;
        const addedBubble = items.length > prevCount;
        this.lastScrollSignature = signature;
        window.requestAnimationFrame(() => {
          const box = document.getElementById('speaking-chat-messages');
          if (!box) return;
          const nearBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 140;
          if (addedBubble || nearBottom) {
            box.scrollTop = box.scrollHeight;
          }
        });
      }
    });

    this.api
      .options()
      .pipe(takeUntilDestroyed(this.destroy))
      .subscribe({
        next: (opt) => this.options.set(opt),
        error: () => {},
      });
    this.api
      .session(id)
      .pipe(takeUntilDestroyed(this.destroy))
      .subscribe({
        next: (session) => {
          this.acceptSession(session);
          this.load();
          this.scheduleWatch();
        },
        error: () => this.error.set('load'),
      });
    const desktop = window.matchMedia('(min-width: 1024px)');
    const closeMobilePanel = () => {
      if (desktop.matches) this.mobilePanelOpen.set(false);
    };
    desktop.addEventListener('change', closeMobilePanel);
    const clock = window.setInterval(() => this.tick(), 1000);
    this.destroy.onDestroy(() => {
      this.alive = false;
      desktop.removeEventListener('change', closeMobilePanel);
      window.clearInterval(clock);
      window.clearTimeout(this.statusTimer);
      this.discardRecord();
      this.stopPlayback();
      this.coordinator.cleanup();
    });
  }

  confirmEnd() {
    const action = this.endAction();
    this.endAction.set(null);
    if (action === 'finish') this.finish();
    else if (action === 'cancel') this.cancelSession();
  }

  closePanels() {
    this.mobilePanelOpen.set(false);
    this.endAction.set(null);
  }

  toggleFeedbackTiming() {
    const next = this.feedbackTiming() === 'turn' ? 'end' : 'turn';
    this.feedbackTiming.set(next);
    const id = this.session()?.id;
    if (id) {
      try {
        sessionStorage.setItem('tn_speaking_fb_' + id, next);
      } catch {
        // The preference still applies to this page without persistence.
      }
    }
  }

  inputLabelKey(inputMode: string): string {
    if (inputMode === 'SYSTEM') return 'speaking.inputOpeningLabel';
    if (inputMode === 'TEXT') return 'speaking.inputTextLabel';
    return 'speaking.inputVoiceLabel';
  }

  openCorrection(turn: SpeakingTurn) {
    if (this.selectedTurn() === turn.id) {
      this.selectedTurn.set('');
      this.correction.set('');
      return;
    }
    this.selectedTurn.set(turn.id);
    this.correction.set(turn.learnerCorrection ?? turn.text ?? '');
  }

  private acceptSession(value: SpeakingSession) {
    const prev = this.session();
    this.session.set({
      ...value,
      learnerBrief: value.learnerBrief ?? prev?.learnerBrief,
      learnerRole: value.learnerRole ?? prev?.learnerRole,
      partnerRole: value.partnerRole ?? prev?.partnerRole,
      vocabulary: value.vocabulary ?? prev?.vocabulary,
      samplePhrases: value.samplePhrases ?? prev?.samplePhrases,
    });
    if (value.objectiveProgress) this.objectiveProgress.set(value.objectiveProgress);
    this.mode.set(value.mode);
    if (value.mode === 'TURN_BASED' && !this.options()?.sttEnabled) {
      this.showTypedInput.set(true);
    }
    const server = Date.parse(value.serverNow);
    if (Number.isFinite(server)) this.serverOffset = server - Date.now();
    this.tracker.bind(
      'SPEAKING',
      value.id,
      value.status === 'IN_PROGRESS' && value.purpose !== 'ADMIN_TEST' && !this.finishing,
    );
    if (value.status !== 'IN_PROGRESS') {
      this.stopPlayback();
      this.discardRecord();
      this.coordinator.cleanup();
    }
    this.tick();
  }

  private tick() {
    const session = this.session();
    const deadline = session?.deadlineAt ? Date.parse(session.deadlineAt) : NaN;
    const left = Number.isFinite(deadline)
      ? Math.max(0, Math.ceil((deadline - Date.now() - this.serverOffset) / 1000))
      : 0;
    this.remainingSeconds.set(left);
    this.hintCooldown.set(Math.max(0, Math.ceil((this.hintAvailableAt() - Date.now()) / 1000)));
    if (
      session?.status === 'IN_PROGRESS' &&
      Number.isFinite(deadline) &&
      left === 0 &&
      !this.deadlineClosing
    ) {
      this.deadlineClosing = true;
      this.discardRecord();
      this.tracker.bind('SPEAKING', session.id, false);
      void this.coordinator.stop().finally(() => {
        if (this.alive) this.refresh();
      });
    }
  }

  start() {
    const session = this.session();
    if (!session || session.status !== 'READY' || this.busy()) return;
    this.busy.set(true);
    this.api
      .start(session.id)
      .pipe(takeUntilDestroyed(this.destroy))
      .subscribe({
        next: (value) => {
          this.acceptSession(value);
          this.error.set('');
          this.load();
          this.busy.set(false);
          if (value.mode === 'REALTIME') void this.connect(value);
        },
        error: () => {
          this.busy.set(false);
          this.error.set('startError');
        },
      });
  }

  private async connect(session: SpeakingSession) {
    if (!this.alive || this.finishing) return;
    try {
      await this.coordinator.startRealtime(session);
    } catch {
      if (this.alive) this.error.set('realtime');
    } finally {
      if (this.alive) this.refresh();
    }
  }

  load() {
    const session = this.session();
    if (!session) return;
    this.api
      .conversation(session.id)
      .pipe(takeUntilDestroyed(this.destroy))
      .subscribe({
        next: (value) => {
          this.turns.set(value.turns);
          if (value.objectiveProgress) this.objectiveProgress.set(value.objectiveProgress);
          this.coordinator.syncServerConversation(value.turns, value.objectiveProgress ?? null);
          this.session.update((item) =>
            item
              ? {
                  ...item,
                  conversationVersion: Math.max(
                    item.conversationVersion,
                    value.conversationVersion,
                  ),
                }
              : item,
          );
        },
        error: () => this.error.set('load'),
      });
  }

  async recover() {
    const session = this.session();
    if (!session || session.status !== 'IN_PROGRESS' || this.busy() || this.finishing) return;
    if (this.effectiveMode() !== 'REALTIME') {
      this.load();
      return;
    }
    this.busy.set(true);
    this.error.set('');
    try {
      await this.connect(session);
    } finally {
      if (this.alive) this.busy.set(false);
    }
  }

  cancelSession() {
    const session = this.session();
    if (!session || session.status !== 'READY' || this.busy()) return;
    this.busy.set(true);
    this.api
      .cancel(session.id)
      .pipe(takeUntilDestroyed(this.destroy))
      .subscribe({
        next: () => {
          this.busy.set(false);
          void this.router.navigate(['/home/speaking']);
        },
        error: () => {
          this.busy.set(false);
          this.error.set('finishError');
        },
      });
  }

  switchToTextFallback() {
    const session = this.session();
    if (!session || session.status !== 'IN_PROGRESS' || this.busy() || this.finishing) return;
    this.busy.set(true);
    this.error.set('');
    void this.coordinator
      .stop()
      .then((sync) => {
        if (!this.alive) return;
        if (sync === 'INCOMPLETE') {
          this.busy.set(false);
          this.error.set('sync');
          return;
        }
        this.api
          .fallback(session.id)
          .pipe(takeUntilDestroyed(this.destroy))
          .subscribe({
            next: (value) => {
              this.busy.set(false);
              this.coordinator.error.set('');
              this.acceptSession(value);
              this.showTypedInput.set(true);
              this.load();
            },
            error: () => {
              this.busy.set(false);
              this.error.set('fallback');
            },
          });
      })
      .catch(() => {
        if (this.alive) {
          this.busy.set(false);
          this.error.set('sync');
        }
      });
  }

  switchToRealtime() {
    const session = this.session();
    if (
      !session ||
      session.status !== 'IN_PROGRESS' ||
      this.busy() ||
      this.finishing ||
      this.hasPendingAnswer() ||
      this.recording() !== 'idle' ||
      !this.options()?.realtimeEnabled
    )
      return;
    this.busy.set(true);
    this.stopPlayback();
    this.error.set('');
    this.api
      .returnToRealtime(session.id)
      .pipe(takeUntilDestroyed(this.destroy))
      .subscribe({
        next: (value) => {
          this.discardRecord();
          this.coordinator.phase.set('CONNECTING');
          this.coordinator.error.set('');
          this.acceptSession(value);
          this.load();
          void this.connect(value).finally(() => {
            if (this.alive) this.busy.set(false);
          });
        },
        error: () => {
          this.busy.set(false);
          this.error.set('returnToRealtime');
        },
      });
  }

  private speakDeviceText(text: string, generation: number) {
    if (!this.playbackCurrent(generation)) return;
    this.releaseAudio();
    this.playbackNotice.set(this.deviceVoices.missing(this.session()?.id)
      ? 'deviceVoiceMissing' : 'deviceVoiceNotice');
    if (!text.trim() || !('speechSynthesis' in window)) {
      this.playbackActive.set(false);
      this.playbackNotice.set('audioUnavailable');
      return;
    }
    try {
      const utter = new SpeechSynthesisUtterance(text);
      utter.lang = 'en-US';
      utter.rate = 0.98;
      const voice = this.deviceVoices.resolve(this.session()?.id);
      if (voice) {
        utter.voice = voice;
        utter.lang = voice.lang;
      }
      utter.onend = () => {
        if (this.playbackCurrent(generation)) this.playbackActive.set(false);
      };
      utter.onerror = (event) => {
        if (!this.playbackCurrent(generation)) return;
        this.playbackActive.set(false);
        this.playbackNotice.set(event.error === 'not-allowed' ? 'audioGestureRequired' : 'audioUnavailable');
      };
      this.playbackActive.set(true);
      window.speechSynthesis.speak(utter);
    } catch {
      this.playbackActive.set(false);
      this.playbackNotice.set('audioUnavailable');
    }
  }

  replayReply(turnId: string, text: string | null | undefined) {
    const session = this.session();
    if (!session || this.effectiveMode() !== 'TURN_BASED' || this.finishing) return;
    this.playReply(session.id, turnId, text ?? '');
  }

  onTypedKeydown(event: KeyboardEvent) {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      this.submit('TEXT');
    }
  }

  topicQuestionSteps(total: number | undefined): number[] {
    const count = Math.max(0, Math.min(10, total ?? 0));
    return Array.from({ length: count }, (_, idx) => idx + 1);
  }

  async record() {
    if (
      this.recording() !== 'idle' ||
      this.busy() ||
      this.hasPendingAnswer() ||
      this.finishing ||
      this.session()?.status !== 'IN_PROGRESS'
    )
      return;
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      this.error.set('practiceUnavailable');
      return;
    }
    this.stopPlayback();
    const generation = ++this.recordGeneration;
    this.pendingTranscription = undefined;
    this.canRetryTranscription.set(false);
    this.clearTranscript();
    this.recording.set('pending');
    let stream: MediaStream | undefined;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!this.alive || this.finishing || generation !== this.recordGeneration) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      const recorder = new MediaRecorder(stream);
      const chunks: Blob[] = [];
      this.recordStream = stream;
      this.recorder = recorder;
      recorder.ondataavailable = (event) => {
        if (event.data.size) chunks.push(event.data);
      };
      recorder.onerror = () => {
        this.discardRecord();
        this.error.set('mic');
      };
      recorder.onstop = () => {
        stream?.getTracks().forEach((track) => track.stop());
        window.clearTimeout(this.recordTimer);
        if (!this.alive || this.finishing || generation !== this.recordGeneration) return;
        this.recorder = undefined;
        this.recordStream = undefined;
        const session = this.session();
        const blob = new Blob(chunks, { type: recorder.mimeType });
        if (!session || !blob.size || blob.size > 8_000_000) {
          this.recording.set('idle');
          this.error.set('stt');
          return;
        }
        this.pendingTranscription = { audio: blob, key: crypto.randomUUID(), generation };
        this.retryTranscription();
      };
      recorder.start();
      this.recording.set('recording');
      this.error.set('');
      this.recordTimer = window.setTimeout(() => this.stopRecord(), 90000);
    } catch {
      stream?.getTracks().forEach((track) => track.stop());
      if (this.alive && generation === this.recordGeneration) {
        this.discardRecord();
        this.error.set('mic');
      }
    }
  }

  retryTranscription() {
    const session = this.session();
    const request = this.pendingTranscription;
    if (
      !session ||
      session.status !== 'IN_PROGRESS' ||
      !request ||
      this.recording() === 'transcribing' ||
      this.busy() ||
      this.finishing ||
      this.hasPendingAnswer()
    )
      return;
    this.recording.set('transcribing');
    this.canRetryTranscription.set(false);
    this.api
      .transcribe(session.id, request.audio, request.key)
      .pipe(takeUntilDestroyed(this.destroy))
      .subscribe({
        next: (value) => {
          if (!this.alive || request.generation !== this.recordGeneration || this.finishing) return;
          this.transcriptionId = value.transcriptionId;
          this.originalTranscript.set(value.text);
          this.preview.set(value.text);
          this.pendingTranscription = undefined;
          this.recording.set('idle');
          this.error.set('');
        },
        error: () => {
          if (!this.alive || request.generation !== this.recordGeneration || this.finishing) return;
          this.error.set('stt');
          this.recording.set('idle');
          this.canRetryTranscription.set(true);
        },
      });
  }

  private clearTranscript() {
    this.transcriptionId = undefined;
    this.originalTranscript.set('');
    this.preview.set('');
  }

  stopRecord() {
    window.clearTimeout(this.recordTimer);
    if (this.recording() === 'pending') {
      this.discardRecord();
      return;
    }
    if (this.recorder?.state === 'recording') this.recorder.stop();
  }

  private discardRecord() {
    this.recordGeneration++;
    this.pendingTranscription = undefined;
    this.canRetryTranscription.set(false);
    window.clearTimeout(this.recordTimer);
    const recorder = this.recorder;
    this.recorder = undefined;
    if (recorder?.state === 'recording') recorder.stop();
    this.recordStream?.getTracks().forEach((track) => track.stop());
    this.recordStream = undefined;
    this.recording.set('idle');
  }

  submit(mode: 'VOICE' | 'TEXT') {
    const session = this.session();
    const value = (mode === 'TEXT' ? this.text() : this.preview()).trim();
    if (
      !session ||
      session.status !== 'IN_PROGRESS' ||
      this.finishing ||
      !value ||
      this.busy() ||
      this.recording() !== 'idle'
    )
      return;
    if (!this.pendingAnswer && mode === 'VOICE' && !this.transcriptionId) return;
    this.pendingAnswer ??= {
      key: crypto.randomUUID(),
      expectedVersion: session.conversationVersion,
      inputMode: mode,
      text: value,
      transcriptionId: mode === 'VOICE' ? this.transcriptionId : undefined,
    };
    const request = this.pendingAnswer;
    this.stopPlayback();
    const replyGeneration = this.playbackGeneration;
    this.busy.set(true);
    this.api
      .answer(session.id, request, request.key)
      .pipe(takeUntilDestroyed(this.destroy))
      .subscribe({
        next: (result) => {
          this.busy.set(false);
          this.pendingAnswer = undefined;
          if (request.transcriptionId) this.clearTranscript();
          if (result.failed || !result.assistantTurnId) {
            this.text.set('');
            this.preview.set('');
            this.error.set('answerSavedNoReply');
            this.load();
            return;
          }
          this.session.update((item) =>
            item
              ? {
                  ...item,
                  conversationVersion: Math.max(
                    item.conversationVersion,
                    result.conversationVersion,
                  ),
                }
              : item,
          );
          this.text.set('');
          this.preview.set('');
          if (this.options()?.sttEnabled) {
            this.showTypedInput.set(false);
          }
          this.error.set('');
          this.load();
          if (replyGeneration === this.playbackGeneration && !this.finishing && this.effectiveMode() === 'TURN_BASED') {
            this.playReply(session.id, result.assistantTurnId, result.assistantText ?? '');
          }
        },
        error: () => {
          this.error.set('answerRetry');
          this.busy.set(false);
          this.load();
        },
      });
  }

  hasPendingAnswer() {
    return !!this.pendingAnswer;
  }

  discardAnswer() {
    if (this.busy()) return;
    if (this.pendingAnswer?.transcriptionId) this.clearTranscript();
    this.pendingAnswer = undefined;
    this.error.set('');
    this.load();
  }

  private playbackCurrent(generation: number) {
    return this.alive && !this.finishing && generation === this.playbackGeneration && this.effectiveMode() === 'TURN_BASED';
  }

  private playReply(id: string, turnId: string, text: string) {
    this.stopPlayback();
    const generation = this.playbackGeneration;
    if (!this.playbackCurrent(generation)) return;
    this.playbackActive.set(true);
    if (!this.options()?.ttsEnabled) {
      this.speakDeviceText(text, generation);
      return;
    }
    // One bounded request; never allow a late server response to overlap the device fallback.
    this.playbackRequest = this.api.turnAudio(id, turnId)
      .pipe(timeout(12000), takeUntilDestroyed(this.destroy))
      .subscribe({
        next: (blob) => {
          if (!this.playbackCurrent(generation)) return;
          if (!blob.size) { this.speakDeviceText(text, generation); return; }
          const url = URL.createObjectURL(blob);
          const audio = new Audio(url);
          this.playbackUrl = url;
          this.playback = audio;
          let settled = false;
          const fallback = () => {
            if (settled || !this.playbackCurrent(generation)) return;
            settled = true;
            this.speakDeviceText(text, generation);
          };
          audio.onended = () => {
            if (!this.playbackCurrent(generation)) return;
            settled = true;
            this.releaseAudio();
            this.playbackActive.set(false);
          };
          audio.onerror = fallback;
          this.playbackTimer = window.setTimeout(fallback, 8000);
          void audio.play().then(() => {
            if (settled || !this.playbackCurrent(generation)) return;
            window.clearTimeout(this.playbackTimer);
            this.playbackTimer = 0;
            this.playbackNotice.set('configuredVoiceNotice');
          }).catch((error: unknown) => {
            if (settled || !this.playbackCurrent(generation)) return;
            if (error instanceof DOMException && error.name === 'NotAllowedError') {
              settled = true;
              this.releaseAudio();
              this.playbackActive.set(false);
              this.playbackNotice.set('audioGestureRequired');
            } else fallback();
          });
        },
        error: () => this.speakDeviceText(text, generation),
      });
  }

  private releaseAudio() {
    window.clearTimeout(this.playbackTimer);
    this.playbackTimer = 0;
    if (this.playback) {
      this.playback.onended = null;
      this.playback.onerror = null;
      this.playback.pause();
      this.playback.removeAttribute('src');
      this.playback.load();
    }
    this.playback = undefined;
    if (this.playbackUrl) URL.revokeObjectURL(this.playbackUrl);
    this.playbackUrl = '';
  }

  stopPlayback() {
    ++this.playbackGeneration;
    this.playbackRequest?.unsubscribe();
    this.playbackRequest = undefined;
    this.releaseAudio();
    this.playbackActive.set(false);
    this.playbackNotice.set('');
    if ('speechSynthesis' in window) {
      try { window.speechSynthesis.cancel(); } catch { /* Device speech is optional. */ }
    }
  }

  refresh() {
    if (!this.alive || this.watching) return;
    this.watchAttempts = 0;
    this.pollingEnded.set(false);
    this.watch();
  }

  private scheduleWatch() {
    if (['FINISHING', 'SCORING'].includes(this.session()?.status ?? '')) this.refresh();
  }

  saveCorrection(turnId: string) {
    const session = this.session();
    if (!session || !this.correction().trim() || this.busy()) return;
    this.api
      .correct(session.id, turnId, this.correction())
      .pipe(takeUntilDestroyed(this.destroy))
      .subscribe({
        next: () => {
          this.correction.set('');
          this.selectedTurn.set('');
          this.load();
        },
        error: () => this.error.set('answer'),
      });
  }

  nextQuestion() {
    const session = this.session();
    if (
      !session?.currentQuestion?.id ||
      !session.currentQuestion.hasNext ||
      this.busy() ||
      this.hasPendingAnswer() ||
      this.recording() !== 'idle'
    )
      return;
    this.busy.set(true);
    this.api
      .nextQuestion(session.id, session.currentQuestion.id)
      .pipe(takeUntilDestroyed(this.destroy))
      .subscribe({
        next: (value) => {
          this.busy.set(false);
          if (this.effectiveMode() === 'REALTIME') {
            this.coordinator.expectSystemPrompt();
          }
          this.acceptSession(value);
          this.load();
        },
        error: () => {
          this.busy.set(false);
          this.error.set('answer');
        },
      });
  }

  requestHint() {
    const session = this.session();
    if (
      !session ||
      session.status !== 'IN_PROGRESS' ||
      this.finishing ||
      this.hintBusy() ||
      Date.now() < this.hintAvailableAt()
    )
      return;
    this.hintBusy.set(true);
    this.hintAvailableAt.set(Date.now() + 20000);
    this.hintCooldown.set(20);
    this.api
      .hint(session.id)
      .pipe(takeUntilDestroyed(this.destroy))
      .subscribe({
        next: (value) => {
          if (!this.finishing) this.hint.set(value);
          this.hintBusy.set(false);
        },
        error: () => {
          this.hintBusy.set(false);
          this.error.set('hintError');
        },
      });
  }

  finish(objectivesConfirmed = false) {
    const session = this.session();
    if (!session || session.status !== 'IN_PROGRESS' || this.busy() || this.finishing) return;
    this.finishing = true;
    this.tracker.bind('SPEAKING', session.id, false);
    this.discardRecord();
    this.stopPlayback();
    this.busy.set(true);
    if (this.coordinator.isWebRtcMode()) {
      this.coordinator.freezeForFinish();
      this.api
        .finish(session.id, false, objectivesConfirmed)
        .pipe(takeUntilDestroyed(this.destroy))
        .subscribe({
          next: (value) => {
            this.acceptSession(value);
            void this.coordinator.stop().finally(() => {
              if (!this.alive) return;
              this.busy.set(false);
              void this.router.navigate(['/home/speaking/sessions', session.id, 'report']);
            });
          },
          error: () => {
            this.finishing = false;
            this.busy.set(false);
            this.error.set('finishError');
            this.refresh();
          },
        });
      return;
    }
    void this.coordinator
      .stop()
      .then((sync) => {
        if (!this.alive) return;
        if (sync === 'INCOMPLETE') this.error.set('sync');
        if (objectivesConfirmed && sync === 'INCOMPLETE') {
          this.finishing = false;
          this.busy.set(false);
          this.load();
          this.refresh();
          return;
        }
        this.api
          .finish(session.id, sync === 'INCOMPLETE', objectivesConfirmed)
          .pipe(takeUntilDestroyed(this.destroy))
          .subscribe({
            next: (value) => {
              this.busy.set(false);
              this.acceptSession(value);
              void this.router.navigate(['/home/speaking/sessions', session.id, 'report']);
            },
            error: () => {
              this.finishing = false;
              this.busy.set(false);
              this.error.set('finishError');
              this.refresh();
            },
          });
      })
      .catch(() => {
        if (this.alive) {
          this.finishing = false;
          this.busy.set(false);
          this.error.set('finishError');
        }
      });
  }

  private watch() {
    const session = this.session();
    window.clearTimeout(this.statusTimer);
    if (!this.alive || !session || this.watching) return;
    this.watching = true;
    this.api
      .session(session.id)
      .pipe(takeUntilDestroyed(this.destroy))
      .subscribe({
        next: (value) => {
          this.watching = false;
          this.acceptSession(value);
          if (['FINISHING', 'SCORING'].includes(value.status)) {
            if (++this.watchAttempts < 12)
              this.statusTimer = window.setTimeout(() => this.watch(), 3000);
            else this.pollingEnded.set(true);
          }
        },
        error: () => {
          this.watching = false;
          this.error.set('load');
          this.pollingEnded.set(true);
        },
      });
  }
}
