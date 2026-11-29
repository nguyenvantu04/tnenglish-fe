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
import { NavigationEnd, Router, RouterLink, RouterLinkActive } from '@angular/router';
import { filter } from 'rxjs';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { DOCUMENT, isPlatformBrowser } from '@angular/common';
import { CdkTrapFocus } from '@angular/cdk/a11y';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { UserService } from '../../../user/services/user-service';
import { AuthService } from '../../../../core/services/auth.service';
import { ButtonModule } from 'primeng/button';
import { BrandLogoComponent } from '../../../../shared/components/brand-logo/brand-logo';
import { StrokeIcon, StrokeIconName } from '../../../../shared/components/stroke-icon/stroke-icon';

interface NavItem {
  readonly icon: StrokeIconName;
  readonly labelKey: string;
  readonly route: string;
  readonly links?: readonly { route: string; key: string }[];
}

const NAV_ITEMS: readonly NavItem[] = [
  { icon: 'layout-dashboard', labelKey: 'admin.nav.dashboard', route: '/admin/dashboard' },
  { icon: 'users', labelKey: 'admin.nav.users', route: '/admin/users' },
  ...(['vocabulary', 'dictation', 'shadowing', 'speaking', 'reading', 'writing'] as const).map(
    (module): NavItem => ({
      icon:
        module === 'writing'
          ? 'pen'
          : module === 'reading'
            ? 'file-text'
            : module === 'vocabulary'
              ? 'book'
              : module === 'dictation'
                ? 'headphones'
                : module === 'shadowing'
                  ? 'audio-lines'
                  : 'mic',
      labelKey: `adminModules.${module}.title`,
      route: `/admin/${module}`,
      links: [
        { route: `/admin/${module}/lessons`, key: `adminModules.${module}.lessons` },
        { route: `/admin/${module}/categories`, key: `adminModules.${module}.categories` },
        ...(module === 'dictation'
          ? [{ route: '/admin/dictation/settings', key: 'adminModules.dictation.settings' }]
          : []),
        ...(module === 'shadowing'
          ? [{ route: '/admin/shadowing/settings', key: 'adminModules.shadowing.settings' }]
          : []),
        ...(module === 'speaking'
          ? [
              { route: '/admin/speaking/statistics', key: 'adminSpeaking.statistics' },
              { route: '/admin/speaking/settings', key: 'adminSpeaking.settings' },
            ]
          : []),
      ],
    }),
  ),
];

@Component({
  selector: 'app-admin-sidebar',
  standalone: true,
  imports: [
    RouterLink,
    RouterLinkActive,
    TranslocoDirective,
    CdkTrapFocus,
    ButtonModule,
    BrandLogoComponent,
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

  readonly groups: readonly { label: string; items: readonly NavItem[] }[] = [
    {
      label: 'admin.nav.overviewGroup',
      items: [
        NAV_ITEMS[0],
        { icon: 'layers', labelKey: 'adminAi.title', route: '/admin/ai-connections' },
      ],
    },
    { label: 'admin.nav.contentGroup', items: NAV_ITEMS.slice(2) },
    { label: 'admin.nav.peopleGroup', items: [NAV_ITEMS[1]] },
  ];
  readonly openGroups = signal(
    new Set(
      NAV_ITEMS.filter((item) => item.links && this.isActive(item.route)).map((item) => item.route),
    ),
  );
  groupOpen(route: string): boolean {
    return this.openGroups().has(route);
  }
  toggleGroup(route: string) {
    this.closeMenu();
    if (this.collapsed() && !this.mobileOpen()) {
      this.toggleCollapse();
      this.openGroups.update((value) => new Set([...value, route]));
      return;
    }
    this.openGroups.update((value) => {
      const next = new Set(value);
      if (next.has(route)) next.delete(route);
      else next.add(route);
      return next;
    });
  }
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
    this.router.events
      .pipe(
        filter((event) => event instanceof NavigationEnd),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(() => {
        const active = NAV_ITEMS.find((item) => item.links && this.isActive(item.route));
        if (active) this.openGroups.update((value) => new Set([...value, active.route]));
      });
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
    const langSub = this.transloco.langChanges$.subscribe((lang) => {
      this.currentLang.set(lang);
    });
    this.destroyRef.onDestroy(() => {
      sub.unsubscribe();
      langSub.unsubscribe();
    });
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
    const path = this.router.url.split(/[?#]/)[0];
    return path === route || path.startsWith(route + '/');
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
