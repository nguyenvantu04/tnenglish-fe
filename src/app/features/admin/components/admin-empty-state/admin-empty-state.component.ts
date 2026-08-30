import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';

@Component({
  selector: 'app-admin-empty-state',
  standalone: true,
  imports: [TranslocoDirective],
  templateUrl: './admin-empty-state.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AdminEmptyStateComponent {
  readonly title = input('');
  readonly description = input('');
  readonly actionLabel = input<string | null>(null);
  readonly action = output<void>();
}