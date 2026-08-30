import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';

@Component({
  selector: 'app-admin-page-header',
  standalone: true,
  templateUrl: './admin-page-header.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AdminPageHeaderComponent {
  readonly title = input('');
  readonly description = input('');
  readonly actionLabel = input('');
  readonly sticky = input(false);
  readonly action = output<void>();
}