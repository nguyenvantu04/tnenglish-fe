import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  HostListener,
  inject,
  input,
  output,
  signal,
  PLATFORM_ID,
} from '@angular/core';
import { Router, RouterLink, RouterLinkActive } from '@angular/router';
import { DOCUMENT, isPlatformBrowser } from '@angular/common';
import { CdkTrapFocus } from '@angular/cdk/a11y';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { toSignal } from '@angular/core/rxjs-interop';
import { UserService } from '../../../user/services/user-service';
import { AuthService } from '../../../../core/services/auth.service';
import { MenuModule } from 'primeng/menu';
import { ButtonModule } from 'primeng/button';
import { MenuItem } from 'primeng/api';
import { StrokeIcon } from '../../../../shared/components/stroke-icon/stroke-icon';

interface NavItem {
  readonly icon: string;
  readonly labelKey: string;
  readonly route: string;
}

const NAV_ITEMS: readonly NavItem[] = [
  { icon: 'dashboard', labelKey: 'admin.nav.dashboard', route: '/admin/dashboard' },
  { icon: 'users', labelKey: 'admin.nav.users', route: '/admin/users' },
  { icon: 'vocabSets', labelKey: 'adminVocab.title', route: '/admin/vocabulary' },
  { icon: 'dictation', labelKey: 'admin.nav.dictation', route: '/admin/dictation' },
  { icon: 'dictation', labelKey: 'admin.nav.speaking', route: '/admin/speaking' },
  { icon: 'categories', labelKey: 'adminTopics.title', route: '/admin/topics' },
];

@Component({
  selector: 'app-admin-sidebar',
  standalone: true,
  imports: [
    RouterLink,
    RouterLinkActive,
    TranslocoDirective,
    CdkTrapFocus,
    MenuModule,
    ButtonModule,
    StrokeIcon,
  ],
  templateUrl: './admin-sidebar.html',
  styleUrl: './admin-sidebar.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AdminSidebarComponent {
  private readonly router = inject(Router);
  private readonly userService = inject(UserService);
  private readonly authService = inject(AuthService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly platformId = inject(PLATFORM_ID);
  private readonly document = inject(DOCUMENT);
  private readonly transloco = inject(TranslocoService);
  private readonly translations = toSignal(this.transloco.selectTranslation());
  private drawerOpener: HTMLElement | null = null;

  @HostListener('document:keydown.escape', ['$event'])
  dismissDrawer(event: Event): void {
    if (this.menuOpen()) {
      this.closeMenu();
      return;
    }
    if (!this.mobileOpen()) return;
    event.preventDefault();
    this.closeMobile.emit();
  }

  readonly mobileOpen = input<boolean>(false);
  readonly closeMobile = output<void>();

  private navigationItem(item: NavItem): MenuItem {
    return {
      ...item,
      label: item.labelKey,
      routerLink: item.route,
      command: () => this.onNavClick(),
    };
  }
  readonly groups: MenuItem[] = [
    { label: 'admin.nav.overviewGroup', items: [NAV_ITEMS[0]] },
    {
      label: 'admin.nav.contentGroup',
      items: [NAV_ITEMS[2], NAV_ITEMS[3], NAV_ITEMS[4], NAV_ITEMS[5]],
    },
    { label: 'admin.nav.peopleGroup', items: [NAV_ITEMS[1]] },
  ].map((group) => ({ ...group, items: group.items.map((item) => this.navigationItem(item)) }));
  readonly navigationGroups = computed(() => {
    this.translations();
    return this.groups.map((group) => ({
      ...group,
      label: this.transloco.translate(group.label!),
      items: group.items?.map((item) => ({
        ...item,
        label: this.transloco.translate(item.label!),
      })),
    }));
  });
  readonly userName = signal<string | undefined>(undefined);
  readonly userEmail = signal<string | undefined>(undefined);
  readonly avatarUrl = signal<string | undefined>(undefined);
  readonly menuOpen = signal<boolean>(false);
  readonly currentLang = signal<string>(this.transloco.getActiveLang());
  readonly collapsed = signal<boolean>(
    isPlatformBrowser(inject(PLATFORM_ID)) &&
      localStorage.getItem('adminSidebarCollapsed') === 'true',
  );

  readonly initials = computed(() => {
    const name = this.userName()?.trim();
    if (!name) return 'A';
    const parts = name.split(/\s+/);
    const first = parts[0]?.[0] ?? '';
    const last = parts.length > 1 ? parts[parts.length - 1][0] : '';
    return (first + last).toUpperCase() || 'A';
  });

  constructor() {
    effect(() => {
      if (this.mobileOpen()) {
        this.drawerOpener =
          this.document.activeElement instanceof HTMLElement ? this.document.activeElement : null;
      } else if (this.drawerOpener) {
        const opener = this.drawerOpener;
        this.drawerOpener = null;
        queueMicrotask(() => {
          if (opener.isConnected) opener.focus();
        });
      }
    });
  }

  ngOnInit(): void {
    const sub = this.userService.getMe().subscribe({
      next: (res) => {
        this.userName.set(res.data?.userName);
        this.userEmail.set(res.data?.email);
        this.avatarUrl.set(res.data?.avatarUrl);
      },
    });
    this.destroyRef.onDestroy(() => sub.unsubscribe());
  }

  toggleCollapse(): void {
    const next = !this.collapsed();
    this.collapsed.set(next);
    this.closeMenu();
    if (isPlatformBrowser(this.platformId)) {
      localStorage.setItem('adminSidebarCollapsed', String(next));
    }
  }

  onNavClick(): void {
    this.closeMenu();
    this.closeMobile.emit();
  }

  toggleMenu(): void {
    this.menuOpen.update((v) => !v);
  }

  closeMenu(): void {
    this.menuOpen.set(false);
  }

  goToProfile(): void {
    this.closeMenu();
    this.router.navigate(['/home/profile']);
    this.closeMobile.emit();
  }

  goToHome(): void {
    this.closeMenu();
    this.router.navigate(['/home']);
    this.closeMobile.emit();
  }

  toggleLanguage(): void {
    const next = this.currentLang() === 'vi' ? 'en' : 'vi';
    this.transloco.setActiveLang(next);
    this.currentLang.set(next);
    if (isPlatformBrowser(this.platformId)) {
      localStorage.setItem('preferredLang', next);
    }
  }

  isActive(route: string): boolean {
    // Simple prefix check is good enough for admin section
    return this.router.url.startsWith(route);
  }

  logout(): void {
    this.closeMenu();
    // Clear happens inside AuthService.logout() immediately (synchronous).
    // Call is best-effort to invalidate the server refresh cookie.
    // Must subscribe — HTTP observables are cold and never fire without it.
    this.authService.logout().subscribe();

    // Use query param so the guest guard on /auth doesn't auto-refresh via cookie and log us back in.
    this.router.navigate(['/auth'], { queryParams: { logout: 'true' } });
  }

  backToHome(): void {
    this.goToHome();
  }
}
