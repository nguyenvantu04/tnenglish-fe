import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';

@Component({
  selector: 'app-admin-pagination',
  standalone: true,
  imports: [TranslocoDirective],
  templateUrl: './admin-pagination.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AdminPaginationComponent {
  readonly currentPage = input.required<number>();
  readonly totalPages = input.required<number>();
  readonly totalElements = input<number>(0);

  readonly pageChange = output<number>();

  readonly hasPrev = computed(() => this.currentPage() > 0);
  readonly hasNext = computed(() => this.currentPage() < this.totalPages() - 1);

  goTo(page: number): void {
    if (page >= 0 && page < this.totalPages()) {
      this.pageChange.emit(page);
    }
  }
}
