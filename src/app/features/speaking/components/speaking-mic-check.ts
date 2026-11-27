import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import { StrokeIcon } from '../../../shared/components/stroke-icon/stroke-icon';

type MicStatus = 'idle' | 'requesting' | 'active' | 'denied' | 'unsupported';

@Component({
  selector: 'app-speaking-mic-check',
  standalone: true,
  imports: [TranslocoDirective, StrokeIcon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div
      class="rounded-xl border border-[var(--hairline)] bg-[var(--color-surface)] p-4"
      *transloco="let t"
    >
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div class="flex min-w-0 items-center gap-2.5">
          <span
            class="grid h-9 w-9 shrink-0 place-items-center rounded-xl"
            [class.bg-[var(--color-success-50)]]="status() === 'active' || hasClip()"
            [class.text-[var(--color-success-700)]]="status() === 'active' || hasClip()"
            [class.bg-[var(--color-danger-50)]]="
              status() === 'denied' || status() === 'unsupported'
            "
            [class.text-[var(--color-danger-600)]]="
              status() === 'denied' || status() === 'unsupported'
            "
            [class.bg-[var(--color-brand-50)]]="
              status() !== 'active' &&
              !hasClip() &&
              status() !== 'denied' &&
              status() !== 'unsupported'
            "
            [class.text-[var(--color-brand-600)]]="
              status() !== 'active' &&
              !hasClip() &&
              status() !== 'denied' &&
              status() !== 'unsupported'
            "
          >
            <app-stroke-icon
              [name]="status() === 'denied' || status() === 'unsupported' ? 'mic-off' : 'mic'"
              iconClass="h-4 w-4"
            />
          </span>
          <div class="min-w-0">
            <p class="text-xs font-semibold text-[var(--color-on-surface)]">
              {{ t('speaking.micCheckTitle') }}
            </p>
            <p class="text-xs text-[var(--color-on-surface-muted)]" role="status">
              @if (recordingClip()) {
                {{ t('speaking.micCheckRecording') }}
              } @else if (status() === 'active' && signalDetected()) {
                {{ t('speaking.micCheckDetected') }}
              } @else if (hasClip() && status() === 'idle') {
                {{ t('speaking.micCheckClipReady') }}
              } @else {
                {{ t('speaking.micCheckStatus.' + status()) }}
              }
            </p>
          </div>
        </div>

        <div class="flex flex-wrap items-center gap-2">
          @if (hasClip() && !recordingClip()) {
            <button
              type="button"
              (click)="playClip()"
              class="inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-[var(--color-success-200)] bg-[var(--color-success-50)] px-3 py-1 text-xs font-semibold text-[var(--color-success-700)] transition-colors hover:bg-[var(--color-success-100)]"
            >
              <app-stroke-icon [name]="playingClip() ? 'pause' : 'play'" iconClass="h-3.5 w-3.5" />
              <span>{{
                t(playingClip() ? 'speaking.voicePreviewStop' : 'speaking.micCheckReplay')
              }}</span>
            </button>
          }

          @if (status() === 'active' || status() === 'requesting') {
            <button
              type="button"
              (click)="stop()"
              class="inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-[var(--color-outline)] bg-[var(--color-surface-bright)] px-3 py-1 text-xs font-semibold text-[var(--color-on-surface)] transition-colors hover:bg-[var(--color-surface-muted)]"
            >
              <app-stroke-icon name="x" iconClass="h-3.5 w-3.5" />
              <span>{{ t('speaking.micCheckStop') }}</span>
            </button>
          } @else {
            <button
              type="button"
              (click)="start()"
              class="inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-[var(--color-brand-300)] bg-[var(--color-surface-bright)] px-3 py-1 text-xs font-semibold text-[var(--color-brand-700)] transition-colors hover:bg-[var(--color-brand-50)]"
            >
              <app-stroke-icon name="mic" iconClass="h-3.5 w-3.5" />
              <span>{{ t('speaking.micCheckTest') }}</span>
            </button>
          }
        </div>
      </div>

      @if (status() === 'active') {
        <div class="mt-3 space-y-2.5">
          <div
            class="h-2 w-full overflow-hidden rounded-full bg-[var(--color-surface-muted)]"
            aria-hidden="true"
          >
            <div
              class="h-full rounded-full transition-all duration-100"
              [class.bg-[var(--color-success-500)]]="signalDetected()"
              [class.bg-[var(--color-brand-500)]]="!signalDetected()"
              [style.width.%]="level()"
            ></div>
          </div>
          <div class="flex flex-wrap items-center justify-between gap-2">
            <p class="text-xs text-[var(--color-on-surface-muted)]">
              {{ t('speaking.micCheckSpeakHint') }}
            </p>
            @if (canRecordClip) {
              @if (recordingClip()) {
                <button
                  type="button"
                  (click)="stopClip()"
                  class="inline-flex min-h-7 items-center gap-1.5 rounded-lg bg-[var(--color-danger-600)] px-2.5 py-1 text-xs font-semibold text-[var(--color-surface-bright)]"
                >
                  <app-stroke-icon name="pause" iconClass="h-3 w-3" />
                  <span>{{ t('speaking.micCheckStopClip') }}</span>
                </button>
              } @else {
                <button
                  type="button"
                  (click)="recordClip()"
                  class="inline-flex min-h-7 items-center gap-1.5 rounded-lg border border-[var(--color-outline)] bg-[var(--color-surface-bright)] px-2.5 py-1 text-xs font-semibold text-[var(--color-brand-600)] hover:bg-[var(--color-brand-50)]"
                >
                  <app-stroke-icon name="mic" iconClass="h-3 w-3" />
                  <span>{{ t('speaking.micCheckRecordClip') }}</span>
                </button>
              }
            }
          </div>
        </div>
      }
    </div>
  `,
})
export class SpeakingMicCheckComponent {
  private readonly destroy = inject(DestroyRef);

  readonly status = signal<MicStatus>('idle');
  readonly level = signal(0);
  readonly signalDetected = signal(false);
  readonly recordingClip = signal(false);
  readonly hasClip = signal(false);
  readonly playingClip = signal(false);
  readonly canRecordClip = typeof MediaRecorder !== 'undefined';

  private stream?: MediaStream;
  private audioCtx?: AudioContext;
  private recorder?: MediaRecorder;
  private clipTimer = 0;
  private clipUrl = '';
  private clipAudio?: HTMLAudioElement;
  private raf = 0;
  private generation = 0;

  constructor() {
    this.destroy.onDestroy(() => {
      this.stop();
      this.clearClip();
    });
  }

  async start() {
    if (!navigator.mediaDevices?.getUserMedia) {
      this.status.set('unsupported');
      return;
    }
    this.stop();
    const gen = ++this.generation;
    this.status.set('requesting');
    this.signalDetected.set(false);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
      if (gen !== this.generation) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      this.stream = stream;
      this.status.set('active');
      if (typeof window.AudioContext === 'undefined') {
        this.level.set(35);
        this.signalDetected.set(true);
        return;
      }
      const ctx = new window.AudioContext();
      this.audioCtx = ctx;
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      source.connect(analyser);
      const data = new Uint8Array(analyser.frequencyBinCount);
      const loop = () => {
        if (gen !== this.generation) return;
        analyser.getByteTimeDomainData(data);
        let peak = 0;
        for (let i = 0; i < data.length; i++) {
          const v = Math.abs(data[i] - 128) / 128;
          if (v > peak) peak = v;
        }
        const pct = Math.min(100, Math.round(peak * 220));
        this.level.set(pct);
        if (pct >= 14) this.signalDetected.set(true);
        this.raf = window.requestAnimationFrame(loop);
      };
      this.raf = window.requestAnimationFrame(loop);
    } catch {
      if (gen === this.generation) this.status.set('denied');
    }
  }

  recordClip() {
    if (!this.stream || this.recordingClip() || !this.canRecordClip) return;
    this.stopPlayback();
    this.clearClip();
    const chunks: Blob[] = [];
    const gen = this.generation;
    try {
      const recorder = new MediaRecorder(this.stream);
      this.recorder = recorder;
      recorder.ondataavailable = (ev) => {
        if (ev.data.size) chunks.push(ev.data);
      };
      recorder.onstop = () => {
        window.clearTimeout(this.clipTimer);
        this.recordingClip.set(false);
        this.recorder = undefined;
        if (gen !== this.generation || !chunks.length) return;
        this.clipUrl = URL.createObjectURL(new Blob(chunks, { type: recorder.mimeType }));
        this.hasClip.set(true);
        this.playClip();
      };
      recorder.start();
      this.recordingClip.set(true);
      this.clipTimer = window.setTimeout(() => this.stopClip(), 4000);
    } catch {
      this.recordingClip.set(false);
    }
  }

  stopClip() {
    window.clearTimeout(this.clipTimer);
    if (this.recorder?.state === 'recording') {
      this.recorder.stop();
    } else {
      this.recordingClip.set(false);
    }
  }

  playClip() {
    if (this.playingClip()) {
      this.stopPlayback();
      return;
    }
    if (!this.clipUrl) return;
    this.stopPlayback();
    const audio = new Audio(this.clipUrl);
    this.clipAudio = audio;
    audio.onended = () => this.playingClip.set(false);
    audio.onerror = () => this.playingClip.set(false);
    this.playingClip.set(true);
    void audio.play().catch(() => this.playingClip.set(false));
  }

  private stopPlayback() {
    if (this.clipAudio) {
      this.clipAudio.onended = null;
      this.clipAudio.onerror = null;
      this.clipAudio.pause();
      this.clipAudio = undefined;
    }
    this.playingClip.set(false);
  }

  private clearClip() {
    this.stopPlayback();
    if (this.clipUrl) {
      URL.revokeObjectURL(this.clipUrl);
      this.clipUrl = '';
    }
    this.hasClip.set(false);
  }

  stop() {
    this.generation++;
    window.clearTimeout(this.clipTimer);
    if (this.recorder?.state === 'recording') {
      try {
        this.recorder.stop();
      } catch {}
    }
    this.recorder = undefined;
    this.recordingClip.set(false);
    if (this.raf) {
      window.cancelAnimationFrame(this.raf);
      this.raf = 0;
    }
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = undefined;
    if (this.audioCtx) {
      void this.audioCtx.close().catch(() => undefined);
      this.audioCtx = undefined;
    }
    this.level.set(0);
    if (this.status() === 'active' || this.status() === 'requesting') {
      this.status.set('idle');
    }
  }
}
