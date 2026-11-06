import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router, RouterOutlet, NavigationEnd } from '@angular/router';
import { TranslocoDirective } from '@jsverse/transloco';
import { filter } from 'rxjs';
import { HomeHeaderComponent } from '../../../home/components/home-header/home-header';
import { HomeSidebarComponent } from '../../../home/components/home-sidebar/home-sidebar';

@Component({
  selector: 'app-vocab-next-shell',
  standalone: true,
  imports: [HomeSidebarComponent, HomeHeaderComponent, RouterOutlet, TranslocoDirective],
  templateUrl: './vocab-next-shell.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class VocabNextShellComponent {
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  readonly drawerOpen = signal(false);

  constructor() {
    this.router.events
      .pipe(
        filter((event): event is NavigationEnd => event instanceof NavigationEnd),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(() => this.drawerOpen.set(false));
  }

  openDrawer(): void {
    this.drawerOpen.set(true);
  }

  closeDrawer(): void {
    this.drawerOpen.set(false);
  }
}
