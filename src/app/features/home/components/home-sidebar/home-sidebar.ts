import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  effect,
  HostListener,
  OnInit,
  PLATFORM_ID,
  computed,
  inject,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';
import { DOCUMENT, NgClass, isPlatformBrowser } from '@angular/common';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CdkTrapFocus } from '@angular/cdk/a11y';
import { NavigationEnd, Router, RouterLink } from '@angular/router';
import { filter } from 'rxjs/operators';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { UserService } from '../../../user/services/user-service';
import { UserResponse } from '../../../user/dto/user.dto';
import { userDisplayName } from '../../../user/dto/display-name';
import { AuthService } from '../../../../core/services/auth.service';
import { WordlistStore } from '../../../wordlist/services/wordlist-store';
import { QuickDictionaryService } from '../../../wordlist/dictionary/quick-dictionary.service';
import { BrandLogoComponent } from '../../../../shared/components/brand-logo/brand-logo';
import { StrokeIcon, StrokeIconName } from '../../../../shared/components/stroke-icon/stroke-icon';
import { PlanAccessStore } from '../../../premium/services/plan-access.store';

/** Translation key for each nav item label */
interface NavItem {
  readonly icon: StrokeIconName;
  readonly labelKey: string;
  readonly route: string;
  /** Badge động: 'wordlist' = số từ đang học trong sổ từ. */
  readonly badgeSource?: 'wordlist';
}

interface NavGroup {
  readonly titleKey?: string;
  readonly items: ReadonlyArray<NavItem>;
}

