import { DestroyRef, Directive, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NgSelectComponent } from '@ng-select/ng-select';
import { TranslocoService } from '@jsverse/transloco';

/** Shared behavior and localized auxiliary text for every application dropdown. */
@Directive({ selector: 'ng-select', standalone: true })
export class DropdownDefaultsDirective {
  private readonly select = inject(NgSelectComponent);
  private readonly transloco = inject(TranslocoService);
  private readonly destroyRef = inject(DestroyRef);

  constructor() {
    // Escape table/dialog clipping without replacing ng-select's keyboard/ARIA behavior.
    this.select.appendTo.set('body');
    this.select.tabFocusOnClearButton.set(true);
    // selectTranslate waits for the language bundle; langChanges$ can fire before it loads.
    const labels = [
      ['common.dropdown.noResults', this.select.notFoundText],
      ['common.loading', this.select.loadingText],
      ['common.dropdown.typeToSearch', this.select.typeToSearchText],
      ['common.dropdown.clear', this.select.clearAllText],
      ['common.dropdown.options', this.select.ariaLabelDropdown],
    ] as const;
    for (const [key, target] of labels) {
      this.transloco
        .selectTranslate<string>(key)
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe((value) => target.set(value));
    }
  }
}
