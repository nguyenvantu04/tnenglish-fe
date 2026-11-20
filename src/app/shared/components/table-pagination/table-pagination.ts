import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import { DropdownDefaultsDirective } from '../../directives/dropdown-defaults';
import { FormsModule } from '@angular/forms';
import { NgSelectComponent } from '@ng-select/ng-select';
import { PaginatorModule, PaginatorState } from 'primeng/paginator';

@Component({
  selector: 'app-table-pagination',
  standalone: true,
  imports: [
    DropdownDefaultsDirective,
    TranslocoDirective,
    PaginatorModule,
    FormsModule,
    NgSelectComponent,
  ],
  templateUrl: './table-pagination.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TablePaginationComponent {
  readonly page = input.required<number>();
  readonly size = input.required<number>();
  readonly total = input.required<number>();
  readonly totalPages = input.required<number>();
  readonly count = input.required<number>();
  readonly busy = input(false);
  readonly pageChange = output<number>();
  readonly sizeChange = output<number>();
  readonly sizes = [10, 20, 50];
  readonly pageOptions = computed(() =>
    Array.from({ length: Math.max(0, this.totalPages()) }, (_, index) => ({
      label: String(index + 1),
      value: index,
    })),
  );
  readonly from = computed(() => (this.count() ? this.page() * this.size() + 1 : 0));
  readonly to = computed(() => (this.count() ? this.page() * this.size() + this.count() : 0));

  changePage(event: PaginatorState): void {
    if (this.busy()) return;
    if (event.rows !== undefined && event.rows !== this.size()) this.resize(event.rows);
    else if (event.page !== undefined) this.goTo(event.page);
  }

  goTo(page: number): void {
    if (
      !this.busy() &&
      Number.isSafeInteger(page) &&
      page >= 0 &&
      page < this.totalPages() &&
      page !== this.page()
    ) {
      this.pageChange.emit(page);
    }
  }

  resize(size: number): void {
    if (!this.busy() && [10, 20, 50].includes(size) && size !== this.size())
      this.sizeChange.emit(size);
  }
}
