import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';

@Component({
  selector: 'app-admin-confirm-dialog',
  standalone: true,
  imports: [TranslocoDirective],
  templateUrl: './admin-confirm-dialog.html',
  styleUrl: '../../styles/admin-shells.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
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
