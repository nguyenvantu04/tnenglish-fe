import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  effect,
  inject,
  input,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { TranslocoDirective } from '@jsverse/transloco';
import { StrokeIcon } from '../../../shared/components/stroke-icon/stroke-icon';
import { SpeakingApi } from '../speaking.api';

const cachedVoiceUrls = new Map<string, string>();

@Component({
  selector: 'app-speaking-voice-preview',
  standalone: true,
  imports: [TranslocoDirective, StrokeIcon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <button
      *transloco="let t"
      type="button"
      [disabled]="!voice() || loading()"
      (click)="toggle()"
      [attr.aria-pressed]="playing()"
      class="relative inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors before:absolute before:-inset-1 before:content-[''] disabled:opacity-50"
      [class.border-[var(--color-brand-400)]]="playing()"
      [class.bg-[var(--color-brand-50)]]="playing()"
      [class.text-[var(--color-brand-700)]]="playing()"
      [class.border-[var(--hairline-strong)]]="!playing()"
      [class.bg-[var(--color-surface-bright)]]="!playing()"
      [class.text-[var(--color-brand-600)]]="!playing()"
    >
      <app-stroke-icon
        [name]="playing() ? 'pause' : 'volume'"
        [iconClass]="loading() ? 'h-3.5 w-3.5 motion-safe:animate-pulse' : 'h-3.5 w-3.5'"
      />
      <span>
        {{
          t(
            loading()
              ? 'speaking.voicePreviewLoading'
              : playing()
                ? 'speaking.voicePreviewStop'
                : 'speaking.voicePreviewPlay'
          )
        }}
      </span>
    </button>
  `,
})
export class SpeakingVoicePreviewComponent {
  private readonly api = inject(SpeakingApi);
  private readonly destroy = inject(DestroyRef);

  readonly voice = input<string>('');
  readonly loading = signal(false);
  readonly playing = signal(false);

  private audio?: HTMLAudioElement;
  private generation = 0;

  constructor() {
    effect(() => {
      this.voice();
      this.stop();
    });
    this.destroy.onDestroy(() => this.stop());
  }

  toggle() {
    if (this.playing() || this.loading()) {
      this.stop();
      return;
    }
    const name = this.voice().trim();
    if (!name) return;
    const cached = cachedVoiceUrls.get(name);
    if (cached) {
      this.playUrl(cached);
      return;
    }
    const gen = ++this.generation;
    this.loading.set(true);
    this.api
      .voicePreview(name)
      .pipe(takeUntilDestroyed(this.destroy))
      .subscribe({
        next: (blob) => {
          if (gen !== this.generation) return;
          this.loading.set(false);
          const url = URL.createObjectURL(blob);
          cachedVoiceUrls.set(name, url);
          this.playUrl(url);
        },
        error: () => {
          if (gen !== this.generation) return;
          this.loading.set(false);
          this.fallbackSpeech(name);
        },
      });
  }

  private playUrl(url: string) {
    this.stop();
    const gen = ++this.generation;
    const audio = new Audio(url);
    this.audio = audio;
    audio.onended = () => {
      if (gen === this.generation) this.playing.set(false);
    };
    audio.onerror = () => {
      if (gen === this.generation) {
        this.playing.set(false);
        this.fallbackSpeech(this.voice());
      }
    };
    this.playing.set(true);
    void audio.play().catch(() => {
      if (gen === this.generation) {
        this.playing.set(false);
        this.fallbackSpeech(this.voice());
      }
    });
  }

  private fallbackSpeech(name: string) {
    if (!('speechSynthesis' in window)) return;
    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(
        `Hi! I'm ${name || 'your AI partner'}. Let's practise speaking English together.`,
      );
      utter.lang = 'en-US';
      utter.onend = () => this.playing.set(false);
      utter.onerror = () => this.playing.set(false);
      this.playing.set(true);
      window.speechSynthesis.speak(utter);
    } catch {
      this.playing.set(false);
    }
  }

  stop() {
    this.generation++;
    this.loading.set(false);
    this.playing.set(false);
    if (this.audio) {
      this.audio.onended = null;
      this.audio.onerror = null;
      this.audio.pause();
      this.audio.currentTime = 0;
      this.audio = undefined;
    }
    if ('speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {}
    }
  }
}