@Component({
  selector: 'app-home-sidebar',
  standalone: true,
  imports: [TranslocoDirective, NgClass, RouterLink, CdkTrapFocus, BrandLogoComponent, StrokeIcon],
  templateUrl: './home-sidebar.html',
  styleUrl: './home-sidebar.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HomeSidebarComponent implements OnInit {
  private readonly userService = inject(UserService);
  readonly planAccess = inject(PlanAccessStore);
  private readonly authService = inject(AuthService);
  private readonly wordlistStore = inject(WordlistStore);
  private readonly quickDictionary = inject(QuickDictionaryService);
  private readonly transloco = inject(TranslocoService);
  private readonly router = inject(Router);
  private readonly platformId = inject(PLATFORM_ID);
  private readonly destroyRef = inject(DestroyRef);
  private readonly document = inject(DOCUMENT);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private drawerOpener: HTMLElement | null = null;
  private readonly inertSiblings = new Set<HTMLElement>();
  readonly userLoading = signal(true);
  readonly userError = signal(false);
  readonly avatarFailed = signal(false);
  readonly tooltip = signal<{ key: string; x: number; y: number } | null>(null);

  @HostListener('document:keydown.escape', ['$event'])
  dismissOverlay(event: Event): void {
    if (this.menuOpen()) {
      event.preventDefault();
      this.closeMenu();
      return;
    }
    if (this.tooltip()) {
      this.hideTooltip();
      return;
    }
    if (!this.mobileOpen() || this.isDesktop()) return;
    event.preventDefault();
    this.closeMobile.emit();
  }

  /** Trạng thái mở drawer trên mobile (do parent điều khiển) */
  readonly mobileOpen = input<boolean>(false);
  /** Yêu cầu parent đóng drawer mobile (khi click backdrop / chọn nav item) */
  readonly closeMobile = output<void>();

  readonly active = signal<string>(this.router.url);
  readonly user = signal<UserResponse | undefined>(undefined);

  /** Chỉ user có role ADMIN mới thấy lối tắt vào trang quản trị. */
  readonly isAdmin = computed(() => this.user()?.role === 'ADMIN');

  /** Use the same effective entitlements as checkout and usage, including live expiry. */
  readonly isPremiumActive = this.planAccess.isPremium;

  /** Trạng thái mở/đóng menu cài đặt khi bấm vào hồ sơ người dùng */
  readonly menuOpen = signal<boolean>(false);
  readonly currentLang = signal<string>(this.transloco.getActiveLang());

  /** Trạng thái thu gọn sidebar (true = chỉ hiện icon, false = full text) */
  readonly collapsed = signal<boolean>(this.loadCollapsedState());

  /** Viewport >= lg (1024px). Default true để SSR render dạng desktop. */
  readonly isDesktop = signal<boolean>(true);

  /** Chỉ thu gọn (icon-only) khi đang ở desktop. Mobile drawer luôn hiển thị full text. */
  readonly isCompactDisplay = computed(() => this.isDesktop() && this.collapsed());

  constructor() {
    // The shared sidebar outlives pages; never keep the previous account after an auth change.
    let revision = this.authService.authRevision();
    effect(() => {
      const nextRevision = this.authService.authRevision();
      if (nextRevision === revision) return;
      revision = nextRevision;
      untracked(() => {
        this.user.set(undefined);
        this.closeMenuWithoutFocus();
        if (this.authService.isAuthenticated()) this.loadUser();
        else this.userLoading.set(false);
      });
    });
    this.userService.profileUpdates$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((user) => {
      if (this.user()?.id === user.id) this.user.set(user);
    });
    effect(() => {
      if (!isPlatformBrowser(this.platformId)) return;
      const modalOpen = this.mobileOpen() && !this.isDesktop();
      this.hideTooltip();
      if (modalOpen) {
        this.drawerOpener =
          this.document.activeElement instanceof HTMLElement ? this.document.activeElement : null;
        // Own only inert attributes added here; parent shells may already manage theirs.
        for (const sibling of this.host.nativeElement.parentElement?.children ?? []) {
          if (
            sibling instanceof HTMLElement &&
            sibling !== this.host.nativeElement &&
            !sibling.inert
          ) {
            sibling.inert = true;
            this.inertSiblings.add(sibling);
          }
        }
      } else {
        this.restoreBackground();
        this.menuOpen.set(false);
        const opener = this.drawerOpener;
        this.drawerOpener = null;
        if (opener)
          queueMicrotask(() => {
            if (opener.isConnected) opener.focus();
          });
      }
    });
    this.destroyRef.onDestroy(() => this.restoreBackground());
    if (isPlatformBrowser(this.platformId)) {
      const mq = window.matchMedia('(min-width: 1024px)');
      this.isDesktop.set(mq.matches);
      const listener = (e: MediaQueryListEvent) => {
        this.isDesktop.set(e.matches);
        this.hideTooltip();
        this.closeMenuWithoutFocus();
        if (e.matches && this.mobileOpen()) this.closeMobile.emit();
      };
      mq.addEventListener('change', listener);
      this.destroyRef.onDestroy(() => mq.removeEventListener('change', listener));
    }

    const langSub = this.transloco.langChanges$.subscribe((lang) => this.currentLang.set(lang));
    this.destroyRef.onDestroy(() => langSub.unsubscribe());

    const sub = this.router.events
      .pipe(filter((e) => e instanceof NavigationEnd))
      .subscribe((e) => {
        this.active.set((e as NavigationEnd).urlAfterRedirects);
        this.closeMenuWithoutFocus();
        this.hideTooltip();
      });
    this.destroyRef.onDestroy(() => sub.unsubscribe());
  }

  /** Initials hiển thị trên avatar khi không có avatarUrl */
  readonly displayName = computed(() => userDisplayName(this.user()));
  readonly initials = computed(() => {
    const name = this.displayName();
    if (!name) {
      return '';
    }
    const parts = name.split(/\s+/);
    const first = parts[0]?.[0] ?? '';
    const last = parts.length > 1 ? parts[parts.length - 1][0] : '';
    return (first + last).toUpperCase();
  });

  ngOnInit(): void {
    this.planAccess.ensure();
    this.loadUser();
  }

  retryUser(): void {
    if (this.userLoading()) return;
    this.loadUser(true);
    this.closeMenu();
  }

  private loadUser(forceRefresh = false): void {
    const revision = this.authService.authRevision();
    this.userLoading.set(true);
    this.userError.set(false);
    this.userService
      .getMe(forceRefresh)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (res) => {
          if (revision !== this.authService.authRevision()) return;
          this.user.set(res.data);
          this.avatarFailed.set(false);
          this.userLoading.set(false);
        },
        error: () => {
          if (revision !== this.authService.authRevision()) return;
          this.userError.set(true);
          this.userLoading.set(false);
        },
      });
  }

  private restoreBackground(): void {
    for (const element of this.inertSiblings) element.inert = false;
    this.inertSiblings.clear();
  }

  readonly groups: ReadonlyArray<NavGroup> = [
    {
      items: [{ icon: 'home', labelKey: 'home.studyOverview', route: '/home' }],
    },
    {
      titleKey: 'sidebar.practice',
      items: [
        { icon: 'headphones', labelKey: 'sidebar.dictation', route: '/home/dictation' },
        { icon: 'mic', labelKey: 'sidebar.shadowing', route: '/home/shadowing' },
        { icon: 'message-circle', labelKey: 'sidebar.speakingPractice', route: '/home/speaking' },
        { icon: 'file-text', labelKey: 'sidebar.readingPractice', route: '/home/reading' },
        { icon: 'pen', labelKey: 'writing.title', route: '/home/writing' },
        { icon: 'book', labelKey: 'sidebar.practiceVocab', route: '/vocab' },
        { icon: 'gamepad', labelKey: 'sidebar.games', route: '/vocab/games' },
      ],
    },
    {
      titleKey: 'sidebar.myLibrary',
      items: [
        {
          icon: 'bookmark',
          labelKey: 'sidebar.myWordlist',
          route: '/home/wordlist',
          badgeSource: 'wordlist',
        },
        { icon: 'play', labelKey: 'sidebar.myVideos', route: '/home/videos' },
        { icon: 'bar-chart', labelKey: 'planUsage.title', route: '/home/plan-usage' },
      ],
    },
  ];

  badgeFor(item: NavItem): number {
    if (item.badgeSource === 'wordlist') return this.wordlistStore.learningCount();
    return 0;
  }

  isActive(route: string): boolean {
    const url = this.active().split(/[?#]/, 1)[0];
    if (route === '/home') return url === '/home';
    // Game hub is its own nav item. Collection games stay under Trò chơi,
    // while the vocabulary hub itself must not stay active on those URLs.
    if (route === '/vocab/games') {
      return /\/games(?:\/|$)/.test(url);
    }
    if (route === '/vocab') {
      return url === '/vocab' || (url.startsWith('/vocab/') && !/\/games(?:\/|$)/.test(url));
    }
    return url.startsWith(route);
  }

  openQuickDictionary(trigger: HTMLElement): void {
    this.hideTooltip();
    const returnFocus = this.mobileOpen() ? this.drawerOpener : trigger;
    this.closeMobile.emit();
    this.quickDictionary.openSearch(undefined, returnFocus);
  }

  setActive(route: string): void {
    this.router.navigate([route]);
    this.closeMobile.emit();
  }

  showTooltip(event: Event, key: string): void {
    if (!this.isCompactDisplay() || this.menuOpen()) return;
    const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
    this.tooltip.set({ key, x: rect.right + 12, y: rect.top + rect.height / 2 });
  }

  hideTooltip(): void {
    this.tooltip.set(null);
  }

  @HostListener('window:resize') hideTooltipOnResize(): void {
    this.hideTooltip();
  }

  @HostListener('document:pointerdown', ['$event']) dismissMenuOutside(event: Event): void {
    if (
      this.menuOpen() &&
      event.target instanceof Element &&
      !this.host.nativeElement.querySelector('[data-account-root]')?.contains(event.target)
    ) {
      this.closeMenuWithoutFocus();
    }
  }

  /** Mở menu bằng chuột/Enter và đặt focus vào mục đầu tiên. */
  toggleMenu(): void {
    if (this.menuOpen()) {
      this.closeMenu();
      return;
    }
    this.menuOpen.set(true);
    this.hideTooltip();
    this.focusMenu(0);
  }

  private focusMenu(index: number): void {
    requestAnimationFrame(() => {
      const items = this.host.nativeElement.querySelectorAll<HTMLButtonElement>('[role=menuitem]');
      items[index < 0 ? items.length - 1 : index]?.focus();
    });
  }

  triggerKeys(event: KeyboardEvent): void {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    event.preventDefault();
    this.menuOpen.set(true);
    this.hideTooltip();
    this.focusMenu(event.key === 'ArrowUp' ? -1 : 0);
  }

  menuKeys(event: KeyboardEvent): void {
    const items = Array.from(
      this.host.nativeElement.querySelectorAll<HTMLButtonElement>('[role=menuitem]'),
    );
    const index = items.indexOf(this.document.activeElement as HTMLButtonElement);
    let next: number | null = null;
    if (event.key === 'ArrowDown') next = (index + 1) % items.length;
    if (event.key === 'ArrowUp') next = (index - 1 + items.length) % items.length;
    if (event.key === 'Home') next = 0;
    if (event.key === 'End') next = items.length - 1;
    if (next !== null) {
      event.preventDefault();
      items[next]?.focus();
    }
    if (event.key === 'Tab') {
      event.preventDefault();
      this.closeMenu();
    }
  }

  closeMenu(): void {
    this.menuOpen.set(false);
    requestAnimationFrame(() =>
      this.host.nativeElement.querySelector<HTMLButtonElement>('[data-account-trigger]')?.focus(),
    );
  }

  private closeMenuWithoutFocus(): void {
    this.menuOpen.set(false);
  }

  /** Đọc trạng thái thu gọn từ localStorage (chỉ chạy ở browser) */
  private loadCollapsedState(): boolean {
    if (!isPlatformBrowser(this.platformId)) {
      return false;
    }
    return localStorage.getItem('sidebarCollapsed') === 'true';
  }

  /** Thu gọn / mở rộng sidebar, lưu lựa chọn vào localStorage */
  toggleCollapse(): void {
    const next = !this.collapsed();
    this.collapsed.set(next);
    this.closeMenuWithoutFocus();
    this.hideTooltip();
    if (isPlatformBrowser(this.platformId)) {
      localStorage.setItem('sidebarCollapsed', String(next));
    }
  }

  /** Điều hướng tới trang quản lý nâng cấp rồi đóng menu */
  goToPremium(): void {
    this.closeMenuWithoutFocus();
    this.router.navigate(['/home/premium']);
    this.closeMobile.emit();
  }

  /** Điều hướng tới trang hồ sơ rồi đóng menu */
  goToProfile(): void {
    this.closeMenuWithoutFocus();
    this.router.navigate(['/home/profile']);
    this.closeMobile.emit();
  }

  /** Điều hướng tới khu vực quản trị rồi đóng menu (chỉ dành cho ADMIN) */
  goToAdmin(): void {
    this.closeMenuWithoutFocus();
    this.router.navigate(['/admin']);
    this.closeMobile.emit();
  }

  /** Chuyển đổi ngôn ngữ vi <-> en, lưu lựa chọn vào localStorage */
  toggleLanguage(): void {
    const next = this.currentLang() === 'vi' ? 'en' : 'vi';
    this.transloco.setActiveLang(next);
    this.currentLang.set(next);
    if (isPlatformBrowser(this.platformId)) {
      localStorage.setItem('preferredLang', next);
    }
    this.closeMenu();
  }

  /** Đăng xuất rồi điều hướng về trang đăng nhập */
  logout(): void {
    this.closeMenuWithoutFocus();
    this.closeMobile.emit();
    // Must subscribe — HTTP observables are cold and never fire without it.
    this.authService.logout().subscribe();

    this.router.navigate(['/auth'], { queryParams: { logout: 'true' } });
  }
}
