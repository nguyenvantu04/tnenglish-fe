import { ChangeDetectionStrategy, Component, OnInit, PLATFORM_ID, inject } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { Router } from '@angular/router';
import { TranslocoDirective } from '@jsverse/transloco';

import { AuthService } from '../../../../core/services/auth.service';

@Component({
  selector: 'app-auth-callback-page',
  standalone: true,
  imports: [TranslocoDirective],
  template: `
    <div *transloco="let t" class="aurora-bg flex min-h-screen items-center justify-center px-6">
      <div class="glass w-full max-w-md rounded-3xl p-8 text-center">
        <p class="text-sm font-medium text-[var(--color-brand-600)]">
          {{ t('auth.callback.eyebrow') }}
        </p>
        <h1 class="mt-2 font-display text-3xl font-semibold text-[var(--color-on-surface)]">
          {{ t('auth.callback.heading') }}
        </h1>
        <p class="mt-3 text-sm text-[var(--color-on-surface-muted)]">
          {{ t('auth.callback.message') }}
        </p>
      </div>
    </div>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AuthCallbackPageComponent implements OnInit {
  private readonly router = inject(Router);
  private readonly auth = inject(AuthService);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));

  ngOnInit(): void {
    if (!this.isBrowser) return;

    // BE set access_token + refresh_token vào HttpOnly cookie thay vì truyền token qua URL
    // (chống leak vào browser history/log/Referer). FE bootstrap phiên bằng cách gọi
    // /auth/refresh với cookie để lấy access token mới rồi lưu vào memory như flow cũ.
    this.auth.refreshAccessToken().subscribe({
      next: () => this.router.navigateByUrl('/home'),
      error: () =>
        this.router.navigate(['/auth'], {
          queryParams: { error: 'google_login_failed' },
        }),
    });
  }
}
