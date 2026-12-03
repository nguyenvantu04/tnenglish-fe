import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { provideTranslocoScope, TranslocoDirective } from '@jsverse/transloco';
import { PageScrollDirective } from '../../core/navigation/page-scroll.directive';
import { LearnerNavigation } from '../../shared/components/learner-header/learner-header';
import { PERSONAL_EN, PERSONAL_VI } from './personal-media.i18n';
@Component({
  selector: 'app-personal-media-layout',
  imports: [RouterOutlet, TranslocoDirective, PageScrollDirective],
  providers: [
    provideTranslocoScope({
      scope: 'personal',
      loader: { vi: () => Promise.resolve(PERSONAL_VI), en: () => Promise.resolve(PERSONAL_EN) },
    }),
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<div
    *transloco="let t"
    class="flex h-[100dvh] w-full overflow-hidden bg-[var(--color-surface)] text-[var(--color-on-surface)]"
  >
    <div
      appPageScroll
      class="min-h-0 min-w-0 flex-1 overflow-y-auto [scrollbar-gutter:stable]"
      [attr.inert]="drawerOpen() ? '' : null"
    >
      <router-outlet />
    </div>
  </div>`,
})
export class PersonalMediaLayout {
  readonly drawerOpen = inject(LearnerNavigation).drawerOpen;
}
