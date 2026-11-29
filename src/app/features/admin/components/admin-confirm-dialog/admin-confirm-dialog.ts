import { DOCUMENT } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  inject,
  input,
  output,
  viewChild,
} from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import { ButtonModule } from 'primeng/button';
import { Dialog, DialogModule } from 'primeng/dialog';
import { StrokeIcon } from '../../../../shared/components/stroke-icon/stroke-icon';

@Component({
  selector: 'app-admin-confirm-dialog',
  standalone: true,
  imports: [TranslocoDirective, ButtonModule, DialogModule, StrokeIcon],
  templateUrl: './admin-confirm-dialog.html',
  styleUrl: '../../styles/admin-shells.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(document:keydown.escape)': 'onEscape($event)' },
})
export class AdminConfirmDialogComponent {
  readonly title = input.required<string>();
  readonly message = input.required<string>();
  readonly warning = input<string>('');
  readonly confirmLabel = input<string>('');
  readonly cancelLabel = input<string>('');
  readonly danger = input<boolean>(false);
  readonly busy = input<boolean>(false);

  readonly confirmed = output<void>();
  readonly cancelled = output<void>();
  private readonly cancelButton = viewChild<ElementRef<HTMLButtonElement>>('cancelButton');
  private readonly dialog = viewChild(Dialog);
  private panel: HTMLElement | null = null;
  private readonly document = inject(DOCUMENT);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly opener = this.document.activeElement;

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      // PrimeNG removes its body-mounted panel during teardown; restore after that removal.
      setTimeout(() => {
        const active = this.document.activeElement;
        // Do not steal focus after navigation, or target a row removed by a successful delete.
        if (
          this.opener instanceof HTMLElement &&
          this.opener.isConnected &&
          (active === this.document.body ||
            active === null ||
            this.host.nativeElement.contains(active) ||
            this.panel?.contains(active))
        ) {
          this.opener.focus();
        }
      }, 0);
    });
  }

  focusCancel(): void {
    // The panel is appended to body, outside the component host and parent editor styles.
    this.panel = this.dialog()?.container() ?? null;
    this.cancelButton()?.nativeElement.focus();
  }

  onEscape(event: Event): void {
    if (event.defaultPrevented || this.busy()) return;
    this.requestCancel();
    event.preventDefault();
  }

  requestConfirm(): void {
    if (!this.busy()) {
      this.confirmed.emit();
    }
  }

  requestCancel(): void {
    if (!this.busy()) {
      this.cancelled.emit();
    }
  }
}
