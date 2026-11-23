import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  inject,
  input,
  signal,
} from '@angular/core';
import { Menu } from 'primeng/menu';
import { MenuItem } from 'primeng/api';
import { MenuModule } from 'primeng/menu';
import { StrokeIcon } from '../../../../shared/components/stroke-icon/stroke-icon';

@Component({
  selector: 'app-vocabulary-row-actions',
  standalone: true,
  imports: [MenuModule, StrokeIcon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <p-menu #menu [popup]="true" appendTo="body" [model]="menuActions()" />
    <button
      type="button"
      aria-haspopup="menu"
      [attr.aria-label]="label()"
      [attr.aria-expanded]="menu.visible"
      [disabled]="disabled()"
      class="relative inline-flex h-8 w-8 items-center justify-center rounded-lg text-[var(--color-on-surface-muted)] before:absolute before:-inset-1 hover:bg-[var(--color-surface-muted)] disabled:opacity-50"
      (click)="toggleMenu($event, menu)"
    >
      <app-stroke-icon name="more-horizontal" iconClass="h-5 w-5" />
    </button>
  `,
})
export class VocabularyRowActions {
  private readonly changeDetector = inject(ChangeDetectorRef);
  readonly menuActions = signal<MenuItem[]>([]);

  toggleMenu(event: MouseEvent, menu: Menu): void {
    if (!menu.visible) {
      // Parent action factories return new objects on every change-detection pass.
      // Keep one model for the entire open interaction so pointer/focus targets survive.
      this.menuActions.set(this.actions());
      this.changeDetector.detectChanges();
    }
    menu.toggle(event);
  }

  readonly actions = input<MenuItem[]>([]);
  readonly label = input.required<string>();
  readonly disabled = input(false);
}
