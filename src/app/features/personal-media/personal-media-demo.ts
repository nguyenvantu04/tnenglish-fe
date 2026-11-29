import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  afterNextRender,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { StrokeIcon } from '../../shared/components/stroke-icon/stroke-icon';

// A fast, silent, beautiful walkthrough of the actual library/import/editor/practice flow.
// No media, microphone, API request, score or real processing is started here.
const STAGES = [0, 4200, 8400] as const;
const DURATION = 13000;
function stageAt(position: number) {
  if (position < STAGES[1]) return 0;
  if (position < STAGES[2]) return 1;
  return 2;
}
@Component({
  selector: 'app-personal-media-demo',
  imports: [TranslocoDirective, StrokeIcon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './personal-media-demo.html',
  styleUrl: './personal-media-demo.css',
})
export class PersonalMediaDemo {
  readonly elapsed = signal(0);
  readonly playing = signal(false);
  readonly reduced = signal(true);
  readonly visible = signal(false);
  readonly hidden = signal(true);
  readonly ended = computed(() => this.elapsed() >= DURATION);
  readonly step = computed(() => stageAt(this.elapsed()));
  readonly speaking = computed(() => this.elapsed() >= 10700);
  readonly fileChosen = computed(() => this.elapsed() >= 800);
  readonly consent = computed(() => this.elapsed() >= 1500);
  readonly processing = computed(() => this.elapsed() >= 2200);
  readonly preparingAudio = computed(() => this.elapsed() < 3000);
  readonly awaitingReview = computed(() => this.elapsed() >= 3200);
  readonly typing = computed(() => this.elapsed() >= 8800 && this.elapsed() < 10200);
  readonly checked = computed(() => this.elapsed() >= 10200);
  readonly reviewed = computed(() => this.elapsed() >= 5800);
  readonly saved = computed(() => this.elapsed() >= 7200);
  readonly recording = computed(() => this.elapsed() >= 11100 && this.elapsed() < 12200);
  readonly recorded = computed(() => this.elapsed() >= 12200);
  readonly typed = computed(() => {
    const text = this.i18n.translate('personal.demoSentence');
    return text.slice(
      0,
      Math.max(0, Math.min(text.length, Math.floor((this.elapsed() - 8800) / 38))),
    );
  });
  readonly playingSample = computed(
    () =>
      (this.elapsed() >= 4600 && this.elapsed() < 5800) ||
      (this.elapsed() >= 8800 && this.elapsed() < 10000) ||
      (this.elapsed() >= 12200 && this.elapsed() < 12900),
  );
  private readonly i18n = inject(TranslocoService);
  private readonly playbackRun = signal(0);
  private readonly host = inject(ElementRef<HTMLElement>);
  private readonly destroy = inject(DestroyRef);

  constructor() {
    afterNextRender(() => {
      const media = matchMedia('(prefers-reduced-motion: reduce)');
      const change = () => {
        this.reduced.set(media.matches);
        if (media.matches) this.playing.set(false);
      };
      change();
      this.hidden.set(document.hidden);
      media.addEventListener('change', change);
      let autoStarted = false;
      const observer = new IntersectionObserver(
        (entries) => {
          this.visible.set(entries[0]?.isIntersecting ?? false);
          if (this.visible() && !autoStarted) {
            autoStarted = true;
            this.playing.set(!this.reduced());
          }
        },
        { threshold: 0.25 },
      );
      observer.observe(this.host.nativeElement);
      const visibility = () => this.hidden.set(document.hidden);
      document.addEventListener('visibilitychange', visibility);
      this.destroy.onDestroy(() => {
        observer.disconnect();
        media.removeEventListener('change', change);
        document.removeEventListener('visibilitychange', visibility);
      });
    });
    effect((onCleanup) => {
      this.playbackRun();
      if (!this.playing() || !this.visible() || this.hidden() || this.reduced()) return;
      let position = untracked(this.elapsed);
      let previous: number | null = null;
      let lastPaint = position;
      let frame = 0;
      const tick = (now: number) => {
        const delta = previous === null ? 0 : Math.min(64, now - previous);
        previous = now;
        position = Math.min(DURATION, position + delta);
        // Smooth compositor progress; Angular only updates scene content ~15 times/s.
        const index = stageAt(position);
        const end = index === 2 ? DURATION : STAGES[index + 1];
        this.host.nativeElement.style.setProperty(
          '--demo-progress',
          String((position - STAGES[index]) / (end - STAGES[index])),
        );
        if (position - lastPaint >= 64 || position === DURATION) {
          this.elapsed.set(position);
          lastPaint = position;
        }
        if (position < DURATION) frame = requestAnimationFrame(tick);
        else this.playing.set(false);
      };
      frame = requestAnimationFrame(tick);
      onCleanup(() => cancelAnimationFrame(frame));
    });
  }
  toggle() {
    if (this.reduced()) return;
    if (this.ended()) this.elapsed.set(0);
    this.playing.update((value) => !value);
  }
  replay() {
    this.playing.set(false);
    this.elapsed.set(0);
    this.playbackRun.update((value) => value + 1);
    this.host.nativeElement.style.setProperty('--demo-progress', '0');
    this.playing.set(!this.reduced());
  }
  selectStep(index: number) {
    this.playing.set(false);
    // Manual/reduced-motion navigation shows a stable, representative scene.
    this.elapsed.set([1600, 6000, 9500][index] ?? 0);
    this.host.nativeElement.style.setProperty('--demo-progress', '0');
  }
  selectMode(speaking: boolean) {
    this.playing.set(false);
    this.elapsed.set(speaking ? 11500 : 9500);
    this.host.nativeElement.style.setProperty('--demo-progress', speaking ? '.85' : '.325');
  }
}
