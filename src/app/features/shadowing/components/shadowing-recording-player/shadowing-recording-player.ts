import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import { StrokeIcon } from '../../../../shared/components/stroke-icon/stroke-icon';

/** Native replay of local Blob or persisted recording; never submits or requests scoring. */
@Component({
  selector: 'app-shadowing-recording-player',
  imports: [TranslocoDirective, StrokeIcon],
  template: ` <div *transloco="let t">
    <audio
      #audio
      [src]="src() || undefined"
      preload="metadata"
      (loadedmetadata)="onMetadata()"
      (timeupdate)="onTime()"
      (play)="onPlay()"
      (pause)="playing.set(false)"
      (ended)="playing.set(false)"
      (error)="onError()"
    ></audio>
    <div class="recorded-player">
      <button
        type="button"
        (click)="toggle()"
        [disabled]="disabled() || !src()"
        [attr.aria-label]="t(playing() ? 'dictation.pause' : 'shadowing.practice.replayRecording')"
      >
        <app-stroke-icon [name]="playing() ? 'pause' : 'play'" iconClass="h-4 w-4" />
      </button>
      <span>{{ formatTime(current()) }}</span>
      <input
        type="range"
        min="0"
        [max]="total() || 0.1"
        step="0.1"
        [value]="current()"
        (input)="seek($event)"
        [disabled]="disabled() || !total()"
        [attr.aria-label]="t('shadowing.score.seek')"
        [attr.aria-valuetext]="formatTime(current()) + ' / ' + formatTime(total())"
      />
      <span>{{ formatTime(total()) }}</span>
    </div>
    @if (error()) {
      <div class="replay-error" role="alert">
        <p>{{ t('shadowing.playbackError') }}</p>
        <button
          type="button"
          class="btn-secondary btn-secondary-compact mt-3"
          (click)="retry()"
          [disabled]="disabled()"
        >
          {{ t('common.retry') }}
        </button>
      </div>
    }
  </div>`,
  styles: `
    :host {
      display: block;
    }
    .recorded-player {
      display: flex;
      align-items: center;
      gap: 12px;
    }
    .recorded-player button {
      position: relative;
      display: grid;
      place-items: center;
      width: 32px;
      height: 32px;
      flex-shrink: 0;
      border: 1px solid var(--color-outline);
      border-radius: 50%;
      cursor: pointer;
    }
    .recorded-player button::before {
      content: '';
      position: absolute;
      inset: -6px;
    }
    span {
      font-size: 12px;
      color: var(--color-on-surface-muted);
      font-variant-numeric: tabular-nums;
    }
    input {
      min-width: 0;
      width: 100%;
      height: 32px;
      accent-color: var(--color-brand-600);
      cursor: pointer;
    }
    .replay-error {
      margin: 8px 0 0;
      font-size: 12px;
      color: var(--color-danger-600);
    }
    button:disabled,
    input:disabled {
      opacity: 0.5;
      cursor: not-allowed;
    }
    button:focus-visible,
    input:focus-visible {
      outline: 2px solid var(--color-brand-500);
      outline-offset: 3px;
      box-shadow: var(--focus-ring-glow);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ShadowingRecordingPlayerComponent {
  readonly src = input<string | null>(null);
  readonly durationMs = input<number | null>(null);
  readonly disabled = input(false);
  readonly playbackStarted = output<void>();
  readonly audio = viewChild<ElementRef<HTMLAudioElement>>('audio');
  readonly playing = signal(false);
  readonly current = signal(0);
  readonly duration = signal(0);
  readonly error = signal(false);
  readonly total = computed(() => this.duration() || (this.durationMs() ?? 0) / 1000);
  private generation = 0;
  private requested = false;
  constructor() {
    inject(DestroyRef).onDestroy(() => this.pause());
    effect(() => {
      this.src();
      this.pause();
      this.current.set(0);
      this.duration.set(0);
      this.error.set(false);
    });
    effect(() => {
      if (this.disabled()) this.pause();
    });
  }
  toggle(): void {
    const audio = this.audio()?.nativeElement;
    if (!audio || this.disabled()) return;
    if (!audio.paused) {
      this.pause();
      return;
    }
    this.playbackStarted.emit();
    this.error.set(false);
    if (audio.ended) audio.currentTime = 0;
    const generation = this.generation;
    this.requested = true;
    void audio
      .play()
      .then(() => {
        if (generation === this.generation && this.disabled()) this.pause();
      })
      .catch(() => {
        if (generation === this.generation) this.error.set(true);
      });
  }
  onPlay(): void {
    if (this.disabled() || !this.requested) this.pause();
    else this.playing.set(true);
  }
  pause(): void {
    this.generation++;
    this.requested = false;
    this.audio()?.nativeElement.pause();
    this.playing.set(false);
  }
  onError(): void {
    this.pause();
    this.error.set(true);
  }
  retry(): void {
    if (this.disabled()) return;
    this.pause();
    this.error.set(false);
    this.audio()?.nativeElement.load();
  }
  onMetadata(): void {
    this.error.set(false);
    const value = this.audio()?.nativeElement.duration;
    this.duration.set(value && Number.isFinite(value) ? value : 0);
  }
  onTime(): void {
    this.current.set(this.audio()?.nativeElement.currentTime ?? 0);
  }
  seek(event: Event): void {
    const audio = this.audio()?.nativeElement;
    if (!audio || this.disabled()) return;
    const value = Number((event.target as HTMLInputElement).value);
    if (Number.isFinite(value)) {
      try {
        audio.currentTime = value;
        this.current.set(value);
      } catch {
        this.error.set(true);
      }
    }
  }
  formatTime(value: number): string {
    const s = Math.max(0, Math.floor(value));
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  }
}
