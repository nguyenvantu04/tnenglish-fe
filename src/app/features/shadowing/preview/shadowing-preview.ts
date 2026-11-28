import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  HostListener,
  Injector,
  afterNextRender,
  computed,
  effect,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { CdkTrapFocus } from '@angular/cdk/a11y';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { TranslocoDirective, TranslocoService, provideTranslocoScope } from '@jsverse/transloco';
import { of } from 'rxjs';
import { AuthService } from '../../../core/services/auth.service';
import { StrokeIcon } from '../../../shared/components/stroke-icon/stroke-icon';
import { HomeSidebarComponent } from '../../home/components/home-sidebar/home-sidebar';
import { UserService } from '../../user/services/user-service';
import { WordlistStore } from '../../wordlist/services/wordlist-store';
import {
  PREVIEW_SENTENCES,
  SHADOWING_PREVIEW_EN,
  SHADOWING_PREVIEW_VI,
} from './shadowing-preview.i18n';

type PreviewStage = 'ready' | 'recording' | 'recorded' | 'processing' | 'result';

/** Local design prototype. No media, microphone, scoring, progress or preference writes. */
@Component({
  selector: 'app-shadowing-preview',
  standalone: true,
  imports: [RouterLink, TranslocoDirective, HomeSidebarComponent, StrokeIcon, CdkTrapFocus],
  providers: [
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
  private readonly transloco = inject(TranslocoService);
  private playbackTimer: ReturnType<typeof setInterval> | null = null;
  private recordingTimer: ReturnType<typeof setInterval> | null = null;
  private processingTimer: ReturnType<typeof setTimeout> | null = null;
  private listOpener: HTMLElement | null = null;

  readonly sidebar = viewChild(HomeSidebarComponent);
  readonly stageControl = viewChild<ElementRef<HTMLButtonElement>>('stageControl');
  readonly optionsMenu = viewChild<ElementRef<HTMLDetailsElement>>('optionsMenu');
  readonly sentenceHeading = viewChild<ElementRef<HTMLElement>>('sentenceHeading');
  readonly resultHeading = viewChild<ElementRef<HTMLElement>>('resultHeading');
  readonly reviewMode = inject(ActivatedRoute).snapshot.queryParamMap.get('review') === '1';
  readonly sentences = PREVIEW_SENTENCES;
  readonly index = signal(1);
  readonly stage = signal<PreviewStage>('ready');
  readonly drawerOpen = signal(false);
  readonly listOpen = signal(false);
  readonly focusMode = signal(false);
  readonly transcript = signal(true);
  readonly meaning = signal(false);
  readonly videoMode = signal(true);
  readonly playing = signal(false);
  readonly recordingPlaying = signal(false);
  readonly sampleElapsed = signal(0);
  readonly voiceElapsed = signal(0);
  readonly recordingElapsed = signal(0);
  readonly recordedSeconds = signal(4);
  readonly hasRecording = signal(false);
  readonly rate = signal(1);
  readonly loop = signal(false);
  readonly scores = signal<ReadonlyMap<number, number>>(
    new Map([
      [0, 67],
      [1, 88],
    ]),
  );

  readonly sentence = computed(() => this.sentences[this.index()]);
  readonly words = computed(() => this.sentence().text.split(/\s+/));
  readonly feedbackIndex = computed(() => {
    const rose = this.words().findIndex((word) => word.toLowerCase() === 'rose');
    return rose >= 0 ? rose : Math.max(0, this.words().length - 1);
  });
  readonly feedbackWord = computed(() => this.words()[this.feedbackIndex()].replace(/[.,?!]/g, ''));
  readonly recognizedText = computed(() =>
    this.words()
      .filter((_, index) => index !== this.feedbackIndex())
      .join(' '),
  );
  readonly resultScore = computed(() =>
    Math.round(((this.words().length - 1) / this.words().length) * 100),
  );
  readonly scoreTone = computed(() =>
    this.resultScore() >= 80 ? 'good' : this.resultScore() >= 60 ? 'mid' : 'low',
  );
  readonly completed = computed(() => this.scores().size);
  readonly completion = computed(() => (this.completed() / this.sentences.length) * 100);
  readonly locked = computed(() => this.stage() === 'recording' || this.stage() === 'processing');
  readonly sampleProgress = computed(() => (this.sampleElapsed() / this.sentence().seconds) * 100);
  readonly voiceProgress = computed(() => (this.voiceElapsed() / this.recordedSeconds()) * 100);

  constructor() {
    effect(() => this.sidebar()?.active.set('/home/shadowing'));
    this.destroyRef.onDestroy(() => this.stopAll());
  }

  setVideoMode(video: boolean): void {
    if (this.locked()) return;
    this.videoMode.set(video);
  }

  selectSentence(index: number): void {
    if (index < 0 || index >= this.sentences.length || this.locked()) return;
    this.stopAll();
    this.index.set(index);
    this.stage.set('ready');
    this.sampleElapsed.set(0);
    this.voiceElapsed.set(0);
    this.hasRecording.set(false);
    this.meaning.set(false);
    this.closeList(false);
    afterNextRender(() => this.sentenceHeading()?.nativeElement.focus(), {
      injector: this.injector,
    });
  }

  togglePlayback(recording = false): void {
    if (this.locked() || (recording && !this.hasRecording())) return;
    const wasPlaying = recording ? this.recordingPlaying() : this.playing();
    this.stopPlayback();
    if (wasPlaying) return;
    const elapsed = recording ? this.voiceElapsed : this.sampleElapsed;
    const duration = recording ? this.recordedSeconds() : this.sentence().seconds;
    if (elapsed() >= duration) elapsed.set(0);
    (recording ? this.recordingPlaying : this.playing).set(true);
    this.playbackTimer = setInterval(() => {
      const next = elapsed() + 0.1 * (recording ? 1 : this.rate());
      if (next < duration) elapsed.set(next);
      else if (this.loop() && !recording) elapsed.set(0);
      else {
        elapsed.set(duration);
        this.stopPlayback();
      }
    }, 100);
  }

  replay(): void {
    if (this.locked()) return;
    this.stopPlayback();
    this.sampleElapsed.set(0);
    this.togglePlayback();
  }

  seek(event: Event, recording = false): void {
    if (this.locked()) return;
    (recording ? this.voiceElapsed : this.sampleElapsed).set(
      Number((event.target as HTMLInputElement).value),
    );
  }

  cycleRate(): void {
    if (this.locked()) return;
    const rates = [0.5, 0.75, 1, 1.25, 1.5];
    this.rate.set(rates[(rates.indexOf(this.rate()) + 1) % rates.length]);
  }

  toggleRecording(): void {
    if (this.stage() !== 'ready' && this.stage() !== 'recording') return;
    this.stopPlayback();
    if (this.stage() === 'recording') {
      this.stopRecordingClock();
      this.recordedSeconds.set(Math.max(1, this.recordingElapsed()));
      this.hasRecording.set(true);
      this.voiceElapsed.set(0);
      this.stage.set('recorded');
    } else {
      this.recordingElapsed.set(0);
      this.stage.set('recording');
      this.recordingTimer = setInterval(() => {
        this.recordingElapsed.update((value) => value + 1);
        if (this.recordingElapsed() >= 120) this.toggleRecording();
      }, 1000);
    }
    this.focusStageControl();
  }

  submit(): void {
    if (this.stage() !== 'recorded') return;
    this.stopPlayback();
    this.stage.set('processing');
    this.processingTimer = setTimeout(() => {
      this.processingTimer = null;
      this.stage.set('result');
      this.scores.update((scores) => new Map(scores).set(this.index(), this.resultScore()));
      this.focusResult();
    }, 900);
  }

  resetRecording(): void {
    if (this.locked()) return;
    this.stopAll();
    this.stage.set('ready');
    this.hasRecording.set(false);
    this.voiceElapsed.set(0);
    this.focusStageControl();
  }

  showPreviousResult(): void {
    if (this.locked()) return;
    this.stopAll();
    this.stage.set('result');
    this.hasRecording.set(false);
    this.focusResult();
  }

  showStage(stage: PreviewStage): void {
    this.stopAll();
    this.stage.set('ready');
    this.hasRecording.set(false);
    this.sampleElapsed.set(0);
    this.voiceElapsed.set(0);
    if (stage === 'recording') this.toggleRecording();
    else if (stage === 'processing') {
      this.hasRecording.set(true);
      this.stage.set('recorded');
      this.submit();
    } else {
      this.hasRecording.set(stage === 'recorded' || stage === 'result');
      this.recordedSeconds.set(4);
      this.stage.set(stage);
    }
  }

  openList(): void {
    this.closeOptions();
    this.listOpener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    this.listOpen.set(true);
  }

  closeList(restore = true): void {
    if (!this.listOpen()) return;
    this.listOpen.set(false);
    const opener = this.listOpener;
    this.listOpener = null;
    if (restore)
      afterNextRender(() => opener?.focus({ preventScroll: true }), { injector: this.injector });
  }

  toggleFocus(): void {
    this.focusMode.update((value) => !value);
    this.closeOptions();
    this.focusOptionsTrigger();
  }

  toggleLanguage(): void {
    const next = this.transloco.getActiveLang() === 'vi' ? 'en' : 'vi';
    this.transloco.setActiveLang(next);
    this.sidebar()?.currentLang.set(next);
    this.closeOptions();
    this.focusOptionsTrigger();
  }

  @HostListener('document:click', ['$event'])
  onOutsideClick(event: MouseEvent): void {
    if (event.target instanceof Node && !this.optionsMenu()?.nativeElement.contains(event.target))
      this.closeOptions();
  }

  @HostListener('window:keydown', ['$event'])
  onKeydown(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      if (this.listOpen()) this.closeList();
      else if (this.optionsMenu()?.nativeElement.open) {
        this.closeOptions();
        this.optionsMenu()?.nativeElement.querySelector('summary')?.focus();
      }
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
    if (
      event.key.toLowerCase() === 'r' &&
      this.stage() === 'recording' &&
      target?.closest('.record-action')
    ) {
      event.preventDefault();
      this.toggleRecording();
      return;
    }
    if (target?.closest('button,input,select,textarea,a,summary,[contenteditable="true"]')) return;
    if (event.code === 'Space') {
      event.preventDefault();
      this.togglePlayback();
    } else if (
      event.key.toLowerCase() === 'r' &&
      (this.stage() === 'ready' || this.stage() === 'recording')
    ) {
      event.preventDefault();
      this.toggleRecording();
    }
  }

  formatTime(seconds: number): string {
    return `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;
  }

  private closeOptions(): void {
    const menu = this.optionsMenu()?.nativeElement;
    if (menu) menu.open = false;
  }

  private focusOptionsTrigger(): void {
    afterNextRender(() => this.optionsMenu()?.nativeElement.querySelector('summary')?.focus(), {
      injector: this.injector,
    });
  }

  private focusStageControl(): void {
    afterNextRender(() => this.stageControl()?.nativeElement.focus(), {
      injector: this.injector,
    });
  }

  private focusResult(): void {
    afterNextRender(() => this.resultHeading()?.nativeElement.focus(), {
      injector: this.injector,
    });
  }

  private stopPlayback(): void {
    if (this.playbackTimer) clearInterval(this.playbackTimer);
    this.playbackTimer = null;
    this.playing.set(false);
    this.recordingPlaying.set(false);
  }

  private stopRecordingClock(): void {
    if (this.recordingTimer) clearInterval(this.recordingTimer);
    this.recordingTimer = null;
  }

  private stopAll(): void {
    this.stopPlayback();
    this.stopRecordingClock();
    if (this.processingTimer) clearTimeout(this.processingTimer);
    this.processingTimer = null;
  }
}
