import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import { pickRecorderMime } from '../../utils/recorder-mime';
import { StrokeIcon } from '../../../../shared/components/stroke-icon/stroke-icon';

export interface ShadowingRecording {
  blob: Blob;
  mimeType: string;
  durationMs: number;
}
export type RecorderState =
  | 'idle'
  | 'requesting'
  | 'recording'
  | 'stopping'
  | 'recorded'
  | 'denied'
  | 'error';

/** Owns microphone lifetime. Stale permission requests never resurrect a cancelled recording. */
@Component({
  selector: 'app-shadowing-recorder',
  imports: [StrokeIcon, TranslocoDirective],
  templateUrl: './shadowing-recorder.html',
  styleUrl: './shadowing-recorder.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ShadowingRecorderComponent {
  readonly maxDurationSeconds = input(120);
  readonly disabled = input(false);
  /** The practice page can own a sticky action bar without recreating this recorder. */
  readonly externalControls = input(false);
  readonly focusRequested = output<void>();
  readonly recordingReady = output<ShadowingRecording>();
  readonly cleared = output<void>();
  readonly starting = output<void>();
  readonly stateChange = output<RecorderState>();
  readonly state = signal<RecorderState>('idle');
  readonly elapsedMs = signal(0);
  readonly errorMessage = signal<string | null>(null);
  readonly level = signal(0);
  readonly isRecording = computed(() => this.state() === 'recording');
  readonly busy = computed(() => ['requesting', 'recording', 'stopping'].includes(this.state()));
  readonly hasRecording = computed(() => this.state() === 'recorded');
  readonly control = viewChild<ElementRef<HTMLButtonElement>>('control');
  private readonly destroyRef = inject(DestroyRef);
  private readonly injector = inject(Injector);
  private stream: MediaStream | null = null;
  private recorder: MediaRecorder | null = null;
  private audioContext: AudioContext | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  private raf: number | null = null;
  private generation = 0;
  private startedAt = 0;
  private stoppedAt = 0;

  constructor() {
    this.destroyRef.onDestroy(() => this.cancel());
  }

  async start(): Promise<void> {
    if (this.disabled() || this.busy() || this.hasRecording()) return;
    const generation = ++this.generation;
    this.errorMessage.set(null);
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      this.fail('shadowing.recorder.micError');
      return;
    }
    this.starting.emit();
    this.setState('requesting');
    if (this.externalControls()) this.focus();
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
    } catch (error) {
      if (generation !== this.generation || this.destroyRef.destroyed) return;
      if (
        error instanceof DOMException &&
        ['NotAllowedError', 'SecurityError'].includes(error.name)
      )
        this.setState('denied');
      else this.fail('shadowing.recorder.micError');
      this.focus();
      return;
    }
    if (generation !== this.generation || this.destroyRef.destroyed || this.disabled()) {
      stream.getTracks().forEach((track) => track.stop());
      if (!this.destroyRef.destroyed && generation === this.generation) this.setState('idle');
      return;
    }
    this.stream = stream;
    const mime = pickRecorderMime((type) => MediaRecorder.isTypeSupported(type));
    if (!mime) {
      this.release();
      this.fail('shadowing.recorder.micError');
      return;
    }
    try {
      const recorder = new MediaRecorder(stream, { mimeType: mime, audioBitsPerSecond: 128000 });
      const chunks: Blob[] = [];
      recorder.ondataavailable = (event) => {
        if (generation === this.generation && event.data.size) chunks.push(event.data);
      };
      recorder.onstop = () => {
        if (generation !== this.generation || this.destroyRef.destroyed) return;
        const durationMs = Math.min(
          this.maxDurationSeconds() * 1000,
          Math.round((this.stoppedAt || performance.now()) - this.startedAt),
        );
        const type = (recorder.mimeType || mime).split(';')[0];
        const blob = new Blob(chunks, { type });
        this.release();
        this.recorder = null;
        if (!blob.size || durationMs < 400) {
          this.fail('shadowing.recorder.tooShort');
          this.focus();
          return;
        }
        this.elapsedMs.set(durationMs);
        this.setState('recorded');
        this.recordingReady.emit({ blob, mimeType: type, durationMs });
      };
      recorder.onerror = () => {
        if (generation !== this.generation) return;
        this.cancel();
        this.fail('shadowing.recorder.micError');
        this.focus();
      };
      this.recorder = recorder;
      this.stoppedAt = 0;
      this.startedAt = performance.now();
      this.elapsedMs.set(0);
      recorder.start(250);
      this.setState('recording');
      stream.getAudioTracks().forEach((track) =>
        track.addEventListener(
          'ended',
          () => {
            if (generation === this.generation && this.isRecording()) this.stop();
          },
          { once: true },
        ),
      );
      this.startMeter(stream);
      this.timer = setInterval(() => {
        this.elapsedMs.set(
          Math.min(this.maxDurationSeconds() * 1000, performance.now() - this.startedAt),
        );
        if (performance.now() - this.startedAt >= this.maxDurationSeconds() * 1000) this.stop();
      }, 100);
      this.focus();
    } catch {
      this.cancel();
      this.fail('shadowing.recorder.micError');
      this.focus();
    }
  }

  stop(): void {
    if (!this.isRecording() || !this.recorder || this.recorder.state === 'inactive') return;
    this.stoppedAt = performance.now();
    this.setState('stopping');
    this.stopMeter();
    try {
      this.recorder.stop();
    } catch {
      this.cancel();
      this.fail('shadowing.recorder.micError');
    }
  }

  reset(restoreFocus = true): void {
    if (this.busy()) return;
    this.cancel();
    this.elapsedMs.set(0);
    this.errorMessage.set(null);
    this.setState('idle');
    this.cleared.emit();
    if (restoreFocus) this.focus();
  }

  /** Explicit discard for route teardown; no recordingReady may fire afterwards. */
  cancel(): void {
    this.generation++;
    if (this.recorder) {
      this.recorder.onstop = null;
      this.recorder.ondataavailable = null;
      this.recorder.onerror = null;
      if (this.recorder.state !== 'inactive') {
        try {
          this.recorder.stop();
        } catch {
          /* already stopped */
        }
      }
      this.recorder = null;
    }
    this.release();
  }

  cancelRequest(): void {
    if (this.state() === 'requesting') {
      this.cancel();
      this.setState('idle');
      this.focus();
    }
  }
  focus(): void {
    afterNextRender(
      () => {
        if (this.destroyRef.destroyed) return;
        if (this.externalControls()) this.focusRequested.emit();
        else this.control()?.nativeElement.focus();
      },
      { injector: this.injector },
    );
  }
  formatTime(milliseconds = this.elapsedMs()): string {
    const s = Math.floor(Math.max(0, milliseconds) / 1000);
    return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
  }
  private setState(state: RecorderState): void {
    this.state.set(state);
    this.stateChange.emit(state);
  }
  private fail(key: string): void {
    this.errorMessage.set(key);
    this.setState('error');
  }
  private startMeter(stream: MediaStream): void {
    try {
      const context = new AudioContext();
      this.audioContext = context;
      const analyser = context.createAnalyser();
      analyser.fftSize = 512;
      context.createMediaStreamSource(stream).connect(analyser);
      const data = new Uint8Array(analyser.fftSize);
      const tick = (): void => {
        if (!this.audioContext || !this.isRecording()) return;
        analyser.getByteTimeDomainData(data);
        this.level.set(
          Math.min(
            1,
            Math.sqrt(
              data.reduce((sum, value) => sum + ((value - 128) / 128) ** 2, 0) / data.length,
            ) * 3.5,
          ),
        );
        this.raf = requestAnimationFrame(tick);
      };
      void context.resume().catch(() => undefined);
      this.raf = requestAnimationFrame(tick);
    } catch {
      /* Optional meter must not block capture. */
    }
  }
  private stopMeter(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    if (this.raf != null) cancelAnimationFrame(this.raf);
    this.raf = null;
    void this.audioContext?.close().catch(() => undefined);
    this.audioContext = null;
    this.level.set(0);
  }
  private release(): void {
    this.stopMeter();
    this.stream?.getTracks().forEach((track) => track.stop());
    this.stream = null;
  }
}
