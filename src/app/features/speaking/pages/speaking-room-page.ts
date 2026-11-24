import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { TranslocoDirective } from '@jsverse/transloco';
import { WordCaptureDirective } from '../../wordlist/capture/word-capture.directive';
import { ActiveStudyTracker } from '../../home/services/active-study-tracker';
import { SpeakingApi } from '../speaking.api';
import { SpeakingSessionCoordinator } from '../speaking-session.coordinator';
import { SpeakingSession, SpeakingTurn } from '../speaking.models';

@Component({
  selector: 'app-speaking-room-page', standalone: true,
  imports: [FormsModule, RouterLink, TranslocoDirective, WordCaptureDirective],
  providers: [SpeakingSessionCoordinator, ActiveStudyTracker],
  changeDetection: ChangeDetectionStrategy.OnPush, templateUrl: './speaking-room-page.html',
})
export class SpeakingRoomPage {
  private readonly api = inject(SpeakingApi);
  private readonly destroy = inject(DestroyRef);
  private readonly tracker = inject(ActiveStudyTracker);
  readonly coordinator = inject(SpeakingSessionCoordinator);
  readonly session = signal<SpeakingSession | null>(null);
  readonly turns = signal<SpeakingTurn[]>([]);
  readonly text = signal('');
  readonly preview = signal('');
  readonly correction = signal('');
  readonly mode = signal<'REALTIME' | 'TURN_BASED'>('TURN_BASED');
  readonly error = signal('');
  readonly busy = signal(false);
  readonly recording = signal<'idle' | 'pending' | 'recording' | 'transcribing'>('idle');
  readonly selectedTurn = signal('');
  readonly remainingSeconds = signal(0);
  readonly pollingEnded = signal(false);
  readonly effectiveMode = computed(() => this.coordinator.phase() === 'TURN_BASED' ? 'TURN_BASED' : this.mode());
  private recorder?: MediaRecorder;
  private recordStream?: MediaStream;
  private recordTimer = 0;
  private recordGeneration = 0;
  private playback?: HTMLAudioElement;
  private playbackUrl = '';
  private alive = true;
  private finishing = false;
  private pendingAnswer?: { key: string; expectedVersion: number; inputMode: 'VOICE' | 'TEXT'; text: string };
  private statusTimer = 0;
  private watchAttempts = 0;
  private watching = false;
  private serverOffset = 0;
  private deadlineClosing = false;

