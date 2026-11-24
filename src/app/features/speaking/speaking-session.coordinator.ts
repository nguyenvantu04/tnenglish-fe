import { Injectable, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { downsampleToPcm16, PcmPlayer } from './audio/pcm-audio';
import { GeminiLiveTransport } from './audio/gemini-live-transport';
import { SpeakingApi } from './speaking.api';
import { ClientEvent, SpeakingSession, SpeakingTurn } from './speaking.models';

interface PendingBatch { connectionId: string; events: ClientEvent[] }

@Injectable()
export class SpeakingSessionCoordinator {
  readonly phase = signal('READY');
  readonly level = signal(0);
  readonly turns = signal<SpeakingTurn[]>([]);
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

  constructor(private readonly api: SpeakingApi) {}

  async startRealtime(session: SpeakingSession) {
    if (this.starting || this.reconnecting) return;
    this.starting = true;
    this.stopped = true;
    const pending = this.transport?.finish();
    if (pending?.user) void this.enqueue(this.connectionId, 'USER_TRANSCRIPT_FINAL', pending.user);
    if (pending?.assistant) void this.enqueue(this.connectionId, 'ASSISTANT_TRANSCRIPT_FINAL', pending.assistant);
    this.cleanup();
    const lifecycle = this.lifecycle;
    this.session = session;
    this.stopped = false;
    this.resumeAttempts = 0;
    try {
      await this.flushUntilSettled();
      if (lifecycle !== this.lifecycle || this.stopped) return;
      const grant = await firstValueFrom(this.api.grant(session.id));
      if (lifecycle !== this.lifecycle || this.stopped) return;
      await this.open(grant);
    } catch {
      if (lifecycle === this.lifecycle && !this.stopped) await this.failToTurnBased();
    } finally { this.starting = false; }
  }

  async open(grant: import('./speaking.models').RealtimeGrant) {
    this.connectionId = grant.connectionId;
    const generation = ++this.generation;
    this.transport?.close();
    this.transport = new GeminiLiveTransport();
    this.phase.set('CONNECTING');
    this.opening = true;
    try {
      await this.transport.connect(grant, {
        onSetup: () => { if (generation === this.generation) { this.phase.set('LIVE'); this.opening = false; this.startHeartbeat(generation); void this.capture(generation); } },
        onAudio: (pcm) => { if (generation === this.generation) this.player?.push(pcm); },
        onTranscript: (type, text, interrupted) => { if (generation === this.generation) { if (interrupted) this.player?.stop(); void this.enqueue(grant.connectionId, type, text); } },
        onResumption: (handle) => { if (generation === this.generation) void this.enqueue(grant.connectionId, 'SESSION_RESUMPTION_UPDATED', handle); },
        onResumeCleared: () => { if (generation === this.generation) void this.enqueue(grant.connectionId, 'SESSION_RESUMPTION_CLEARED', ''); },
        onGoAway: () => { if (generation === this.generation && !this.stopped) void this.reconnect(generation); },
        onClose: () => { if (generation === this.generation && !this.stopped) void this.reconnect(generation); },
        onError: () => { if (generation === this.generation && !this.stopped) void this.reconnect(generation); },
      }, generation);
    } finally {
      this.opening = false;
    }
  }

  toggleMute() {
    this.muted.update((value) => !value);
    if (this.muted()) this.transport?.endAudio();
    if (this.phase() === 'LIVE' || this.phase() === 'MUTED') this.phase.set(this.muted() ? 'MUTED' : 'LIVE');
  }

  async stop(): Promise<'SYNCED' | 'INCOMPLETE'> {
    this.stopped = true;
    this.lifecycle++;
    const pending = this.transport?.finish();
    if (pending?.user) await this.enqueue(this.connectionId, 'USER_TRANSCRIPT_FINAL', pending.user);
    if (pending?.assistant) await this.enqueue(this.connectionId, 'ASSISTANT_TRANSCRIPT_FINAL', pending.assistant);
    const synced = await this.flushUntilSettled();
    this.cleanup();
    this.syncState.set(synced ? 'SYNCED' : 'INCOMPLETE');
    return synced ? 'SYNCED' : 'INCOMPLETE';
  }

  cleanup() {
    window.clearInterval(this.heartbeatTimer);
    this.generation++;
    this.lifecycle++;
    this.transport?.close();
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
        this.level.set(Math.min(100, Math.round(Math.sqrt(samples.reduce((sum, sample) => sum + sample * sample, 0) / samples.length) * 300)));
        try { this.transport?.sendAudio(downsampleToPcm16(samples, this.context.sampleRate)); }
        catch { void this.reconnect(generation); }
      };
      this.source.connect(this.worklet);
      // Processor leaves its output buffer silent; connecting it keeps capture scheduled.
      this.worklet.connect(context.destination);
    } catch {
      this.releaseStream(stream);
      if (generation === this.generation) await this.failToTurnBased();
    }
  }

  private startHeartbeat(generation: number) {
    window.clearInterval(this.heartbeatTimer);
    this.heartbeatTimer = window.setInterval(() => {
      if (this.stopped || generation !== this.generation || !this.session || this.heartbeatPending) return;
      this.heartbeatPending = true;
      void firstValueFrom(this.api.heartbeat(this.session.id, this.connectionId))
        .catch(() => { if (generation === this.generation && !this.stopped) void this.reconnect(generation); })
        .finally(() => { this.heartbeatPending = false; });
    }, 15000);
  }

  private releaseStream(stream?: MediaStream) { stream?.getTracks().forEach((track) => track.stop()); }

  private async enqueue(connectionId: string, type: string, text: string) {
    const event = { clientEventId: crypto.randomUUID(), sequence: ++this.sequence, type, text };
    const last = this.pending.at(-1);
    if (last?.connectionId === connectionId) last.events.push(event);
    else this.pending.push({ connectionId, events: [event] });
    if (type.includes('TRANSCRIPT')) this.turns.update((items) => [...items, { id: event.clientEventId, order: items.length + 1, role: type.startsWith('USER') ? 'USER' : 'ASSISTANT', inputMode: 'REALTIME', text, learnerCorrection: null, interrupted: type.includes('INTERRUPTED') }]);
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
          const result = await firstValueFrom(this.api.events(this.session.id, batch.connectionId, batch.events.slice(0, 100)));
          const acknowledged = new Set([...result.accepted, ...result.duplicate]);
          batch.events = batch.events.filter((event) => !acknowledged.has(event.clientEventId));
          if (!batch.events.length) this.pending.shift();
          else break;
        } catch {
          await new Promise((resolve) => setTimeout(resolve, 300));
        }
      }
    })().finally(() => { this.flushing = null; });
    return this.flushing;
  }

  private async reconnect(generation: number) {
    if (this.stopped || this.reconnecting || generation !== this.generation || this.opening) return;
    this.reconnecting = true;
    const oldConnection = this.connectionId;
    const pending = this.transport?.finish();
    if (pending?.user) await this.enqueue(oldConnection, 'USER_TRANSCRIPT_FINAL', pending.user);
    if (pending?.assistant) await this.enqueue(oldConnection, 'ASSISTANT_TRANSCRIPT_FINAL', pending.assistant);
    const synced = await this.flushUntilSettled();
    if (this.stopped || generation !== this.generation) { this.reconnecting = false; return; }
    this.cleanup();
    if (!synced || !this.session || !oldConnection || this.resumeAttempts >= 2) {
      this.reconnecting = false;
      return this.failToTurnBased();
    }
    const lifecycle = this.lifecycle;
    this.resumeAttempts++;
    this.phase.set('RECONNECTING');
    try {
      const grant = await firstValueFrom(this.api.resume(this.session.id, oldConnection));
      if (lifecycle !== this.lifecycle || this.stopped) return;
      await this.open(grant);
    } catch {
      if (lifecycle === this.lifecycle && !this.stopped) await this.failToTurnBased();
    } finally {
      this.reconnecting = false;
    }
  }

  private async failToTurnBased() {
    if (!this.session || this.phase() === 'TURN_BASED') return;
    this.stopped = true;
    this.cleanup();
    const lifecycle = this.lifecycle;
    this.phase.set('FALLBACK_PENDING');
    try {
      await firstValueFrom(this.api.fallback(this.session.id));
      if (lifecycle === this.lifecycle) this.phase.set('TURN_BASED');
    } catch {
      if (lifecycle === this.lifecycle) {
        this.phase.set('FALLBACK_FAILED');
        this.error.set('fallback');
      }
    }
  }
}
