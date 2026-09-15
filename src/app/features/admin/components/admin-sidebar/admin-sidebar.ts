import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { Router, RouterLink, RouterLinkActive } from '@angular/router';
import { TranslocoDirective } from '@jsverse/transloco';
import { UserService } from '../../../user/services/user-service';
import { AuthService } from '../../../../core/services/auth.service';
import { ToastService } from '../../../../shared/services/toast.service';
import { AdminI18nService } from '../../services/admin-i18n.service';

interface NavItem {
  readonly icon: string;
  readonly labelKey: string;
  readonly route: string;
}

const NAV_ITEMS: readonly NavItem[] = [
  { icon: 'dashboard', labelKey: 'admin.nav.dashboard', route: '/admin/dashboard' },
  { icon: 'users', labelKey: 'admin.nav.users', route: '/admin/users' },
  { icon: 'categories', labelKey: 'admin.nav.categories', route: '/admin/categories' },
  { icon: 'vocabSets', labelKey: 'admin.nav.vocabularySets', route: '/admin/vocabulary-sets' },
  { icon: 'dictation', labelKey: 'admin.nav.dictation', route: '/admin/dictation' },
];

@Component({
  selector: 'app-admin-sidebar',
  standalone: true,
  imports: [RouterLink, RouterLinkActive, TranslocoDirective],
  templateUrl: './admin-sidebar.html',
  styleUrl: './admin-sidebar.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AdminSidebarComponent {
  private readonly router = inject(Router);
  private readonly userService = inject(UserService);
  private readonly authService = inject(AuthService);
  private readonly toast = inject(ToastService);
  private readonly i18n = inject(AdminI18nService);
  private readonly destroyRef = inject(DestroyRef);

  readonly mobileOpen = input<boolean>(false);
  readonly closeMobile = output<void>();

  readonly items = NAV_ITEMS;
  readonly userName = signal<string | undefined>(undefined);
  readonly userEmail = signal<string | undefined>(undefined);
  readonly collapsed = signal<boolean>(
    typeof localStorage !== 'undefined' && localStorage.getItem('adminSidebarCollapsed') === 'true',
  );

  ngOnInit(): void {
    const sub = this.userService.getMe().subscribe({
      next: (res) => {
        this.userName.set(res.data?.userName);
        this.userEmail.set(res.data?.email);
      },
    });
    this.destroyRef.onDestroy(() => sub.unsubscribe());
  }

  toggleCollapse(): void {
    const next = !this.collapsed();
    this.collapsed.set(next);
    localStorage.setItem('adminSidebarCollapsed', String(next));
  }

  onNavClick(): void {
    this.closeMobile.emit();
  }

  isActive(route: string): boolean {
    // Simple prefix check is good enough for admin section
    return this.router.url.startsWith(route);
  }

  logout(): void {
    // Clear happens inside AuthService.logout() immediately (synchronous).
    // Call is best-effort to invalidate the server refresh cookie.
    // Must subscribe — HTTP observables are cold and never fire without it.
    this.authService.logout().subscribe();

    // Use query param so the guest guard on /auth doesn't auto-refresh via cookie and log us back in.
    this.router.navigate(['/auth'], { queryParams: { logout: 'true' } });
  }

  backToHome(): void {
    this.router.navigate(['/home']);
  }
}
