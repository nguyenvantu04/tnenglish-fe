import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { NgSelectComponent } from '@ng-select/ng-select';
import { DropdownDefaultsDirective } from '../../directives/dropdown-defaults';
import { TranslocoDirective } from '@jsverse/transloco';
import { StrokeIcon } from '../stroke-icon/stroke-icon';

@Component({
  selector: 'app-pagination',
  standalone: true,
  imports: [
    TranslocoDirective,
    StrokeIcon,
    FormsModule,
    NgSelectComponent,
    DropdownDefaultsDirective,
  ],
  templateUrl: './pagination.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PaginationComponent {
  readonly currentPage = input.required<number>();
  readonly totalPages = input.required<number>();
  readonly totalElements = input(0);
  readonly pageSize = input(20);
  readonly pageSizeOptions = input<readonly number[]>([10, 20, 50]);
  readonly showPageSize = input(false);
  readonly loading = input(false);
  readonly pageChange = output<number>();
  readonly pageSizeChange = output<number>();

  readonly hasTotal = computed(() => this.totalElements() > 0);
  readonly hasPages = computed(() => this.totalPages() >= 1);

  readonly pages = computed(() => {
    const total = this.totalPages();
    const current = this.currentPage();
    if (total <= 0) return [];
    if (total === 1) return [0];
    const visible = new Set([0, total - 1, current - 1, current, current + 1]);
    if (current < 3) [1, 2, 3].forEach((page) => visible.add(page));
    if (current > total - 4) [total - 4, total - 3, total - 2].forEach((page) => visible.add(page));
    const result: number[] = [];
    for (const page of [...visible]
      .filter((page) => page >= 0 && page < total)
      .sort((a, b) => a - b)) {
      const previous = result.at(-1);
      if (previous !== undefined && page - previous > 1) {
        result.push(page - previous === 2 ? previous + 1 : -1);
      }
      result.push(page);
    }
    return result;
  });

  goTo(page: number): void {
    if (
      !this.loading() &&
      Number.isSafeInteger(page) &&
      page >= 0 &&
      page < this.totalPages() &&
      page !== this.currentPage()
    ) {
      this.pageChange.emit(page);
    }
  }

  resize(size: number): void {
    if (!this.loading() && this.pageSizeOptions().includes(size) && size !== this.pageSize()) {
      this.pageSizeChange.emit(size);
    }
  }
}
