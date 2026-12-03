import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { TranslocoDirective } from '@jsverse/transloco';
import { PageScrollDirective } from '../../core/navigation/page-scroll.directive';

import { LearnerNavigation } from '../../shared/components/learner-header/learner-header';
import { registerReadingTranslations } from './reading.i18n';

@Component({
  selector: 'app-reading-layout',
  standalone: true,
  imports: [RouterOutlet, TranslocoDirective, PageScrollDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: ` <div
    *transloco="let t"
    [attr.lang]="i18n.getActiveLang()"
    class="flex h-[100dvh] w-full overflow-hidden bg-[var(--color-surface)]"
  >
    <div
      [appPageScroll]="!practiceMode()"
      class="flex min-h-0 min-w-0 flex-1 flex-col [scrollbar-gutter:stable]"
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
