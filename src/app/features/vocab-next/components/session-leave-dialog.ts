import { DOCUMENT } from '@angular/common';
import {
  ChangeDetectionStrategy, Component, ElementRef, effect, inject, input, output, viewChild,
} from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import { ButtonModule } from 'primeng/button';
import { DialogModule } from 'primeng/dialog';

/** Presentation only. The player retains confirmation, identity and pending-write policy. */
@Component({
  selector: 'app-session-leave-dialog',
  standalone: true,
  imports: [TranslocoDirective, DialogModule, ButtonModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <p-dialog *transloco="let t"
      [visible]="visible()" (visibleChange)="onVisibleChange($event)"
      [header]="t('vocabNext.player.leaveConfirm')"
      [modal]="true" [draggable]="false" [resizable]="false"
      [dismissableMask]="false" [closable]="true" [closeOnEscape]="true"
      [closeAriaLabel]="t('vocabNext.player.leaveNo')"
      [focusTrap]="true" [focusOnShow]="false" [blockScroll]="true"
      [motionOptions]="{ disabled: true }" [maskMotionOptions]="{ disabled: true }"
      [style]="{ width: '30rem', maxWidth: 'calc(100vw - 2rem)' }"
      [pt]="{ root: { 'aria-describedby': 'session-leave-warning' } }"
      (onShow)="focusStay()" (onHide)="restoreFocus()"
    >
      <p id="session-leave-warning" class="text-sm text-[var(--color-on-surface-muted)]">
        {{ t('vocabNext.player.leaveWriteWarning') }}
      </p>
      <div class="mt-4 flex flex-wrap justify-end gap-3">
        <button #stayButton data-leave-decision="stay" pButton type="button" [outlined]="true" (click)="decided.emit(false)">
          {{ t('vocabNext.player.leaveNo') }}
        </button>
        <button data-leave-decision="leave" pButton type="button" (click)="decided.emit(true)">
          {{ t('vocabNext.player.leaveYes') }}
        </button>
      </div>
    </p-dialog>
  `,
})
export class SessionLeaveDialog {
  readonly visible = input(false);
  readonly decided = output<boolean>();
  private readonly document = inject(DOCUMENT);
  private readonly stayButton = viewChild<ElementRef<HTMLButtonElement>>('stayButton');
  private returnFocus: HTMLElement | null = null;

  constructor() {
    effect(() => {
      if (this.visible()) {
        const active = this.document.activeElement;
        this.returnFocus = active instanceof HTMLElement ? active : null;
      }
    });
  }

  focusStay(): void {
    if (this.visible()) this.stayButton()?.nativeElement.focus();
  }

  onVisibleChange(visible: boolean): void {
    if (!visible && this.visible()) this.decided.emit(false);
  }

  restoreFocus(): void {
    if (this.visible()) return;
    const target = this.returnFocus;
    this.returnFocus = null;
    if (target?.isConnected) target.focus();
  }
}
