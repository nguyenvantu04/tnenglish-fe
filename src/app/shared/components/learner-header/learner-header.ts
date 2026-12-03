import {
  ChangeDetectionStrategy,
  Component,
  Injectable,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import { LanguageSwitcherComponent } from '../language-switcher/language-switcher';
import { StrokeIcon } from '../stroke-icon/stroke-icon';

/** Shared shell navigation state; never owns learning or session state. */
@Injectable({ providedIn: 'root' })
export class LearnerNavigation {
  readonly drawerOpen = signal(false);
}

/** Shared presentation only. Projected links/buttons keep their original handlers. */
@Component({
  selector: 'app-learner-header',
  standalone: true,
  imports: [TranslocoDirective, LanguageSwitcherComponent, StrokeIcon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block min-w-0' },
  template: `
    <header
      *transloco="let t"
      class="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-start gap-x-3 gap-y-3"
    >
      <div class="flex min-w-0 items-start gap-3">
        @if (navigation || menuEnabled()) {
          <button
            type="button"
            class="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-[var(--color-outline)] bg-[var(--color-surface-bright)] text-[var(--color-on-surface)] lg:hidden"
            [attr.aria-label]="t('sidebar.openMenu')"
            [attr.aria-expanded]="menuEnabled() ? menuOpen() : navigation?.drawerOpen()"
            (click)="openMenu()"
          >
            <app-stroke-icon name="list" iconClass="h-5 w-5" />
          </button>
        }
        <div class="min-w-0 flex-1 self-center">
          <ng-content select="[learnerBack]" />
          <ng-content select="[learnerTitle]" />
        </div>
      </div>
      <div class="flex shrink-0 items-center gap-2 sm:gap-3">
        <ng-content select="[learnerActions]" />
        <app-language-switcher />
      </div>
      <div class="col-span-2 min-w-0 empty:hidden">
        <ng-content select="[learnerDescription]" />
        <ng-content select="[learnerMeta]" />
      </div>
    </header>
  `,
})
export class LearnerHeader {
  readonly navigation = inject(LearnerNavigation, { optional: true });
  readonly menuEnabled = input(false);
  readonly menuOpen = input(false);
  readonly menuRequested = output<void>();

  openMenu(): void {
    if (this.menuEnabled()) this.menuRequested.emit();
    else this.navigation?.drawerOpen.set(true);
  }
}
