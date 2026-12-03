import { ChangeDetectionStrategy, Component, inject, signal, DestroyRef } from '@angular/core';
import { RouterOutlet, Router, NavigationEnd } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { TranslocoDirective } from '@jsverse/transloco';
import { PageScrollDirective } from '../../core/navigation/page-scroll.directive';

import { LearnerNavigation } from '../../shared/components/learner-header/learner-header';
@Component({
  selector: 'app-writing-layout',
  standalone: true,
  imports: [RouterOutlet, TranslocoDirective, PageScrollDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<div
    *transloco="let t"
    class="flex h-[100dvh] w-full overflow-hidden bg-[var(--color-surface)]"
  >
    <div
      [appPageScroll]="scrollEnabled()"
      class="min-h-0 min-w-0 flex-1 overflow-y-auto [scrollbar-gutter:stable]"
      [attr.inert]="drawerOpen() ? '' : null"
    >
      <router-outlet />
    </div>
  </div>`,
})
export class WritingLayout {
  private readonly router = inject(Router);
  readonly scrollEnabled = signal(this.router.url.split(/[?#]/, 1)[0] === '/home/writing');
  constructor() {
    this.router.events.pipe(takeUntilDestroyed(inject(DestroyRef))).subscribe((event) => {
      if (event instanceof NavigationEnd)
        this.scrollEnabled.set(event.urlAfterRedirects.split(/[?#]/, 1)[0] === '/home/writing');
    });
  }
  readonly drawerOpen = inject(LearnerNavigation).drawerOpen;
}
