import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslocoDirective } from '@jsverse/transloco';
import { NgSelectComponent } from '@ng-select/ng-select';
import { DropdownDefaultsDirective } from '../../../../shared/directives/dropdown-defaults';
import { StrokeIcon } from '../../../../shared/components/stroke-icon/stroke-icon';

@Component({
  selector: 'app-admin-pagination',
  standalone: true,
  imports: [
    TranslocoDirective,
    FormsModule,
    StrokeIcon,
    NgSelectComponent,
    DropdownDefaultsDirective,
  ],
  templateUrl: './admin-pagination.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AdminPaginationComponent {
  /** Page indices and pageChange remain zero-based for existing callers. */
  readonly currentPage = input.required<number>();
  readonly totalPages = input.required<number>();
  readonly totalElements = input<number>(0);
  readonly pageSize = input(20);
  readonly pageSizeOptions = input<readonly number[]>([10, 20, 50]);
  readonly showPageSize = input(false);
  readonly busy = input(false);

  readonly pageChange = output<number>();
  readonly pageSizeChange = output<number>();

  readonly rangeStart = computed(() =>
    this.totalElements() > 0
      ? Math.min(this.currentPage() * this.pageSize() + 1, this.totalElements())
      : 0,
  );
  readonly rangeEnd = computed(() =>
    Math.min((this.currentPage() + 1) * this.pageSize(), this.totalElements()),
  );
  readonly hasPrev = computed(() => this.currentPage() > 0);
  readonly hasNext = computed(() => this.currentPage() < this.totalPages() - 1);

  /** At most seven slots, including the first/last page and non-interactive gaps. */
  readonly pageNumbers = computed<(number | 'start-gap' | 'end-gap')[]>(() => {
    const total = this.totalPages();
    const current = this.currentPage();
    if (total <= 7) return Array.from({ length: Math.max(0, total) }, (_, page) => page);
    if (current <= 3) return [0, 1, 2, 3, 4, 'end-gap', total - 1];
    if (current >= total - 4)
      return [0, 'start-gap', total - 5, total - 4, total - 3, total - 2, total - 1];
    return [0, 'start-gap', current - 1, current, current + 1, 'end-gap', total - 1];
  });

  goTo(page: number): void {
    if (
      !this.busy() &&
      Number.isSafeInteger(page) &&
      page >= 0 &&
      page < this.totalPages() &&
      page !== this.currentPage()
    ) {
      this.pageChange.emit(page);
    }
  }

  resize(size: number): void {
    if (!this.busy() && this.pageSizeOptions().includes(size) && size !== this.pageSize()) {
      this.pageSizeChange.emit(size);
    }
  }
}
