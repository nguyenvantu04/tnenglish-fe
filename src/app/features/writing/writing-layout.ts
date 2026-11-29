import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { TranslocoDirective } from '@jsverse/transloco';
import { HomeSidebarComponent } from '../home/components/home-sidebar/home-sidebar';

import { LearnerNavigation } from '../../shared/components/learner-header/learner-header';
@Component({
  selector: 'app-writing-layout',
  standalone: true,
  providers: [LearnerNavigation],
  imports: [RouterOutlet, TranslocoDirective, HomeSidebarComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<div
    *transloco="let t"
    class="flex h-[100dvh] w-full overflow-hidden bg-[var(--color-surface)]"
  >
    <app-home-sidebar [mobileOpen]="drawerOpen()" (closeMobile)="drawerOpen.set(false)" />
    <div class="min-h-0 min-w-0 flex-1 overflow-y-auto" [attr.inert]="drawerOpen() ? '' : null">
      <router-outlet />
    </div>
  </div>`,
})
export class WritingLayout {
  readonly drawerOpen = inject(LearnerNavigation).drawerOpen;
}
