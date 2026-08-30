import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';

@Component({
  selector: 'app-admin-loading-state',
  standalone: true,
  imports: [TranslocoDirective],
  templateUrl: './admin-loading-state.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AdminLoadingStateComponent {
  readonly label = input('');
  readonly rows = input(3);
}
