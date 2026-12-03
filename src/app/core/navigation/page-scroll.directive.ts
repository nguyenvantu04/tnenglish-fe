import { DOCUMENT, isPlatformBrowser } from '@angular/common';
import {
  Directive,
  ElementRef,
  Injectable,
  OnDestroy,
  PLATFORM_ID,
  effect,
  inject,
  input,
} from '@angular/core';
import { NavigationEnd, NavigationStart, Router } from '@angular/router';
import { AuthService } from '../services/auth.service';

interface ScrollPosition {
  left: number;
  top: number;
}

/** In-memory, history-entry-scoped positions. No drafts, credentials or media are stored. */
@Injectable({ providedIn: 'root' })
export class PageScroll {
  private readonly router = inject(Router);
  private readonly document = inject(DOCUMENT);
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));
  private readonly auth = inject(AuthService);
  private readonly positions = new Map<number, ScrollPosition>();
  private element: HTMLElement | null = null;
  private entry = 0;
  private url = this.router.url;
  private restoredId: number | undefined;
  private target: ScrollPosition | null = null;
  private stopRestore?: () => void;

  constructor() {
    effect(() => {
      this.auth.authRevision();
      this.positions.clear();
      this.target = null;
      this.cancelRestore();
    });
    this.router.events.subscribe((event) => {
      if (!this.browser) return;
      if (event instanceof NavigationStart) {
        this.cancelRestore();
        this.target = null;
        if (this.element && this.entry) {
          this.positions.set(this.entry, {
            left: this.element.scrollLeft,
            top: this.element.scrollTop,
          });
          const oldest = this.positions.keys().next().value;
          if (this.positions.size > 80 && oldest !== undefined) this.positions.delete(oldest);
        }
        this.restoredId = event.restoredState?.navigationId;
      } else if (event instanceof NavigationEnd) {
        const path = (url: string) => url.split(/[?#]/, 1)[0];
        const restored =
          this.restoredId === undefined ? undefined : this.positions.get(this.restoredId);
        this.target =
          restored ??
          (path(this.url) !== path(event.urlAfterRedirects) ? { left: 0, top: 0 } : null);
        this.url = event.urlAfterRedirects;
        this.entry = event.id;
        this.restoredId = undefined;
        this.restore();
      }
    });
  }

  attach(element: HTMLElement): void {
    this.element = element;
    this.restore();
  }

  detach(element: HTMLElement): void {
    if (this.element !== element) return;
    this.cancelRestore();
    this.element = null;
  }

  private cancelRestore(): void {
    this.stopRestore?.();
    this.stopRestore = undefined;
  }

  private restore(): void {
    this.cancelRestore();
    const element = this.element;
    const target = this.target;
    if (!this.browser || !element || !target) return;
    let frame = 0;
    let finished = false;
    const stop = () => {
      if (finished) return;
      finished = true;
      cancelAnimationFrame(frame);
      clearTimeout(timeout);
      observer.disconnect();
      resize?.disconnect();
      for (const name of ['wheel', 'touchstart', 'pointerdown', 'keydown']) {
        this.document.removeEventListener(name, stop, true);
      }
      if (this.target === target) this.target = null;
    };
    const apply = (final = false) => {
      if (finished || this.element !== element || !element.isConnected) return;
      const busy =
        element.getAttribute('aria-busy') === 'true' || element.querySelector('[aria-busy="true"]');
      const reachable = element.scrollHeight - element.clientHeight >= target.top;
      if (!final && (busy || !reachable)) return;
      element.scrollTo({ left: target.left, top: target.top, behavior: 'instant' });
      stop();
    };
    const schedule = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => apply());
    };
    // Wait for asynchronous list data, rather than restoring into a short loading placeholder.
    const observer = new MutationObserver(schedule);
    observer.observe(element, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['aria-busy'],
    });
    const resize = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(schedule);
    resize?.observe(element);
    const timeout = setTimeout(() => {
      apply(true);
      stop();
    }, 8000);
    for (const name of ['wheel', 'touchstart', 'pointerdown', 'keydown']) {
      this.document.addEventListener(name, stop, { capture: true, passive: true });
    }
    this.stopRestore = stop;
    schedule();
  }
}

/** Opt in only the primary browsing/list viewport. Practice scroll remains feature-owned. */
@Directive({ selector: '[appPageScroll]', standalone: true })
export class PageScrollDirective implements OnDestroy {
  readonly enabled = input(true, {
    alias: 'appPageScroll',
    transform: (value: boolean | string) => value !== false,
  });
  private readonly scroll = inject(PageScroll);
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  constructor() {
    effect(() => {
      if (this.enabled()) this.scroll.attach(this.element);
      else this.scroll.detach(this.element);
    });
  }
  ngOnDestroy(): void {
    this.scroll.detach(this.element);
  }
}
