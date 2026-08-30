import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { AdminEmptyStateComponent } from '../admin-empty-state/admin-empty-state.component';
import { AdminErrorStateComponent } from '../admin-error-state/admin-error-state.component';
import { AdminLoadingStateComponent } from '../admin-loading-state/admin-loading-state.component';

@Component({
  selector: 'app-admin-data-table',
  standalone: true,
  imports: [AdminEmptyStateComponent, AdminErrorStateComponent, AdminLoadingStateComponent],
  templateUrl: './admin-data-table.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AdminDataTableComponent {
  readonly loading = input(false);
  readonly error = input<string | null>(null);
  readonly empty = input(false);
  readonly emptyTitle = input('');
  readonly emptyDescription = input('');
  readonly retry = output<void>();
}