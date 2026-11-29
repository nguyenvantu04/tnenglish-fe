import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router, RouterOutlet, NavigationEnd } from '@angular/router';
import { TranslocoDirective } from '@jsverse/transloco';
import { filter } from 'rxjs';
import { LearnerNavigation } from '../../../../shared/components/learner-header/learner-header';
import { HomeSidebarComponent } from '../../../home/components/home-sidebar/home-sidebar';

@Component({
  selector: 'app-vocab-next-shell',
  standalone: true,
  providers: [LearnerNavigation],
  imports: [HomeSidebarComponent, RouterOutlet, TranslocoDirective],
  templateUrl: './vocab-next-shell.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class VocabNextShellComponent {
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  readonly drawerOpen = inject(LearnerNavigation).drawerOpen;
  readonly compactHeader = signal(isVocabDetail(this.router.url));

  constructor() {
    this.router.events
      .pipe(
        filter((event): event is NavigationEnd => event instanceof NavigationEnd),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((event) => {
        this.drawerOpen.set(false);
        this.compactHeader.set(isVocabDetail(event.urlAfterRedirects));
      });
  }

  openDrawer(): void {
    this.drawerOpen.set(true);
  }

  closeDrawer(): void {
    this.drawerOpen.set(false);
  }
}

function isVocabDetail(url: string): boolean {
  const path = url.split(/[?#]/, 1)[0].replace(/\/+$/, '');
  return path.startsWith('/vocab/') && path !== '/vocab';
}
