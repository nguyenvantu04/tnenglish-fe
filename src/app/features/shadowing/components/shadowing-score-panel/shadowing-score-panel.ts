import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  input,
  signal,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { TranslocoDirective } from '@jsverse/transloco';
import {
  ShadowingAttempt,
  ShadowingWordDetail,
  ShadowingWordStatus,
} from '../../dto/shadowing.dto';
import { wordStatusChipClass, wordStatusIcon } from '../../utils/attempt-status';

/** Panel kết quả chấm điểm: số từ đúng + câu người dùng đã nói + word chips. */
@Component({
  selector: 'app-shadowing-score-panel',
  standalone: true,
  imports: [CommonModule, TranslocoDirective],
  templateUrl: './shadowing-score-panel.html',
  styleUrl: './shadowing-score-panel.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ShadowingScorePanelComponent {
  readonly attempt = input.required<ShadowingAttempt | null>();
  /** Blob URL bản ghi — chỉ để nghe lại trước khi gửi chấm, không hiện ở kết quả. */
  readonly recordingUrl = input<string | null>(null);
  readonly preview = input(false);
  /** Transcript câu gốc. Chip hiện từ này, không hiện từ nghe nhầm. */
  readonly referenceText = input<string | null>(null);

  private readonly destroyRef = inject(DestroyRef);

  readonly words = computed<ShadowingWordDetail[]>(() => this.attempt()?.wordDetails?.words ?? []);

  /** Từ của câu gốc: xanh nếu khớp, đỏ nếu không. Bỏ từ thừa người dùng nói thêm. */
  readonly gradedWords = computed(() => gradeReferenceWords(this.referenceText(), this.words()));

  /** Tổng số từ của câu gốc (bỏ từ thừa người dùng nói thêm). */
  readonly totalWords = computed(() => this.words().filter((w) => w.status !== 'extra').length);

  readonly correctWords = computed(() => this.words().filter((w) => w.status === 'correct').length);

  /** Câu người dùng đã nói: ưu tiên transcript Whisper; Azure thì ghép các từ nhận được. */
  readonly spokenText = computed(() => {
    const transcript = this.attempt()?.transcribedText?.trim();
    if (transcript) return transcript;
    return this.words()
      .filter((w) => w.status !== 'missing')
      .map((w) => w.word)
      .join(' ');
  });

  /** Những từ chưa chuẩn có phoneme — chỉ hiện khi Azure. */
  readonly weakWords = computed(() =>
    this.words().filter((w) => w.status !== 'correct' && w.phonemes && w.phonemes.length > 0),
  );

  readonly isPlaying = signal(false);
  readonly currentSec = signal(0);
  readonly durationSec = signal(0);
  readonly muted = signal(false);

  private audioEl: HTMLAudioElement | null = null;
  private loadedUrl: string | null = null;

  readonly playedPercent = computed(() => {
    const total = this.durationSec();
    if (!total) return 0;
    return Math.min(100, (this.currentSec() / total) * 100);
  });

  /** Duration thật khi đã load metadata, fallback theo durationMs của attempt. */
  readonly displayDuration = computed(
    () => this.durationSec() || (this.attempt()?.durationMs ?? 0) / 1000,
  );

  constructor() {
    // Bản ghi đổi/không còn (đổi câu) → dừng và giải phóng audio cũ.
    effect(() => {
      const url = this.recordingUrl();
      if (this.loadedUrl && this.loadedUrl !== url) this.stopAndRelease();
    });
    this.destroyRef.onDestroy(() => this.stopAndRelease());
  }

  togglePlay(): void {
    const audio = this.ensureAudio();
    if (!audio) return;
    if (audio.paused) {
      void audio.play().catch(() => undefined);
    } else {
      audio.pause();
    }
  }

  onSeek(event: Event): void {
    const audio = this.ensureAudio();
    if (!audio || audio.readyState < HTMLMediaElement.HAVE_METADATA) return;
    const value = Number((event.target as HTMLInputElement).value);
    if (Number.isFinite(value)) audio.currentTime = value;
  }

  toggleMute(): void {
    const audio = this.ensureAudio();
    if (!audio) return;
    audio.muted = !audio.muted;
    this.muted.set(audio.muted);
  }

  formatTime(seconds: number): string {
    const safe = Number.isFinite(seconds) && seconds > 0 ? Math.floor(seconds) : 0;
    const minutes = Math.floor(safe / 60);
    const rest = safe % 60;
    return `${minutes}:${rest.toString().padStart(2, '0')}`;
  }

  statusIcon(status: ShadowingWordStatus): string {
    return wordStatusIcon(status);
  }

  chipClass(status: string): string {
    return wordStatusChipClass(status as ShadowingWordStatus);
  }

  chipTone(status: string): string {
    if (status === 'correct') return 'border-[var(--color-success-200)] bg-[var(--color-success-50)] text-[var(--color-success-700)]';
    return 'border-[var(--color-danger-500)] bg-[var(--color-danger-50)] text-[var(--color-danger-600)]';
  }

  displayScore(score: number | null | undefined): string {
    return score == null ? '—' : Math.round(score).toString();
  }

  private ensureAudio(): HTMLAudioElement | null {
    const url = this.recordingUrl();
    if (!url) return null;
    if (this.audioEl && this.loadedUrl === url) return this.audioEl;

    this.stopAndRelease();
    const audio = new Audio(url);
    audio.preload = 'metadata';
    audio.addEventListener('loadedmetadata', () =>
      this.durationSec.set(Number.isFinite(audio.duration) ? audio.duration : 0),
    );
    audio.addEventListener('timeupdate', () => this.currentSec.set(audio.currentTime));
    audio.addEventListener('play', () => this.isPlaying.set(true));
    audio.addEventListener('pause', () => this.isPlaying.set(false));
    audio.addEventListener('ended', () => {
      this.isPlaying.set(false);
      this.currentSec.set(0);
    });
    this.audioEl = audio;
    this.loadedUrl = url;
    return audio;
  }

  private stopAndRelease(): void {
    if (this.audioEl) {
      this.audioEl.pause();
      this.audioEl.src = '';
      this.audioEl = null;
    }
    this.loadedUrl = null;
    this.isPlaying.set(false);
    this.currentSec.set(0);
    this.durationSec.set(0);
    this.muted.set(false);
  }
}

function gradeReferenceWords(
  referenceText: string | null,
  details: readonly ShadowingWordDetail[],
): { word: string; correct: boolean }[] {
  const reference = tokenizeReference(referenceText);
  const correctLeft = new Map<string, number>();
  for (const detail of details) {
    if (detail.status !== 'correct') continue;
    const key = normalizeToken(detail.word);
    if (!key) continue;
    correctLeft.set(key, (correctLeft.get(key) ?? 0) + 1);
  }
  if (reference.length === 0) {
    return details
      .filter((detail) => detail.status !== 'extra')
      .map((detail) => ({ word: detail.word, correct: detail.status === 'correct' }));
  }
  return reference.map((token) => {
    const key = normalizeToken(token);
    const left = correctLeft.get(key) ?? 0;
    if (left > 0) {
      correctLeft.set(key, left - 1);
      return { word: token, correct: true };
    }
    return { word: token, correct: false };
  });
}

function tokenizeReference(text: string | null): string[] {
  if (!text) return [];
  return text
    .split(/\s+/)
    .map((token) => token.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, ''))
    .filter((token) => token.length > 0);
}

function normalizeToken(token: string): string {
  return token
    .toLowerCase()
    .replace(/['’‘]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, '')
    .trim();
}
