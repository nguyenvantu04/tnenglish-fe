import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';

@Component({
  selector: 'app-admin-error-state',
  standalone: true,
  imports: [TranslocoDirective],
  templateUrl: './admin-error-state.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AdminErrorStateComponent {
  readonly message = input('');
  readonly retry = output<void>();
}
