import { Injectable, inject } from '@angular/core';
import { Router, UrlTree } from '@angular/router';

@Injectable({ providedIn: 'root' })
export class AuthNavigationService {
  private readonly router = inject(Router);

  buildLoginUrlTree(returnUrl: string, fallback = '/home'): UrlTree {
    return this.router.createUrlTree(['/auth'], {
      queryParams: { returnUrl: this.resolveReturnUrl(returnUrl, fallback) },
    });
  }

  redirectToLogin(returnUrl: string, fallback = '/home'): Promise<boolean> {
    return this.router.navigate(['/auth'], {
      queryParams: { returnUrl: this.resolveReturnUrl(returnUrl, fallback) },
    });
  }

  resolveReturnUrl(returnUrl: string | null | undefined, fallback = '/home'): string {
    if (!returnUrl || !returnUrl.startsWith('/') || returnUrl.startsWith('//')) {
      return fallback;
    }
    return returnUrl;
  }
}
