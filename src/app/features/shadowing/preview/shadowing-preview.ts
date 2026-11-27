import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  HostListener,
  Injector,
  afterNextRender,
  computed,
  inject,
  signal,
  viewChild,
  ElementRef,
} from '@angular/core';
import { CdkTrapFocus } from '@angular/cdk/a11y';
import { RouterLink } from '@angular/router';
import { of } from 'rxjs';
import { UserService } from '../../user/services/user-service';
import { WordlistStore } from '../../wordlist/services/wordlist-store';
import { AuthService } from '../../../core/services/auth.service';
import { TranslocoDirective, provideTranslocoScope } from '@jsverse/transloco';
import { HomeSidebarComponent } from '../../home/components/home-sidebar/home-sidebar';
import { StrokeIcon } from '../../../shared/components/stroke-icon/stroke-icon';
import {
  PREVIEW_SENTENCES,
  SHADOWING_PREVIEW_EN,
  SHADOWING_PREVIEW_VI,
} from './shadowing-preview.i18n';

type PreviewStage = 'ready' | 'recording' | 'recorded' | 'processing' | 'result';

/** Isolated visual prototype: no microphone, media playback, scoring API or saved preferences. */
@Component({
  selector: 'app-shadowing-preview',
  standalone: true,
  imports: [RouterLink, TranslocoDirective, HomeSidebarComponent, StrokeIcon, CdkTrapFocus],
  providers: [
    // Keep the shared navigation visual, but never request a profile or change authentication.
    {
      provide: UserService,
      useValue: {
        getMe: () =>
          of({
            data: {
              userName: 'Minh Anh',
              email: 'preview@tnenglish.com',
              role: 'USER',
              premiumActive: true,
            },
          }),
      },
    },
    { provide: WordlistStore, useValue: { learningCount: () => 0 } },
    { provide: AuthService, useValue: { logout: () => of(null) } },
    provideTranslocoScope({
      scope: 'shadowing-preview',
      alias: 'shadowingPreview',
      loader: {
        vi: () => Promise.resolve(SHADOWING_PREVIEW_VI),
        en: () => Promise.resolve(SHADOWING_PREVIEW_EN),
      },
    }),
  ],
  templateUrl: './shadowing-preview.html',
  styleUrl: './shadowing-preview.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ShadowingPreviewComponent {
  private readonly destroyRef = inject(DestroyRef);
  private readonly injector = inject(Injector);
  private timer: ReturnType<typeof setInterval> | null = null;
  private processingTimer: ReturnType<typeof setTimeout> | null = null;
  private listOpener: HTMLElement | null = null;
  readonly stageControl = viewChild<ElementRef<HTMLButtonElement>>('stageControl');
  readonly listTrigger = viewChild<ElementRef<HTMLButtonElement>>('listTrigger');
  readonly sentences = PREVIEW_SENTENCES;
  readonly index = signal(1);
  readonly stage = signal<PreviewStage>('ready');
  readonly drawerOpen = signal(false);
  readonly listOpen = signal(false);
  readonly transcript = signal(true);
  readonly meaning = signal(false);
  readonly videoOpen = signal(false);
  readonly playing = signal(false);
  readonly recordingPlaying = signal(false);
  readonly elapsed = signal(0);
  readonly recordedSeconds = signal(4);
  readonly rate = signal(1);
  readonly loop = signal(false);
  readonly scores = signal<ReadonlyMap<number, number>>(
    new Map([
      [0, 100],
      [1, 88],
    ]),
  );
  readonly sentence = computed(() => this.sentences[this.index()]);
  readonly words = computed(() => this.sentence().text.split(/\s+/));
  readonly feedbackWord = computed(
    () =>
      this.words().find((word) => word.toLowerCase() === 'rose') ??
      this.words()[this.words().length - 1],
  );
  readonly resultScore = computed(() =>
    Math.round(((this.words().length - 1) / this.words().length) * 100),
  );
  readonly completed = computed(() => this.scores().size);
  readonly completion = computed(() =>
    Math.round((this.completed() / this.sentences.length) * 100),
  );
  readonly average = computed(() =>
    Math.round(
      [...this.scores().values()].reduce((sum, score) => sum + score, 0) / this.completed(),
    ),
  );
  readonly progress = computed(() =>
    Math.min(100, (this.elapsed() / this.sentence().seconds) * 100),
  );
  readonly demoMode = computed(() =>
    ['recorded', 'processing'].includes(this.stage())
      ? 'recorded'
      : this.stage() === 'result'
        ? 'result'
        : 'practice',
  );

  constructor() {
    this.destroyRef.onDestroy(() => {
      this.stopClock();
      if (this.processingTimer) clearTimeout(this.processingTimer);
    });
  }

  showStage(stage: 'ready' | 'recorded' | 'result'): void {
    this.stopClock();
    if (this.processingTimer) clearTimeout(this.processingTimer);
    this.processingTimer = null;
    this.playing.set(false);
    this.recordingPlaying.set(false);
    this.elapsed.set(0);
    this.index.set(1);
    this.stage.set(stage);
  }

  selectSentence(index: number): void {
    if (index < 0 || index >= this.sentences.length || this.stage() === 'processing') return;
    this.stopClock();
    this.index.set(index);
    this.stage.set('ready');
    this.elapsed.set(0);
    this.playing.set(false);
    this.recordingPlaying.set(false);
    this.meaning.set(false);
    this.closeList();
    // Keep the learner at the sentence, never scroll the page to the sentence rail.
    this.focusStageControl();
  }

  togglePlayback(recording = false): void {
    if (this.stage() === 'recording' || this.stage() === 'processing') return;
    const wasPlaying = recording ? this.recordingPlaying() : this.playing();
    this.stopClock();
    this.playing.set(false);
    this.recordingPlaying.set(false);
    if (wasPlaying) return;
    if (this.elapsed() >= this.sentence().seconds) this.elapsed.set(0);
    (recording ? this.recordingPlaying : this.playing).set(true);
    this.timer = setInterval(() => {
      const next = this.elapsed() + 0.1 * this.rate();
      if (next >= this.sentence().seconds) {
        if (this.loop() && !recording) this.elapsed.set(0);
        else {
          this.elapsed.set(this.sentence().seconds);
          this.playing.set(false);
          this.recordingPlaying.set(false);
          this.stopClock();
        }
      } else this.elapsed.set(next);
    }, 100);
  }

  replay(): void {
    this.elapsed.set(0);
    if (!this.playing()) this.togglePlayback();
  }

  seek(event: Event): void {
    this.elapsed.set(Number((event.target as HTMLInputElement).value));
  }

  cycleRate(): void {
    const rates = [0.75, 1, 1.25, 1.5];
    this.rate.set(rates[(rates.indexOf(this.rate()) + 1) % rates.length]);
  }

  toggleRecording(): void {
    if (this.stage() === 'processing') return;
    this.stopClock();
    this.playing.set(false);
    this.recordingPlaying.set(false);
    if (this.stage() === 'recording') {
      this.recordedSeconds.set(Math.max(1, Math.round(this.elapsed())));
      this.stage.set('recorded');
      this.elapsed.set(0);
    } else {
      this.stage.set('recording');
      this.elapsed.set(0);
      this.timer = setInterval(() => {
        this.elapsed.update((value) => value + 1);
        if (this.elapsed() >= 120) this.toggleRecording();
      }, 1000);
    }
    this.focusStageControl();
  }

  submit(): void {
    this.stopClock();
    this.playing.set(false);
    this.recordingPlaying.set(false);
    this.stage.set('processing');
    this.processingTimer = setTimeout(() => {
      this.stage.set('result');
      this.scores.update((scores) => new Map(scores).set(this.index(), this.resultScore()));
      this.processingTimer = null;
      this.focusStageControl();
    }, 700);
  }

  resetRecording(): void {
    this.stopClock();
    this.stage.set('ready');
    this.elapsed.set(0);
    this.playing.set(false);
    this.recordingPlaying.set(false);
    this.focusStageControl();
  }

  openList(): void {
    this.listOpener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    this.listOpen.set(true);
  }

  closeList(): void {
    if (!this.listOpen()) return;
    this.listOpen.set(false);
    const opener = this.listOpener;
    this.listOpener = null;
    afterNextRender(() => opener?.focus({ preventScroll: true }), { injector: this.injector });
  }

  @HostListener('window:keydown', ['$event'])
  onKeydown(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      this.closeList();
      return;
    }
    if (
      this.drawerOpen() ||
      this.listOpen() ||
      event.repeat ||
      event.ctrlKey ||
      event.altKey ||
      event.metaKey
    )
      return;
    const target = event.target as HTMLElement | null;
    if (target?.closest('button, input, select, textarea, a, summary, [contenteditable="true"]'))
      return;
    if (event.code === 'Space') {
      event.preventDefault();
      this.togglePlayback();
    } else if (event.key.toLowerCase() === 'r') {
      event.preventDefault();
      this.toggleRecording();
    }
  }

  formatTime(seconds: number): string {
    return `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;
  }

  private focusStageControl(): void {
    afterNextRender(() => this.stageControl()?.nativeElement.focus({ preventScroll: true }), {
      injector: this.injector,
    });
  }

  private stopClock(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }
}
