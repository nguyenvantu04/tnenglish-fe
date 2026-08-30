import { ChangeDetectionStrategy, Component, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslocoDirective } from '@jsverse/transloco';

@Component({
  selector: 'app-admin-filter-bar',
  standalone: true,
  imports: [FormsModule, TranslocoDirective],
  templateUrl: './admin-filter-bar.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AdminFilterBarComponent {
  readonly placeholder = input('');
  readonly search = output<string>();
  readonly reset = output<void>();

  readonly keyword = signal('');

  submit(): void {
    this.search.emit(this.keyword());
  }

  clear(): void {
    this.keyword.set('');
    this.reset.emit();
  }
}