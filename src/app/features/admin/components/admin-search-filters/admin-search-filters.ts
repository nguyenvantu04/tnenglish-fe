import { ChangeDetectionStrategy, Component, computed, input, model, output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslocoDirective } from '@jsverse/transloco';
import { StrokeIcon } from '../../../../shared/components/stroke-icon/stroke-icon';

export interface AdminActiveFilterChip {
  id: string;
  label: string;
  valueLabel: string;
}

@Component({
  selector: 'app-admin-search-filters',
  standalone: true,
  imports: [TranslocoDirective, FormsModule, StrokeIcon],
  templateUrl: './admin-search-filters.html',
  host: {
    class: 'block',
    '[class.mb-5]': '!compact()',
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AdminSearchFiltersComponent {
  private static nextId = 0;
  readonly searchInputId = `admin-search-${AdminSearchFiltersComponent.nextId++}`;
  readonly compact = input(false);
  readonly title = input('');
  readonly description = input('');
  readonly searchPlaceholder = input('');
  readonly showSearch = input(true);
  readonly searchLabel = input('');
  readonly searchMaxLength = input<number | null>(null);
  readonly keyword = model('');
  readonly searchDisabled = input(false);
  readonly activeFilters = input<readonly AdminActiveFilterChip[]>([]);

  readonly hasActiveFilters = computed(() => this.activeFilters().length > 0);

  readonly search = output<string>();
  readonly removeFilter = output<string>();
  readonly resetAll = output<void>();

  triggerSearch(): void {
    if (!this.searchDisabled()) {
      this.search.emit(this.keyword());
    }
  }

  clearKeyword(): void {
    if (!this.searchDisabled()) {
      this.keyword.set('');
      this.search.emit('');
    }
  }

  removeChip(id: string): void {
    this.removeFilter.emit(id);
  }
}
