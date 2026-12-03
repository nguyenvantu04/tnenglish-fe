import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  PLATFORM_ID,
  computed,
  effect,
  inject,
  signal,
} from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { NavigationEnd, Router, RouterOutlet } from '@angular/router';
import { TranslocoDirective } from '@jsverse/transloco';
import { filter } from 'rxjs/operators';
import { AdminSidebarComponent } from '../admin-sidebar/admin-sidebar';
import { LanguageSwitcherComponent } from '../../../../shared/components/language-switcher/language-switcher';
import { AuthService } from '../../../../core/services/auth.service';

@Component({
  selector: 'app-admin-layout',
  standalone: true,
  imports: [AdminSidebarComponent, RouterOutlet, TranslocoDirective, LanguageSwitcherComponent],
  templateUrl: './admin-layout.html',
  styleUrl: './admin-layout.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AdminLayoutComponent {
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly authService = inject(AuthService);
  private readonly platformId = inject(PLATFORM_ID);

  readonly sessionActive = computed(
    () => !isPlatformBrowser(this.platformId) || this.authService.isAuthenticated(),
  );
  readonly drawerOpen = signal<boolean>(false);

  constructor() {
    effect(() => {
      if (this.sessionActive()) return;
      // Hide cached privileged views as soon as authentication is lost, before navigation settles.
      this.drawerOpen.set(false);
      void this.router.navigate(['/auth'], { replaceUrl: true });
    });

    const sub = this.router.events
      .pipe(filter((e) => e instanceof NavigationEnd))
      .subscribe(() => this.drawerOpen.set(false));
    this.destroyRef.onDestroy(() => sub.unsubscribe());
  }

  openDrawer(): void {
    this.drawerOpen.set(true);
  }

  closeDrawer(): void {
    this.drawerOpen.set(false);
  }
}
