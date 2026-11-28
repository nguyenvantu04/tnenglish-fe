import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  effect,
  HostListener,
  OnInit,
  PLATFORM_ID,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { DOCUMENT, NgClass, isPlatformBrowser } from '@angular/common';
import { CdkTrapFocus } from '@angular/cdk/a11y';
import { NavigationEnd, Router, RouterLink } from '@angular/router';
import { filter } from 'rxjs/operators';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { UserService } from '../../../user/services/user-service';
import { UserResponse } from '../../../user/dto/user.dto';
import { AuthService } from '../../../../core/services/auth.service';
import { WordlistStore } from '../../../wordlist/services/wordlist-store';
import { StrokeIcon, StrokeIconName } from '../../../../shared/components/stroke-icon/stroke-icon';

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
  imports: [TranslocoDirective, NgClass, RouterLink, CdkTrapFocus, StrokeIcon],
  templateUrl: './home-sidebar.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HomeSidebarComponent implements OnInit {
  private readonly userService = inject(UserService);
  private readonly authService = inject(AuthService);
  private readonly wordlistStore = inject(WordlistStore);
  private readonly transloco = inject(TranslocoService);
  private readonly router = inject(Router);
  private readonly platformId = inject(PLATFORM_ID);
  private readonly destroyRef = inject(DestroyRef);
  private readonly document = inject(DOCUMENT);
  private drawerOpener: HTMLElement | null = null;

  @HostListener('document:keydown.escape', ['$event'])
  dismissOverlay(event: Event): void {
    if (this.menuOpen()) {
      event.preventDefault();
      this.closeMenu();
      return;
    }
    if (!this.mobileOpen()) return;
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

  /** User chưa có Premium active sẽ thấy CTA nâng cấp nhanh ở cuối sidebar. */
  readonly isPremiumActive = computed(() => this.user()?.premiumActive === true);
  readonly isFreeUser = computed(() => !!this.user() && !this.isPremiumActive());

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
    if (isPlatformBrowser(this.platformId)) {
      const mq = window.matchMedia('(min-width: 1024px)');
      this.isDesktop.set(mq.matches);
      const listener = (e: MediaQueryListEvent) => this.isDesktop.set(e.matches);
      mq.addEventListener('change', listener);
      this.destroyRef.onDestroy(() => mq.removeEventListener('change', listener));
    }

    const langSub = this.transloco.langChanges$.subscribe((lang) => this.currentLang.set(lang));
    this.destroyRef.onDestroy(() => langSub.unsubscribe());

    const sub = this.router.events
      .pipe(filter((e) => e instanceof NavigationEnd))
      .subscribe((e) => this.active.set((e as NavigationEnd).urlAfterRedirects));
    this.destroyRef.onDestroy(() => sub.unsubscribe());
  }

  /** Initials hiển thị trên avatar khi không có avatarUrl */
  readonly initials = computed(() => {
    const name = this.user()?.userName?.trim();
    if (!name) {
      return '';
    }
    const parts = name.split(/\s+/);
    const first = parts[0]?.[0] ?? '';
    const last = parts.length > 1 ? parts[parts.length - 1][0] : '';
    return (first + last).toUpperCase();
  });

  ngOnInit(): void {
    this.userService.getMe().subscribe({
      next: (res) => this.user.set(res.data),
    });
  }

  readonly groups: ReadonlyArray<NavGroup> = [
    {
      titleKey: 'sidebar.overview',
      items: [{ icon: 'home', labelKey: 'home.studyOverview', route: '/home' }],
    },
    {
      titleKey: 'sidebar.practice',
      items: [
        { icon: 'pen', labelKey: 'sidebar.dictation', route: '/home/dictation' },
        { icon: 'mic', labelKey: 'sidebar.shadowing', route: '/home/shadowing' },
        { icon: 'message-circle', labelKey: 'sidebar.speakingPractice', route: '/home/speaking' },
        { icon: 'book', labelKey: 'sidebar.practiceVocab', route: '/vocab' },
        { icon: 'gamepad', labelKey: 'sidebar.games', route: '/vocab/games' },
      ],
    },
    {
      titleKey: 'sidebar.myLibrary',
      items: [
        {
          icon: 'list',
          labelKey: 'sidebar.myWordlist',
          route: '/home/wordlist',
          badgeSource: 'wordlist',
        },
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

  setActive(route: string): void {
    this.router.navigate([route]);
    this.closeMobile.emit();
  }

  /** Mở/đóng menu cài đặt người dùng */
  toggleMenu(): void {
    this.menuOpen.update((open) => !open);
  }

  closeMenu(): void {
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
    this.closeMenu();
    if (isPlatformBrowser(this.platformId)) {
      localStorage.setItem('sidebarCollapsed', String(next));
    }
  }

  /** Điều hướng tới trang quản lý nâng cấp rồi đóng menu */
  goToPremium(): void {
    this.closeMenu();
    this.router.navigate(['/home/premium']);
    this.closeMobile.emit();
  }

  /** Điều hướng tới trang hồ sơ rồi đóng menu */
  goToProfile(): void {
    this.closeMenu();
    this.router.navigate(['/home/profile']);
    this.closeMobile.emit();
  }

  /** Điều hướng tới khu vực quản trị rồi đóng menu (chỉ dành cho ADMIN) */
  goToAdmin(): void {
    this.closeMenu();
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
  }

  /** Đăng xuất rồi điều hướng về trang đăng nhập */
  logout(): void {
    this.closeMenu();
    this.closeMobile.emit();
    // Must subscribe — HTTP observables are cold and never fire without it.
    this.authService.logout().subscribe();

    this.router.navigate(['/auth'], { queryParams: { logout: 'true' } });
  }
}
