import { Injectable, inject, signal } from '@angular/core';
import {
  ActivatedRouteSnapshot,
  NavigationCancel,
  NavigationEnd,
  NavigationError,
  NavigationSkipped,
  NavigationStart,
  Router,
} from '@angular/router';
import { LearnerNavigation } from '../../shared/components/learner-header/learner-header';

/** Presentation only: never retains route components, media, forms or learning sessions. */
@Injectable({ providedIn: 'root' })
export class RoutePresentation {
  private readonly router = inject(Router);
  private readonly navigation = inject(LearnerNavigation);
  readonly learnerShell = signal(false);
  readonly pending = signal(false);
  readonly contentMotion = signal<'none' | 'forward' | 'history'>('none');
  readonly motionAlternate = signal(false);
  private hasNavigated = false;
  private historyNavigation = false;
  private pendingTimer?: ReturnType<typeof setTimeout>;
  private currentPath = this.router.url.split(/[?#]/, 1)[0];

  constructor() {
    this.router.events.subscribe((event) => {
      if (event instanceof NavigationStart) {
        this.historyNavigation = event.navigationTrigger !== 'imperative';
        this.clearPending();
        // Fast/cache-hit navigations should not flash a progress indicator.
        this.pendingTimer = setTimeout(() => this.pending.set(true), 180);
      } else if (event instanceof NavigationEnd) {
        this.clearPending();
        let route: ActivatedRouteSnapshot | undefined = this.router.routerState.snapshot.root;
        let shell = false;
        let motionAllowed = true;
        while (route) {
          if (route.data['learnerShell'] !== undefined) shell = route.data['learnerShell'] === true;
          if (route.data['pageMotion'] === false) motionAllowed = false;
          route = route.firstChild ?? undefined;
        }
        this.learnerShell.set(shell);
        const nextPath = event.urlAfterRedirects.split(/[?#]/, 1)[0];
        const pathChanged = nextPath !== this.currentPath;
        if (this.hasNavigated && pathChanged && shell && motionAllowed) {
          // Alternate names restart CSS motion without removing the outlet or forcing layout.
          this.motionAlternate.update((value) => !value);
          this.contentMotion.set(this.historyNavigation ? 'history' : 'forward');
        } else {
          this.contentMotion.set('none');
        }
        if (pathChanged) this.navigation.drawerOpen.set(false);
        this.hasNavigated = true;
        this.currentPath = nextPath;
      } else if (
        event instanceof NavigationCancel ||
        event instanceof NavigationError ||
        event instanceof NavigationSkipped
      ) {
        this.clearPending();
      }
    });
  }

  closeDrawer(): void {
    this.navigation.drawerOpen.set(false);
  }

  private clearPending(): void {
    clearTimeout(this.pendingTimer);
    this.pending.set(false);
  }
}
