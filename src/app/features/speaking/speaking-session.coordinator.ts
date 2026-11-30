import { Injectable, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { downsampleToPcm16, PcmPlayer } from './audio/pcm-audio';
import { GeminiLiveTransport } from './audio/gemini-live-transport';
import { LiveKitTransport, LiveTranscriptSegment, LiveTurnSignal } from './audio/livekit-transport';
import { SpeakingApi } from './speaking.api';
import {
  ClientEvent,
  SpeakingObjectiveProgress,
  SpeakingSession,
  SpeakingTurn,
} from './speaking.models';

interface PendingBatch {
  connectionId: string;
  events: ClientEvent[];
}

interface LiveSegmentState {
  id: string;
  order: number;
  role: 'USER' | 'ASSISTANT';
  text: string;
  final: boolean;
  baseTurnCount: number;
  correlationId?: string;
  interrupted?: boolean;
}

@Injectable()
export class SpeakingSessionCoordinator {
  readonly phase = signal('READY');
  readonly level = signal(0);
  readonly turns = signal<SpeakingTurn[]>([]);
  readonly openingStreamText = signal<string | null>(null);
  readonly openingSpoken = signal(false);
  readonly error = signal('');
  readonly muted = signal(false);
  readonly syncState = signal<'SYNCED' | 'PENDING' | 'INCOMPLETE'>('SYNCED');
  private session?: SpeakingSession;
  private connectionId = '';
  private generation = 0;
  private context?: AudioContext;
  private stream?: MediaStream;
  private source?: MediaStreamAudioSourceNode;
  private worklet?: AudioWorkletNode;
  private player?: PcmPlayer;
  private transport?: GeminiLiveTransport;
  private webRtc?: LiveKitTransport;
  private webRtcMode = false;
  readonly serverTurns = signal<SpeakingTurn[]>([]);
  readonly serverProgress = signal<SpeakingObjectiveProgress | null>(null);
  private readonly liveSegments = new Map<string, LiveSegmentState>();
  private readonly renderKeyByTurnId = new Map<string, string>();
  private readonly correlatedSegIds = new Map<string, string>();
  private readonly committedIds = new Set<string>();
  private liveOrder = 0;
  private greetingSegmentId = '';
  private greetingCorrelationId = '';
  private pendingGreetingText: string | null = null;
  private rafHandle = 0;
  private readonly syncTimers = new Set<number>();
  private evalPollTimer = 0;
  private evalPollAttempts = 0;
  private syncingConversation = false;
  private syncAgain = false;
  private pending: PendingBatch[] = [];
  private sequence = 0;
  private flushing: Promise<void> | null = null;
  private stopped = false;
  private resumeAttempts = 0;
  private opening = false;
  private reconnecting = false;
  private starting = false;
  private lifecycle = 0;
  private heartbeatTimer = 0;
  private heartbeatPending = false;
  private heartbeatFailures = 0;

  constructor(private readonly api: SpeakingApi) {}

  isWebRtcMode(): boolean {
    return this.webRtcMode;
  }

  freezeForFinish(): void {
    window.clearInterval(this.heartbeatTimer);
    window.clearTimeout(this.evalPollTimer);
    this.evalPollTimer = 0;
    if (this.webRtc) void this.webRtc.mute(true).catch(() => undefined);
  }

  expectSystemPrompt() {
    this.greetingSegmentId = '';
    this.greetingCorrelationId = '';
    this.pendingGreetingText = null;
    this.openingStreamText.set(null);
    this.openingSpoken.set(false);
  }

  renderKeyFor(turnId: string): string {
    return this.renderKeyByTurnId.get(turnId) ?? turnId;
  }

  private normalizeUtterance(value: string | null | undefined): string {
    return (value ?? '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
  }

  syncServerConversation(turns: SpeakingTurn[], progress: SpeakingObjectiveProgress | null) {
    const consumed = new Set<string>();

    for (const [key, seg] of this.liveSegments) {
      if (!seg.correlationId) continue;
      const match = turns.find(
        (turn) => !consumed.has(turn.id) && turn.correlationId === seg.correlationId,
      );
      if (match) {
        consumed.add(match.id);
        this.committedIds.add(seg.correlationId);
        if (!this.renderKeyByTurnId.has(match.id)) {
          this.renderKeyByTurnId.set(match.id, seg.id);
        }
        this.liveSegments.delete(key);
      }
    }

    for (const [key, seg] of this.liveSegments) {
      if (seg.correlationId) continue;
      const slice = turns.slice(Math.max(0, seg.baseTurnCount));
      const segNorm = this.normalizeUtterance(seg.text);
      const match = slice.find((turn) => {
        if (consumed.has(turn.id) || turn.role !== seg.role || turn.inputMode === 'SYSTEM' || !segNorm) {
          return false;
        }
        const turnNorm = this.normalizeUtterance(turn.text);
        if (!turnNorm) return false;
        if (turnNorm === segNorm) return true;
        return Boolean(
          turn.interrupted &&
            segNorm.length >= 4 &&
            (segNorm.startsWith(turnNorm) || turnNorm.startsWith(segNorm)),
        );
      });
      if (match) {
        consumed.add(match.id);
        if (!this.renderKeyByTurnId.has(match.id)) {
          this.renderKeyByTurnId.set(match.id, seg.id);
        }
        this.liveSegments.delete(key);
      }
    }

    let latestSystem: SpeakingTurn | undefined;
    for (let i = turns.length - 1; i >= 0; i--) {
      if (turns[i].inputMode === 'SYSTEM') {
        latestSystem = turns[i];
        break;
      }
    }
    if (latestSystem?.spoken || (this.greetingCorrelationId && turns.some((t) => t.correlationId === this.greetingCorrelationId))) {
      this.openingSpoken.set(true);
      this.openingStreamText.set(null);
      this.pendingGreetingText = null;
    }
    this.serverTurns.set(turns);
    if (progress) {
      this.serverProgress.set(progress);
      if (progress.evaluationPending && this.webRtcMode && !this.stopped) {
        this.scheduleEvalPoll(this.generation);
      } else {
        this.evalPollAttempts = 0;
        window.clearTimeout(this.evalPollTimer);
        this.evalPollTimer = 0;
      }
    }
    this.publishLiveTurns();
  }

  async startRealtime(session: SpeakingSession) {
    if (this.starting || this.reconnecting) return;
    this.starting = true;
    this.stopped = true;
    const pending = this.transport?.finish();
    if (pending?.user) void this.enqueue(this.connectionId, 'USER_TRANSCRIPT_FINAL', pending.user);
    if (pending?.assistant)
      void this.enqueue(this.connectionId, 'ASSISTANT_TRANSCRIPT_FINAL', pending.assistant);
    this.cleanup();
    const lifecycle = this.lifecycle;
    const previousConnection = this.session?.id === session.id ? this.connectionId : '';
    if (!previousConnection) this.connectionId = '';
    this.session = session;
    this.stopped = false;
    this.resumeAttempts = 0;
    this.error.set('');
    // Verify microphone access before issuing a server grant or dispatching a realtime worker.
    this.phase.set('CONNECTING');
    if (!(await this.probeMicrophone(lifecycle))) {
      this.starting = false;
      return;
    }
    try {
      const synced = await this.flushUntilSettled();
      if (lifecycle !== this.lifecycle || this.stopped) return;
      if (!synced) {
        this.handleRealtimeFailure('sync');
        return;
      }
      const grant = await firstValueFrom(
        previousConnection
          ? this.api.reconnect(session.id, previousConnection)
          : this.api.grant(session.id),
      );
      if (lifecycle !== this.lifecycle || this.stopped) return;
      await this.open(grant);
    } catch {
      if (lifecycle === this.lifecycle && !this.stopped) this.handleRealtimeFailure();
    } finally {
      this.starting = false;
    }
  }

  async open(grant: import('./speaking.models').RealtimeGrant) {
    this.connectionId = grant.connectionId;
    const generation = ++this.generation;
    this.transport?.close();
    this.transport = undefined;
    this.webRtc?.close();
    this.webRtc = undefined;
    this.webRtcMode = grant.transport === 'WEBRTC_AGENT';
    if (this.webRtcMode) {
      this.expectSystemPrompt();
      this.phase.set('CONNECTING');
      this.webRtc = new LiveKitTransport();
      await this.webRtc.connect(
        grant,
        (value) => {
          if (generation !== this.generation) return;
          this.phase.set(value);
        },
        () => {
          if (generation === this.generation && !this.stopped) this.handleRealtimeFailure();
        },
        (segment) => {
          if (generation === this.generation && !this.stopped) {
            this.handleLiveTranscript(generation, segment);
          }
        },
        (speakerLevel) => {
          if (generation === this.generation && !this.stopped && !this.muted()) {
            this.level.set(speakerLevel);
          }
        },
        (turnSignal) => {
          if (generation === this.generation && !this.stopped) {
            this.handleTurnSignal(generation, turnSignal);
          }
        },
        this.muted(),
      );
      if (generation !== this.generation || this.stopped) return;
      if (this.muted()) await this.webRtc.mute(true);
      if (generation !== this.generation || this.stopped) return;
      this.startHeartbeat(generation);
      return;
    }
    this.transport = new GeminiLiveTransport();
    this.phase.set('CONNECTING');
    this.opening = true;
    try {
      await this.transport.connect(
        grant,
        {
          onSetup: () => {
            if (generation === this.generation) {
              this.phase.set('LIVE');
              this.opening = false;
              this.startHeartbeat(generation);
              void this.capture(generation);
            }
          },
          onAudio: (pcm) => {
            if (generation === this.generation) this.player?.push(pcm);
          },
          onTranscript: (type, text, interrupted) => {
            if (generation === this.generation) {
              if (interrupted) this.player?.stop();
              void this.enqueue(grant.connectionId, type, text);
            }
          },
          onResumption: (handle) => {
            if (generation === this.generation)
              void this.enqueue(grant.connectionId, 'SESSION_RESUMPTION_UPDATED', handle);
          },
          onResumeCleared: () => {
            if (generation === this.generation)
              void this.enqueue(grant.connectionId, 'SESSION_RESUMPTION_CLEARED', '');
          },
          onGoAway: () => {
            if (generation === this.generation && !this.stopped) void this.reconnect(generation);
          },
          onClose: () => {
            if (generation === this.generation && !this.stopped) void this.reconnect(generation);
          },
          onError: () => {
            if (generation === this.generation && !this.stopped) void this.reconnect(generation);
          },
        },
        generation,
      );
    } finally {
      this.opening = false;
    }
  }

  toggleMute() {
    if (this.webRtc && this.phase() === 'MIC_BLOCKED') {
      this.muted.set(false);
      void this.webRtc.mute(false).catch(() => this.error.set('mic'));
      return;
    }
    this.muted.update((value) => !value);
    if (this.webRtc) {
      void this.webRtc.mute(this.muted()).catch(() => this.error.set('mic'));
      return; // WebRTC transport owns readiness; unmute must not override the worker gate.
    }
    if (this.muted()) this.transport?.endAudio();
    if (this.phase() === 'LIVE' || this.phase() === 'MUTED')
      this.phase.set(this.muted() ? 'MUTED' : 'LIVE');
  }

  async enableAudio() {
    try {
      await this.webRtc?.startAudio();
      // The transport reports the actual mic/gate/reconnection state after playback unlock.
    } catch {
      this.error.set('tts');
    }
  }

  async stop(): Promise<'SYNCED' | 'INCOMPLETE'> {
    this.stopped = true;
    this.lifecycle++;
    const pending = this.transport?.finish();
    if (pending?.user) await this.enqueue(this.connectionId, 'USER_TRANSCRIPT_FINAL', pending.user);
    if (pending?.assistant)
      await this.enqueue(this.connectionId, 'ASSISTANT_TRANSCRIPT_FINAL', pending.assistant);
    const synced = await this.flushUntilSettled();
    this.cleanup();
    this.syncState.set(synced ? 'SYNCED' : 'INCOMPLETE');
    return synced ? 'SYNCED' : 'INCOMPLETE';
  }

  cleanup() {
    window.clearInterval(this.heartbeatTimer);
    window.clearTimeout(this.evalPollTimer);
    this.evalPollTimer = 0;
    this.evalPollAttempts = 0;
    this.heartbeatFailures = 0;
    if (this.rafHandle) {
      window.cancelAnimationFrame(this.rafHandle);
      this.rafHandle = 0;
    }
    for (const timer of this.syncTimers) window.clearTimeout(timer);
    this.syncTimers.clear();
    this.syncingConversation = false;
    this.syncAgain = false;
    this.liveSegments.clear();
    this.correlatedSegIds.clear();
    this.committedIds.clear();
    this.liveOrder = 0;
    this.greetingSegmentId = '';
    this.greetingCorrelationId = '';
    this.pendingGreetingText = null;
    this.openingStreamText.set(null);
    this.turns.set([]);
    this.generation++;
    this.lifecycle++;
    this.transport?.close();
    this.transport = undefined;
    this.webRtc?.close();
    this.webRtc = undefined;
    this.player?.stop();
    this.player = undefined;
    this.worklet?.disconnect();
    this.source?.disconnect();
    this.stream?.getTracks().forEach((track) => track.stop());
    const context = this.context;
    this.stream = undefined;
    this.context = undefined;
    this.worklet = undefined;
    this.source = undefined;
    if (context && context.state !== 'closed') void context.close();
  }

  private async capture(generation: number) {
    let stream: MediaStream | undefined;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (generation !== this.generation || this.stopped) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      const context = new AudioContext();
      this.context = context;
      this.stream = stream;
      if (context.state === 'suspended') await context.resume();
      if (generation !== this.generation || this.stopped) return this.releaseStream(stream);
      this.player = new PcmPlayer(context, 24000);
      await context.audioWorklet.addModule('/speaking/pcm-capture-worklet.js');
      if (generation !== this.generation || this.stopped) return this.releaseStream(stream);
      this.source = context.createMediaStreamSource(stream);
      this.worklet = new AudioWorkletNode(context, 'speaking-pcm-capture');
      this.worklet.port.onmessage = (event: MessageEvent<Float32Array>) => {
        if (generation !== this.generation || this.muted() || !this.context) return;
        const samples = event.data;
        this.level.set(
          Math.min(
            100,
            Math.round(
              Math.sqrt(
                samples.reduce((sum, sample) => sum + sample * sample, 0) / samples.length,
              ) * 300,
            ),
          ),
        );
        try {
          this.transport?.sendAudio(downsampleToPcm16(samples, this.context.sampleRate));
        } catch {
          void this.reconnect(generation);
        }
      };
      this.source.connect(this.worklet);
      // Processor leaves its output buffer silent; connecting it keeps capture scheduled.
      this.worklet.connect(context.destination);
    } catch {
      this.releaseStream(stream);
      if (generation === this.generation) this.handleRealtimeFailure('mic');
    }
  }

  private startHeartbeat(generation: number) {
    window.clearInterval(this.heartbeatTimer);
    this.heartbeatFailures = 0;
    this.heartbeatTimer = window.setInterval(() => {
      if (this.stopped || generation !== this.generation || !this.session || this.heartbeatPending)
        return;
      this.heartbeatPending = true;
      void firstValueFrom(this.api.heartbeat(this.session.id, this.connectionId))
        .then(async () => {
          this.heartbeatFailures = 0;
          if (!this.webRtcMode || !this.session) return;
          await this.fetchServerConversation(generation);
        })
        .catch((err: unknown) => {
          if (generation !== this.generation || this.stopped) return;
          const rejected =
            err instanceof HttpErrorResponse && err.status >= 400 && err.status < 500;
          this.heartbeatFailures++;
          if (!rejected && this.webRtcMode && this.heartbeatFailures < 2) {
            return;
          }
          if (this.webRtcMode) this.handleRealtimeFailure();
          else void this.reconnect(generation);
        })
        .finally(() => {
          this.heartbeatPending = false;
        });
    }, 15000);
  }

  private scheduleEvalPoll(generation: number) {
    if (this.evalPollTimer || this.evalPollAttempts >= 3) return;
    const delays = [900, 1800, 2800];
    const delayMs = delays[this.evalPollAttempts] ?? 2800;
    this.evalPollAttempts++;
    this.evalPollTimer = window.setTimeout(() => {
      this.evalPollTimer = 0;
      if (this.stopped || generation !== this.generation || !this.webRtcMode || !this.session) {
        return;
      }
      void this.fetchServerConversation(generation);
    }, delayMs);
  }

  private handleTurnSignal(generation: number, signal: LiveTurnSignal) {
    if (signal.kind === 'turn_committed') {
      void this.fetchServerConversation(generation);
      return;
    }
    const role = signal.role;
    const text = signal.text?.trim() ?? '';
    if (!role || !text) return;
    if (this.committedIds.has(signal.correlationId)) return;
    for (const seg of this.liveSegments.values()) {
      if (seg.correlationId === signal.correlationId) return;
    }

    const lastServer = this.serverTurns().at(-1);
    const awaitingOpening =
      role === 'ASSISTANT' &&
      !this.openingSpoken() &&
      (!lastServer || (lastServer.inputMode === 'SYSTEM' && !lastServer.spoken));
    if (awaitingOpening) {
      this.greetingCorrelationId = signal.correlationId;
      this.pendingGreetingText = text;
      this.openingSpoken.set(true);
      this.openingStreamText.set(text);
      if (this.greetingSegmentId) {
        this.correlatedSegIds.set(this.greetingSegmentId, signal.correlationId);
      }
      this.scheduleConversationSync(generation, 1200);
      return;
    }

    const candidate = [...this.liveSegments.values()]
      .sort((a, b) => a.order - b.order)
      .find((item) => item.role === role && !item.correlationId);
    if (candidate) {
      candidate.correlationId = signal.correlationId;
      candidate.text = text;
      candidate.final = true;
      candidate.interrupted = Boolean(signal.interrupted);
      this.correlatedSegIds.set(candidate.id, signal.correlationId);
    } else {
      const id = signal.correlationId;
      this.liveSegments.set(id, {
        id,
        order: ++this.liveOrder,
        role,
        text,
        final: true,
        baseTurnCount: this.serverTurns().length,
        correlationId: signal.correlationId,
        interrupted: Boolean(signal.interrupted),
      });
    }
    this.scheduleUiFrame();
    this.scheduleConversationSync(generation, 1400);
  }

  private handleLiveTranscript(generation: number, segment: LiveTranscriptSegment) {
    if (this.correlatedSegIds.has(segment.id)) return;
    const segNorm = this.normalizeUtterance(segment.text);
    if (
      segment.final &&
      segNorm &&
      [...this.liveSegments.values()].some(
        (item) =>
          item.role === segment.role &&
          Boolean(item.correlationId) &&
          this.normalizeUtterance(item.text) === segNorm,
      )
    ) {
      this.correlatedSegIds.set(segment.id, 'dedup');
      return;
    }

    const lastServer = this.serverTurns().at(-1);
    const hasLiveUser = [...this.liveSegments.values()].some((item) => item.role === 'USER');
    if (
      segment.role === 'ASSISTANT' &&
      (this.greetingSegmentId === segment.id ||
        (!hasLiveUser &&
          !this.openingSpoken() &&
          (!lastServer || (lastServer.inputMode === 'SYSTEM' && !lastServer.spoken))))
    ) {
      this.greetingSegmentId = segment.id;
      this.pendingGreetingText = segment.text;
      if (segment.final) {
        this.openingSpoken.set(true);
        this.openingStreamText.set(segment.text);
        this.scheduleConversationSync(generation, 250);
        this.scheduleConversationSync(generation, 1800);
      } else {
        this.scheduleUiFrame();
      }
      return;
    }

    const existing = this.liveSegments.get(segment.id);
    this.liveSegments.set(segment.id, {
      id: segment.id,
      order: existing?.order ?? ++this.liveOrder,
      role: segment.role,
      text: segment.text,
      final: segment.final,
      baseTurnCount: existing?.baseTurnCount ?? this.serverTurns().length,
      correlationId: existing?.correlationId,
      interrupted: existing?.interrupted,
    });
    this.scheduleUiFrame();

    if (segment.final) {
      this.scheduleConversationSync(generation, 250);
      this.scheduleConversationSync(generation, 2200);
    }
  }

  private scheduleUiFrame() {
    if (this.rafHandle) return;
    this.rafHandle = window.requestAnimationFrame(() => {
      this.rafHandle = 0;
      if (this.pendingGreetingText !== null && !this.openingSpoken()) {
        this.openingStreamText.set(this.pendingGreetingText);
      }
      this.publishLiveTurns();
    });
  }

  private publishLiveTurns() {
    const items = [...this.liveSegments.values()]
      .sort((a, b) => a.order - b.order)
      .map<SpeakingTurn>((item) => ({
        id: item.id,
        renderKey: item.id,
        streaming: !item.final,
        order: item.order,
        role: item.role,
        inputMode: 'REALTIME',
        text: item.text,
        learnerCorrection: null,
        interrupted: Boolean(item.interrupted),
      }));
    this.turns.set(items);
  }

  private scheduleConversationSync(generation: number, delayMs: number) {
    const timer = window.setTimeout(() => {
      this.syncTimers.delete(timer);
      if (this.stopped || generation !== this.generation || !this.webRtcMode || !this.session)
        return;
      void this.fetchServerConversation(generation);
    }, delayMs);
    this.syncTimers.add(timer);
  }

  private async fetchServerConversation(generation: number) {
    if (!this.session || !this.webRtcMode || generation !== this.generation || this.stopped) return;
    if (this.syncingConversation) {
      this.syncAgain = true;
      return;
    }
    this.syncingConversation = true;
    try {
      const conversation = await firstValueFrom(this.api.conversation(this.session.id));
      if (generation === this.generation && !this.stopped) {
        this.syncServerConversation(conversation.turns, conversation.objectiveProgress ?? null);
      }
    } catch {
      // Transient conversation poll failure does not tear down active media.
    } finally {
      this.syncingConversation = false;
      if (this.syncAgain && generation === this.generation && !this.stopped) {
        this.syncAgain = false;
        void this.fetchServerConversation(generation);
      }
    }
  }

  private async probeMicrophone(lifecycle: number): Promise<boolean> {
    if (!navigator.mediaDevices?.getUserMedia) {
      this.phase.set('MIC_BLOCKED');
      this.error.set('mic');
      return false;
    }
    try {
      const perm = await navigator.permissions?.query({ name: 'microphone' as PermissionName });
      if (perm?.state === 'denied') throw new Error('denied');
      if (perm?.state === 'granted' && navigator.mediaDevices.enumerateDevices) {
        const devices = await navigator.mediaDevices.enumerateDevices();
        if (devices.some((device) => device.kind === 'audioinput')) return true;
      }
    } catch (error) {
      if (error instanceof Error && error.message === 'denied') {
        if (lifecycle === this.lifecycle) {
          this.phase.set('MIC_BLOCKED');
          this.error.set('mic');
        }
        return false;
      }
    }
    let expired = false;
    let timer = 0;
    try {
      const probe = await Promise.race<MediaStream | null>([
        navigator.mediaDevices.getUserMedia({ audio: true }).then((stream) => {
          if (expired || lifecycle !== this.lifecycle || this.stopped)
            stream.getTracks().forEach((t) => t.stop());
          return stream;
        }),
        new Promise<null>((resolve) => {
          timer = window.setTimeout(() => {
            expired = true;
            resolve(null);
          }, 15000);
        }),
      ]);
      if (!probe) throw new Error('timeout');
      probe.getTracks().forEach((track) => track.stop());
      return true;
    } catch {
      if (lifecycle === this.lifecycle && !this.stopped) {
        this.phase.set('MIC_BLOCKED');
        this.error.set('mic');
      }
      return false;
    } finally {
      window.clearTimeout(timer);
    }
  }

  private releaseStream(stream?: MediaStream) {
    stream?.getTracks().forEach((track) => track.stop());
  }

  private async enqueue(connectionId: string, type: string, text: string) {
    const event = { clientEventId: crypto.randomUUID(), sequence: ++this.sequence, type, text };
    const last = this.pending.at(-1);
    if (last?.connectionId === connectionId) last.events.push(event);
    else this.pending.push({ connectionId, events: [event] });
    if (type.includes('TRANSCRIPT'))
      this.turns.update((items) => [
        ...items,
        {
          id: event.clientEventId,
          order: items.length + 1,
          role: type.startsWith('USER') ? 'USER' : 'ASSISTANT',
          inputMode: 'REALTIME',
          text,
          learnerCorrection: null,
          interrupted: type.includes('INTERRUPTED'),
        },
      ]);
    this.syncState.set('PENDING');
    void this.flushUntilSettled();
  }

  private flushUntilSettled(): Promise<boolean> {
    const run = this.flushing ?? this.drain();
    return run.then(() => {
      const synced = this.pending.length === 0;
      this.syncState.set(synced ? 'SYNCED' : 'INCOMPLETE');
      return synced;
    });
  }

  private drain(): Promise<void> {
    this.flushing = (async () => {
      const started = Date.now();
      while (this.session && this.pending.length && Date.now() - started < 4000) {
        const batch = this.pending[0];
        try {
          const result = await firstValueFrom(
            this.api.events(this.session.id, batch.connectionId, batch.events.slice(0, 100)),
          );
          const acknowledged = new Set([...result.accepted, ...result.duplicate]);
          batch.events = batch.events.filter((event) => !acknowledged.has(event.clientEventId));
          if (!batch.events.length) this.pending.shift();
          else break;
        } catch {
          await new Promise((resolve) => setTimeout(resolve, 300));
        }
      }
    })().finally(() => {
      this.flushing = null;
    });
    return this.flushing;
  }

  private async reconnect(generation: number) {
    if (this.stopped || this.reconnecting || generation !== this.generation || this.opening) return;
    this.reconnecting = true;
    const oldConnection = this.connectionId;
    const pending = this.transport?.finish();
    if (pending?.user) await this.enqueue(oldConnection, 'USER_TRANSCRIPT_FINAL', pending.user);
    if (pending?.assistant)
      await this.enqueue(oldConnection, 'ASSISTANT_TRANSCRIPT_FINAL', pending.assistant);
    const synced = await this.flushUntilSettled();
    if (this.stopped || generation !== this.generation) {
      this.reconnecting = false;
      return;
    }
    this.cleanup();
    if (!synced || !this.session || !oldConnection || this.resumeAttempts >= 2) {
      this.reconnecting = false;
      return this.handleRealtimeFailure(synced ? 'liveConnectionFailed' : 'sync');
    }
    const lifecycle = this.lifecycle;
    this.resumeAttempts++;
    this.phase.set('RECONNECTING');
    try {
      const grant = await firstValueFrom(this.api.resume(this.session.id, oldConnection));
      if (lifecycle !== this.lifecycle || this.stopped) return;
      await this.open(grant);
    } catch {
      if (lifecycle === this.lifecycle && !this.stopped) this.handleRealtimeFailure();
    } finally {
      this.reconnecting = false;
    }
  }

  private handleRealtimeFailure(error = 'liveConnectionFailed'): void {
    if (!this.session || this.stopped) return;
    this.stopped = true;
    this.cleanup();
    this.level.set(0);
    this.opening = false;
    this.phase.set('CONNECTION_FAILED');
    this.error.set(error);
    // Keep the server session in REALTIME. Only an explicit learner action may change mode.
  }
}
