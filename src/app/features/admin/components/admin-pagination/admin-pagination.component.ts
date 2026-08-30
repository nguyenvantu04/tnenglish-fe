import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';

@Component({
  selector: 'app-admin-pagination',
  standalone: true,
  imports: [TranslocoDirective],
  templateUrl: './admin-pagination.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AdminPaginationComponent {
  readonly page = input(0);
  readonly size = input(20);
  readonly totalElements = input(0);
  readonly totalPages = input(0);
  readonly hasNext = input(false);
  readonly hasPrevious = input(false);
  readonly pageChange = output<number>();

  previous(): void {
    if (this.hasPrevious()) {
      this.pageChange.emit(this.page() - 1);
    }
  }

  next(): void {
    if (this.hasNext()) {
      this.pageChange.emit(this.page() + 1);
    }
  }
}