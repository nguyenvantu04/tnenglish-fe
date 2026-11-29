import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { TranslocoDirective } from '@jsverse/transloco';
import { HomeSidebarComponent } from '../home/components/home-sidebar/home-sidebar';

import { LearnerNavigation } from '../../shared/components/learner-header/learner-header';
import { registerReadingTranslations } from './reading.i18n';

@Component({
  selector: 'app-reading-layout',
  standalone: true,
  providers: [LearnerNavigation],
  imports: [RouterOutlet, TranslocoDirective, HomeSidebarComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: ` <div
    *transloco="let t"
    [attr.lang]="i18n.getActiveLang()"
    class="flex h-[100dvh] w-full overflow-hidden bg-[var(--color-surface)]"
  >
    <app-home-sidebar [mobileOpen]="drawerOpen()" (closeMobile)="drawerOpen.set(false)" />
    <div
      class="flex min-h-0 min-w-0 flex-1 flex-col"
      [class.overflow-y-auto]="!practiceMode()"
      [class.overflow-hidden]="practiceMode()"
      [attr.inert]="drawerOpen() ? '' : null"
    >
      <router-outlet
        #outlet="outlet"
        (activate)="practiceMode.set(outlet.activatedRouteData['readingWorkspace'] === true)"
      />
    </div>
  </div>`,
})
export class ReadingLayout {
  readonly i18n = registerReadingTranslations();
  readonly drawerOpen = inject(LearnerNavigation).drawerOpen;
  readonly practiceMode = signal(false);
}
