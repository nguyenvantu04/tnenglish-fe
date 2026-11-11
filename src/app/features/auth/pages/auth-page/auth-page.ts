import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { map } from 'rxjs/operators';

import { API_CONFIG } from '../../../../core/config/api.config';
import { AuthService } from '../../../../core/services/auth.service';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { ToastService } from '../../../../shared/services/toast.service';

import { AuthShellComponent } from '../../components/auth-shell/auth-shell';
import { safeInternalNext } from '../../../../core/navigation/safe-internal-next';

export type AuthMode = 'login' | 'register';

@Component({
  selector: 'app-auth-page',
  standalone: true,
  imports: [ReactiveFormsModule, AuthShellComponent, TranslocoDirective],
  templateUrl: './auth-page.html',
  styleUrl: './auth-page.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AuthPageComponent {
  private readonly fb = inject(FormBuilder);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly transloco = inject(TranslocoService);
  private readonly toast = inject(ToastService);

  constructor() {
    // Show logout success as toast and clean the URL
    const isLoggedOut = this.route.snapshot.queryParamMap.get('logout') === 'true';
    if (isLoggedOut) {
      const msg = this.transloco.translate('auth.loggedOutSuccess');
      this.toast.success(msg);

      // Clean the URL
      this.router.navigate([], {
        relativeTo: this.route,
        queryParams: { logout: null },
        queryParamsHandling: 'merge',
        replaceUrl: true,
      });
    }
  }
  readonly mode = signal<AuthMode>('login');
  readonly googleOauthUrl = `${API_CONFIG.baseUrl}/oauth2/authorization/google`;
  readonly showPassword = signal(false);
  readonly loading = signal(false);
  readonly success = signal(false);
  readonly serverError = signal<string | null>(null);

  readonly form = this.fb.nonNullable.group({
    userName: [''],
    email: ['', [Validators.required, Validators.email, Validators.maxLength(255)]],
    password: ['', [Validators.required, Validators.minLength(8), Validators.maxLength(100)]],
  });

  private readonly passwordSignal = toSignal(this.form.controls.password.valueChanges, {
    initialValue: '',
  });

  readonly isLogin = computed(() => this.mode() === 'login');
  readonly strength = computed(() => this.scorePassword(this.passwordSignal() ?? ''));
  readonly strengthLabel = computed(() => {
    const t = this.transloco;
    if (!this.passwordSignal()) return t.translate('auth.passwordHint');
    const keys = [
      'auth.strengthVeryWeak',
      'auth.strengthWeak',
      'auth.strengthFair',
      'auth.strengthStrong',
      'auth.strengthVeryStrong',
    ];
    return t.translate(keys[this.strength()]) ?? '';
  });
  readonly strengthColor = computed(() => {
    const score = this.strength();
    if (score <= 1) return 'bg-[var(--color-danger-600)]';
    if (score === 2) return 'bg-amber-400';
    if (score === 3) return 'bg-lime-500';
    return 'bg-emerald-500';
  });

  setMode(mode: AuthMode): void {
    if (this.mode() === mode) return;
    this.mode.set(mode);
    this.serverError.set(null);
    this.success.set(false);
    this.showPassword.set(false);
    this.form.controls.password.markAsPristine();
    this.form.controls.password.markAsUntouched();

    const userNameCtrl = this.form.controls.userName;
    if (mode === 'register') {
      userNameCtrl.setValidators([Validators.required, Validators.maxLength(100)]);
    } else {
      userNameCtrl.clearValidators();
      userNameCtrl.setValue('');
      userNameCtrl.markAsPristine();
      userNameCtrl.markAsUntouched();
    }
    userNameCtrl.updateValueAndValidity({ emitEvent: false });
  }

  togglePassword(): void {
    this.showPassword.update((value) => !value);
  }

  showError(field: 'email' | 'password' | 'userName'): boolean {
    const control = this.form.controls[field];
    return control.invalid && (control.dirty || control.touched);
  }

  onSubmit(): void {
    this.serverError.set(null);
    this.success.set(false);

    const userNameCtrl = this.form.controls.userName;
    if (this.isLogin()) {
      userNameCtrl.clearValidators();
    } else {
      userNameCtrl.setValidators([Validators.required, Validators.maxLength(100)]);
    }
    userNameCtrl.updateValueAndValidity({ emitEvent: false });

    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    const { email, password, userName } = this.form.getRawValue();
    this.loading.set(true);

    if (this.isLogin()) {
      this.auth.login({ email, password }).subscribe({
        next: () => {
          this.loading.set(false);
          this.toast.success(
            this.transloco.translate('auth.loginSuccess'),
            this.transloco.translate('auth.welcome'),
          );
          const next = safeInternalNext(this.route.snapshot.queryParamMap.get('next'));
          void this.router.navigateByUrl(next ?? '/home');
        },
        error: (err: HttpErrorResponse) => {
          this.loading.set(false);
          const errorMsg = err.error?.message ?? this.transloco.translate('auth.loginError');
          this.serverError.set(errorMsg);
          this.toast.error(errorMsg, this.transloco.translate('auth.loginFailed'));
        },
      });
      return;
    }

    this.auth.register({ email, password, userName }).subscribe({
      next: () => {
        this.loading.set(false);
        this.success.set(true);
        this.toast.success(
          this.transloco.translate('auth.registerSuccess'),
          this.transloco.translate('auth.accountCreated'),
        );
        this.setMode('login');
        this.form.controls.password.reset('');
      },
      error: (err: HttpErrorResponse) => {
        this.loading.set(false);
        const errorMsg = err.error?.message ?? this.transloco.translate('auth.registerError');
        this.serverError.set(errorMsg);
        this.toast.error(errorMsg, this.transloco.translate('auth.registerFailed'));
      },
    });
  }

  private scorePassword(password: string): number {
    let score = 0;
    if (password.length >= 8) score++;
    if (password.length >= 12) score++;
    if (/[A-Z]/.test(password) && /[a-z]/.test(password)) score++;
    if (/\d/.test(password) && /[^A-Za-z0-9]/.test(password)) score++;
    return Math.min(score, 4);
  }
}
