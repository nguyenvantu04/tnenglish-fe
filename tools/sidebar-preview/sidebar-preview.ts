import { DOCUMENT, NgTemplateOutlet } from '@angular/common';
import { CdkTrapFocus } from '@angular/cdk/a11y';
import {
  ChangeDetectionStrategy,
  Component,
  HostListener,
  computed,
  inject,
  signal,
} from '@angular/core';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import {
  StrokeIcon,
  StrokeIconName,
} from '../../src/app/shared/components/stroke-icon/stroke-icon';

type Section =
  | 'home'
  | 'dictation'
  | 'shadowing'
  | 'speaking'
  | 'reading'
  | 'vocabulary'
  | 'games'
  | 'wordlist';
type AccountState = 'ready' | 'loading' | 'error';
interface PreviewItem {
  id: Section;
  icon: StrokeIconName;
}

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [TranslocoDirective, CdkTrapFocus, StrokeIcon, NgTemplateOutlet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './sidebar-preview.html',
  styleUrl: './sidebar-preview.css',
})
export class SidebarPreview {
  private readonly document = inject(DOCUMENT);
  private readonly transloco = inject(TranslocoService);
  private opener: HTMLElement | null = null;
  readonly desktop = signal(matchMedia('(min-width: 1024px)').matches);
  readonly collapsed = signal(false);
  readonly drawerOpen = signal(false);
  readonly compact = computed(() => this.desktop() && this.collapsed());
  readonly selected = signal<Section>('home');
  readonly menuOpen = signal(false);
  readonly optionsOpen = signal(false);
  readonly language = signal('vi');
  readonly accountState = signal<AccountState>('ready');
  readonly notice = signal('');
  readonly tooltip = signal<{ key: string; x: number; y: number } | null>(null);
  readonly items: readonly PreviewItem[] = [
    { id: 'home', icon: 'home' },
    { id: 'dictation', icon: 'headphones' },
    { id: 'shadowing', icon: 'mic' },
    { id: 'speaking', icon: 'message-circle' },
    { id: 'reading', icon: 'file-text' },
    { id: 'vocabulary', icon: 'book' },
    { id: 'games', icon: 'gamepad' },
    { id: 'wordlist', icon: 'bookmark' },
  ];
  readonly practice = this.items.slice(1, 7);
  readonly current = computed(() => this.items.find((item) => item.id === this.selected())!);

  @HostListener('window:resize') onResize(): void {
    const desktop = matchMedia('(min-width: 1024px)').matches;
    this.desktop.set(desktop);
    if (desktop && this.drawerOpen()) this.closeDrawer();
  }

  showTooltip(event: Event, key: string): void {
    if (!this.compact() || this.menuOpen()) return;
    const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
    this.tooltip.set({ key, x: rect.right + 12, y: rect.top + rect.height / 2 });
  }

  openDrawer(): void {
    this.opener =
      this.document.activeElement instanceof HTMLElement ? this.document.activeElement : null;
    this.drawerOpen.set(true);
    this.optionsOpen.set(false);
  }

  closeDrawer(): void {
    this.menuOpen.set(false);
    this.drawerOpen.set(false);
    const opener = this.opener;
    this.opener = null;
    requestAnimationFrame(() => {
      if (opener?.isConnected) opener.focus();
    });
  }

  toggleCollapse(): void {
    this.menuOpen.set(false);
    this.tooltip.set(null);
    this.collapsed.update((value) => !value);
    requestAnimationFrame(() =>
      this.document.querySelector<HTMLButtonElement>('[data-collapse]')?.focus(),
    );
  }

  select(id: Section): void {
    this.selected.set(id);
    this.tooltip.set(null);
    this.notice.set('');
    this.menuOpen.set(false);
    this.optionsOpen.set(false);
    if (!this.desktop()) this.closeDrawer();
  }

  toggleMenu(last = false): void {
    if (this.menuOpen()) {
      this.closeMenu();
      return;
    }
    this.menuOpen.set(true);
    this.tooltip.set(null);
    this.focusMenu(last ? -1 : 0);
  }

  private focusMenu(index: number): void {
    requestAnimationFrame(() => {
      const items = this.document.querySelectorAll<HTMLButtonElement>(
        '[data-account-menu] [role=menuitem]',
      );
      const target = index < 0 ? items.length - 1 : index;
      items[target]?.focus();
    });
  }

  closeMenu(restore = true): void {
    this.menuOpen.set(false);
    if (restore)
      requestAnimationFrame(() =>
        this.document.querySelector<HTMLButtonElement>('[data-account-trigger]')?.focus(),
      );
  }

  triggerKeys(event: KeyboardEvent): void {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    event.preventDefault();
    if (this.menuOpen()) this.focusMenu(event.key === 'ArrowUp' ? -1 : 0);
    else this.toggleMenu(event.key === 'ArrowUp');
  }

  menuKeys(event: KeyboardEvent): void {
    const items = Array.from(
      this.document.querySelectorAll<HTMLButtonElement>('[data-account-menu] [role=menuitem]'),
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

  @HostListener('document:keydown.escape', ['$event']) escape(event: Event): void {
    if (this.menuOpen()) {
      event.preventDefault();
      this.closeMenu();
    } else if (this.drawerOpen()) {
      event.preventDefault();
      this.closeDrawer();
    } else if (this.optionsOpen()) {
      event.preventDefault();
      this.optionsOpen.set(false);
    }
  }

  @HostListener('document:pointerdown', ['$event']) outside(event: PointerEvent): void {
    if (this.menuOpen() && !(event.target as Element).closest('[data-account-root]'))
      this.closeMenu(false);
  }

  changeLanguage(): void {
    const next = this.language() === 'vi' ? 'en' : 'vi';
    this.language.set(next);
    this.transloco.setActiveLang(next);
    this.document.documentElement.lang = next;
    if (this.menuOpen()) this.closeMenu();
  }

  mockAction(): void {
    this.notice.set(this.transloco.translate('sidebarPreview.mockAction'));
    this.closeMenu();
  }
}
