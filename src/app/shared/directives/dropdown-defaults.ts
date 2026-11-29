import {
  DestroyRef,
  Directive,
  ElementRef,
  OnInit,
  booleanAttribute,
  inject,
  input,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { fromEvent } from 'rxjs';
import { NgSelectComponent } from '@ng-select/ng-select';
import { TranslocoService } from '@jsverse/transloco';

/** Shared behavior and localized auxiliary text for every application dropdown. */
@Directive({ selector: 'ng-select', standalone: true })
export class DropdownDefaultsDirective implements OnInit {
  readonly toggleOnRepeatClick = input(false, {
    alias: 'appDropdownToggleOnRepeatClick',
    transform: booleanAttribute,
  });
  private readonly select = inject(NgSelectComponent);
  private readonly transloco = inject(TranslocoService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly elementRef = inject(ElementRef<HTMLElement>);

  constructor() {
    this.select.tabFocusOnClearButton.set(true);

    // Opt-in for picker-like searchable selects. Capture the previous open state before
    // ng-select's mousedown handler, which otherwise always opens a searchable control.
    fromEvent<MouseEvent>(this.elementRef.nativeElement, 'mousedown', { capture: true })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((event) => this.closeOnRepeatClick(event));

    // Close open dropdown when any scrollable ancestor outside the panel itself scrolls
    fromEvent(document, 'scroll', { capture: true, passive: true })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((event) => {
        if (!this.select.isOpen()) return;
        const target = event.target as HTMLElement | null;
        if (target?.closest?.('.ng-dropdown-panel')) return;
        this.select.close();
      });

    // Close on window resize to prevent floating misaligned dropdowns
    fromEvent(window, 'resize', { passive: true })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        if (this.select.isOpen()) {
          this.select.close();
        }
      });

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

  private closeOnRepeatClick(event: MouseEvent): void {
    if (
      !this.toggleOnRepeatClick() ||
      event.button !== 0 ||
      !this.select.isOpen() ||
      this.select.disabled() ||
      this.select.multiple() ||
      !this.select.searchable()
    )
      return;
    const target = event.target;
    if (!(target instanceof Element) || !target.closest('.ng-select-container')) return;
    if (target.closest('.ng-arrow-wrapper, .ng-clear-wrapper, .ng-value-icon, button, a')) return;
    // An active search remains editable, including pointer-based caret placement.
    if (target.tagName === 'INPUT' && this.select.searchTerm) return;
    event.preventDefault();
    event.stopPropagation();
    this.select.close();
    this.select.focus();
  }

  ngOnInit(): void {
    const inDialog = Boolean(this.elementRef.nativeElement.closest('[role="dialog"], .p-dialog'));
    // Escape table/container clipping in normal page flow, but keep inside dialogs
    // so the dropdown stays in its scroll container and doesn't detach/cover headers.
    if (!inDialog && !this.select.appendTo()) {
      this.select.appendTo.set('body');
    }
  }
}