  constructor() {
    const id = inject(ActivatedRoute).snapshot.paramMap.get('id') ?? '';
    this.api.session(id).pipe(takeUntilDestroyed(this.destroy)).subscribe({
      next: session => { this.acceptSession(session); this.load(); this.scheduleWatch(); },
      error: () => this.error.set('load'),
    });
    const clock = window.setInterval(() => this.tick(), 1000);
    this.destroy.onDestroy(() => {
      this.alive = false;
      window.clearInterval(clock);
      window.clearTimeout(this.statusTimer);
      this.discardRecord();
      this.stopPlayback();
      this.coordinator.cleanup();
    });
  }
  private acceptSession(value: SpeakingSession) {
    this.session.set(value);
    this.mode.set(value.mode);
    const server = Date.parse(value.serverNow);
    if (Number.isFinite(server)) this.serverOffset = server - Date.now();
    this.tracker.bind('SPEAKING', value.id, value.status === 'IN_PROGRESS' && !this.finishing);
    if (value.status !== 'IN_PROGRESS') { this.discardRecord(); this.coordinator.cleanup(); }
    this.tick();
  }
  private tick() {
    const session = this.session();
    const deadline = session?.deadlineAt ? Date.parse(session.deadlineAt) : NaN;
    const left = Number.isFinite(deadline) ? Math.max(0, Math.ceil((deadline - Date.now() - this.serverOffset) / 1000)) : 0;
    this.remainingSeconds.set(left);
    if (session?.status === 'IN_PROGRESS' && Number.isFinite(deadline) && left === 0 && !this.deadlineClosing) {
      this.deadlineClosing = true;
      this.discardRecord();
      this.tracker.bind('SPEAKING', session.id, false);
      void this.coordinator.stop().finally(() => { if (this.alive) this.refresh(); });
    }
  }
  start() {
    const session = this.session();
    if (!session || session.status !== 'READY' || this.busy()) return;
    this.busy.set(true);
    this.api.start(session.id).pipe(takeUntilDestroyed(this.destroy)).subscribe({
      next: value => {
        this.acceptSession(value);
        this.error.set('');
        this.load();
        this.busy.set(false);
        if (value.mode === 'REALTIME') void this.connect(value);
      },
      error: () => { this.busy.set(false); this.error.set('startError'); },
    });
  }
  private async connect(session: SpeakingSession) {
    if (this.busy() || !this.alive || this.finishing) return;
    this.busy.set(true);
    try { await this.coordinator.startRealtime(session); }
    catch { if (this.alive) this.error.set('realtime'); }
    finally { if (this.alive) { this.busy.set(false); this.refresh(); } }
  }
  load() {
    const session = this.session();
    if (!session) return;
    this.api.conversation(session.id).pipe(takeUntilDestroyed(this.destroy)).subscribe({
      next: value => {
        this.turns.set(value.turns);
        this.session.update(item => item ? { ...item, conversationVersion: Math.max(item.conversationVersion, value.conversationVersion) } : item);
      },
      error: () => this.error.set('load'),
    });
  }
  recover() {
    const session = this.session();
    if (!session || session.status !== 'IN_PROGRESS' || this.busy() || this.finishing) return;
    if (this.effectiveMode() === 'REALTIME') void this.connect(session);
    else this.load();
  }
  async record() {
    if (this.recording() !== 'idle' || this.busy() || this.finishing || this.session()?.status !== 'IN_PROGRESS') return;
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') { this.error.set('practiceUnavailable'); return; }
    const generation = ++this.recordGeneration;
    this.recording.set('pending');
    let stream: MediaStream | undefined;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!this.alive || this.finishing || generation !== this.recordGeneration) { stream.getTracks().forEach(track => track.stop()); return; }
      const recorder = new MediaRecorder(stream);
      const chunks: Blob[] = [];
      this.recordStream = stream;
      this.recorder = recorder;
      recorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
      recorder.onerror = () => { this.discardRecord(); this.error.set('mic'); };
      recorder.onstop = () => {
        stream?.getTracks().forEach(track => track.stop());
        window.clearTimeout(this.recordTimer);
        if (!this.alive || this.finishing || generation !== this.recordGeneration) return;
        this.recorder = undefined;
        this.recordStream = undefined;
        const session = this.session();
        const blob = new Blob(chunks, { type: recorder.mimeType });
        if (!session || !blob.size || blob.size > 8_000_000) { this.recording.set('idle'); this.error.set('stt'); return; }
        this.recording.set('transcribing');
        this.api.transcribe(session.id, blob).pipe(takeUntilDestroyed(this.destroy)).subscribe({
          next: value => { if (generation === this.recordGeneration && !this.finishing) { this.preview.set(value.text); this.recording.set('idle'); } },
          error: () => { if (generation === this.recordGeneration) { this.error.set('stt'); this.recording.set('idle'); } },
        });
      };
      recorder.start();
      this.recording.set('recording');
      this.error.set('');
      this.recordTimer = window.setTimeout(() => this.stopRecord(), 90000);
    } catch {
      stream?.getTracks().forEach(track => track.stop());
      if (this.alive && generation === this.recordGeneration) { this.discardRecord(); this.error.set('mic'); }
    }
  }
  stopRecord() {
    window.clearTimeout(this.recordTimer);
    if (this.recording() === 'pending') { this.discardRecord(); return; }
    if (this.recorder?.state === 'recording') this.recorder.stop();
  }
  private discardRecord() {
    this.recordGeneration++;
    window.clearTimeout(this.recordTimer);
    const recorder = this.recorder;
    this.recorder = undefined;
    if (recorder?.state === 'recording') recorder.stop();
    this.recordStream?.getTracks().forEach(track => track.stop());
    this.recordStream = undefined;
    this.recording.set('idle');
  }
  submit(mode: 'VOICE' | 'TEXT') {
    const session = this.session();
    const value = (mode === 'TEXT' ? this.text() : this.preview()).trim();
    if (!session || session.status !== 'IN_PROGRESS' || this.finishing || !value || this.busy() || this.recording() !== 'idle') return;
    // Keep an uncertain request frozen: editing is disabled until it is resolved or explicitly abandoned.
    this.pendingAnswer ??= { key: crypto.randomUUID(), expectedVersion: session.conversationVersion, inputMode: mode, text: value };
    const request = this.pendingAnswer;
    this.busy.set(true);
    this.api.answer(session.id, request, request.key).pipe(takeUntilDestroyed(this.destroy)).subscribe({
      next: result => {
        this.busy.set(false);
        this.pendingAnswer = undefined;
        if (result.failed || !result.assistantTurnId) { this.error.set('answer'); this.load(); return; }
        this.session.update(item => item ? { ...item, conversationVersion: Math.max(item.conversationVersion, result.conversationVersion) } : item);
        this.text.set(''); this.preview.set(''); this.error.set('');
        this.load();
        this.playReply(session.id, result.assistantTurnId);
      },
      error: () => { this.error.set('answerRetry'); this.busy.set(false); this.load(); },
    });
  }
  hasPendingAnswer() { return !!this.pendingAnswer; }
  discardAnswer() {
    if (this.busy()) return;
    this.pendingAnswer = undefined;
    this.error.set('');
    this.load();
  }
  private playReply(id: string, turnId: string) {
    this.api.turnAudio(id, turnId).pipe(takeUntilDestroyed(this.destroy)).subscribe({
      next: blob => {
        if (this.finishing || !this.alive) return;
        this.stopPlayback();
        const url = URL.createObjectURL(blob);
        const audio = new Audio(url);
        this.playbackUrl = url; this.playback = audio;
        const release = () => { if (this.playback === audio) this.stopPlayback(); else URL.revokeObjectURL(url); };
        audio.onended = release;
        audio.onerror = () => { release(); this.error.set('tts'); };
        void audio.play().catch(() => { release(); if (this.alive) this.error.set('tts'); });
      },
      error: () => this.error.set('tts'),
    });
  }
  private stopPlayback() {
    if (this.playback) { this.playback.onended = null; this.playback.onerror = null; this.playback.pause(); }
    this.playback = undefined;
    if (this.playbackUrl) URL.revokeObjectURL(this.playbackUrl);
    this.playbackUrl = '';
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
    this.api.correct(session.id, turnId, this.correction()).pipe(takeUntilDestroyed(this.destroy)).subscribe({
      next: () => { this.correction.set(''); this.selectedTurn.set(''); this.load(); }, error: () => this.error.set('answer'),
    });
  }
  finish() {
    const session = this.session();
    if (!session || session.status !== 'IN_PROGRESS' || this.busy() || this.finishing) return;
    this.finishing = true;
    this.tracker.bind('SPEAKING', session.id, false);
    this.discardRecord(); this.stopPlayback(); this.busy.set(true);
    void this.coordinator.stop().then(sync => {
      if (!this.alive) return;
      if (sync === 'INCOMPLETE') this.error.set('sync');
      this.api.finish(session.id, sync === 'INCOMPLETE').pipe(takeUntilDestroyed(this.destroy)).subscribe({
        next: value => { this.busy.set(false); this.acceptSession(value); this.refresh(); },
        error: () => { this.finishing = false; this.busy.set(false); this.error.set('finishError'); this.refresh(); },
      });
    }).catch(() => { if (this.alive) { this.finishing = false; this.busy.set(false); this.error.set('finishError'); } });
  }
  private watch() {
    const session = this.session();
    window.clearTimeout(this.statusTimer);
    if (!this.alive || !session || this.watching) return;
    this.watching = true;
    this.api.session(session.id).pipe(takeUntilDestroyed(this.destroy)).subscribe({
      next: value => {
        this.watching = false;
        this.acceptSession(value);
        if (['FINISHING', 'SCORING'].includes(value.status)) {
          if (++this.watchAttempts < 12) this.statusTimer = window.setTimeout(() => this.watch(), 3000);
          else this.pollingEnded.set(true);
        }
      },
      error: () => { this.watching = false; this.error.set('load'); this.pollingEnded.set(true); },
    });
  }
}
