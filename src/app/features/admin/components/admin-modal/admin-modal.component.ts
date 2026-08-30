import { ChangeDetectionStrategy, Component, ElementRef, input, output, ViewChild } from '@angular/core';

@Component({
  selector: 'app-admin-modal',
  standalone: true,
  templateUrl: './admin-modal.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AdminModalComponent {
  readonly open = input(false);
  readonly title = input('');
  readonly busy = input(false);
  readonly size = input<'sm' | 'md' | 'lg'>('md');
  readonly close = output<void>();

  @ViewChild('panel') panel?: ElementRef;

  readonly titleId = 'admin-modal-title';

  sizeClass() {
    switch (this.size()) {
      case 'sm': return 'max-w-md';
      case 'lg': return 'max-w-4xl';
      default: return 'max-w-2xl';
    }
  }

  onBackdropClick() {
    if (!this.busy()) {
      this.close.emit();
    }
  }
}