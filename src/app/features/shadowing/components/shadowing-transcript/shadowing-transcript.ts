import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  effect,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { CdkTrapFocus } from '@angular/cdk/a11y';
import { TranslocoDirective } from '@jsverse/transloco';
import { StrokeIcon } from '../../../../shared/components/stroke-icon/stroke-icon';
import { WordCaptureDirective } from '../../../wordlist/capture/word-capture.directive';

@Component({
  selector: 'app-shadowing-transcript',
  imports: [CdkTrapFocus, TranslocoDirective, StrokeIcon, WordCaptureDirective],
  templateUrl: './shadowing-transcript.html',
  styleUrl: './shadowing-transcript.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ShadowingTranscriptComponent {
  readonly text = input('');
  readonly visible = input(true);
  readonly captureRef = input<number | null>(null);
  readonly position = input('');
  readonly isOverflowing = signal(false);
  readonly expanded = signal(false);
  readonly viewport = viewChild<ElementRef<HTMLElement>>('viewport');
  readonly content = viewChild<ElementRef<HTMLElement>>('content');
  readonly dialog = viewChild<ElementRef<HTMLDialogElement>>('dialog');
  private readonly injector = inject(Injector);
  private opener: HTMLElement | null = null;

  constructor() {
    effect((onCleanup) => {
      this.text();
      this.position();
      const visible = this.visible();
      const viewport = this.viewport()?.nativeElement;
      const content = this.content()?.nativeElement;
      this.close(false);
      if (!visible || !viewport || !content) {
        this.isOverflowing.set(false);
        return;
      }
      // Content may change without changing the three-line viewport's dimensions.
      viewport.scrollTop = 0;
      let active = true;
      const measure = () => {
        if (active) this.isOverflowing.set(viewport.scrollHeight > viewport.clientHeight + 1);
      };
      const observer = new ResizeObserver(measure);
      observer.observe(viewport);
      observer.observe(content);
      const render = afterNextRender(measure, { injector: this.injector });
      void document.fonts.ready.then(measure);
      onCleanup(() => {
        active = false;
        observer.disconnect();
        render.destroy();
      });
    });
  }

  open(): void {
    const dialog = this.dialog()?.nativeElement;
    if (!this.visible() || !this.isOverflowing() || !dialog || dialog.open) return;
    this.opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    dialog.showModal();
    this.expanded.set(true);
    const body = dialog.querySelector<HTMLElement>('.full-transcript');
    if (body) body.scrollTop = 0;
  }

  close(restoreFocus = true): void {
    const dialog = this.dialog()?.nativeElement;
    if (!dialog?.open) return;
    dialog.close();
    this.expanded.set(false);
    if (restoreFocus) this.restoreFocus();
    else this.opener = null;
  }

  restoreFocus(): void {
    this.expanded.set(false);
    this.opener?.focus({ preventScroll: true });
    this.opener = null;
  }

  onBackdrop(event: MouseEvent): void {
    if (event.target === this.dialog()?.nativeElement) this.close();
  }
}
