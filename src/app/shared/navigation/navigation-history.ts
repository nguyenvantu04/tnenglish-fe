import { Injectable, inject } from '@angular/core';
import { Location } from '@angular/common';
import { NavigationEnd, NavigationStart, Router } from '@angular/router';

/** Keeps explicit parent links consistent with browser history and list filters. */
@Injectable({ providedIn: 'root' })
export class NavigationHistory {
  private readonly router = inject(Router);
  private readonly location = inject(Location);
  private current = this.router.url;
  private previous: string | null = null;
  private restored = false;

  constructor() {
    this.router.events.subscribe((event) => {
      if (event instanceof NavigationStart)
        this.restored = event.navigationTrigger !== 'imperative';
      if (event instanceof NavigationEnd) {
        this.previous = this.restored ? null : this.current;
        this.current = event.urlAfterRedirects;
      }
    });
  }

  parent(path: string): void {
    if (this.previous?.split('?')[0].split('#')[0] === path) this.location.back();
    else void this.router.navigateByUrl(path);
  }
}
