import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { DestroyRef } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { InputTextModule } from 'primeng/inputtext';
import { PasswordModule } from 'primeng/password';
import { ButtonModule } from 'primeng/button';
import { MessageModule } from 'primeng/message';
import { DividerModule } from 'primeng/divider';

import { API_CONFIG } from '../../../../core/config/api.config';
import { AuthService } from '../../../../core/services/auth.service';
import { ToastService } from '../../../../shared/services/toast.service';
import { safeInternalNext } from '../../../../core/navigation/safe-internal-next';
import { BrandLogoComponent } from '../../../../shared/components/brand-logo/brand-logo';
import { StrokeIcon } from '../../../../shared/components/stroke-icon/stroke-icon';

export type AuthMode = 'login' | 'register';

/** Embedded form; the landing owns the dialog and its URL/history. */
@Component({
  selector: 'app-auth-page',
  standalone: true,
  imports: [
    ReactiveFormsModule,
    TranslocoDirective,
    InputTextModule,
    PasswordModule,
    ButtonModule,
    MessageModule,
    DividerModule,
    BrandLogoComponent,
    StrokeIcon,
  ],
  templateUrl: './auth-page.html',
  styleUrl: './auth-page.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AuthPageComponent implements AfterViewInit {
  private readonly fb = inject(FormBuilder);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly transloco = inject(TranslocoService);
  private readonly toast = inject(ToastService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  /** Chiều cao (px, bội số 4) các vạch sóng âm trong thẻ nghe chép minh hoạ ở panel trái. */
  readonly waveform = [
    8, 12, 20, 16, 28, 24, 12, 20, 32, 24, 16, 8, 12, 24, 28, 20, 12, 16, 24, 12, 8, 16, 20, 12, 8,
  ];
  /** Số vạch đã phát — phần đầu câu đã nghe, tô brand; phần còn lại trung tính. */
  readonly waveformPlayed = 14;
  readonly initialMode = input<AuthMode>('login');
  readonly modeChange = output<AuthMode>();
  readonly mode = signal<AuthMode>('login');
  readonly googleOauthUrl = `${API_CONFIG.baseUrl}/oauth2/authorization/google`;
  readonly loading = signal(false);
  readonly serverError = signal<string | null>(null);
  readonly emailServerError = signal<string | null>(null);
  /** Đã từng thử submit: sau lần đầu, mọi field invalid đều được bắn lỗi (reward early,
   *  punish late — Chrome :user-invalid / RHF default). Blur field rỗng chưa gõ không báo lỗi. */
  readonly submitted = signal(false);
  readonly form = this.fb.nonNullable.group({
    email: ['', [Validators.required, Validators.email, Validators.maxLength(255)]],
    password: ['', [Validators.required, Validators.maxLength(100)]],
  });
  readonly isLogin = computed(() => this.mode() === 'login');
  /** Độ dài mật khẩu hiện tại để hint "tối thiểu 8 ký tự" chạy live theo keystroke. */
  readonly passwordLength = signal(0);
  readonly passwordHintOk = computed(() => this.passwordLength() >= 8);

  constructor() {
    this.form.controls.password.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((value) => this.passwordLength.set(value.length));
    effect(() => {
      const mode = this.initialMode();
      untracked(() => this.applyMode(mode));
    });
    if (this.route.snapshot.queryParamMap.get('logout') === 'true') {
      this.toast.success(this.transloco.translate('auth.loggedOutSuccess'));
      void this.router.navigate([], {
        relativeTo: this.route,
        queryParams: { logout: null },
        queryParamsHandling: 'merge',
        replaceUrl: true,
      });
    }
    if (this.route.snapshot.queryParamMap.get('error') === 'google_login_failed') {
      this.serverError.set(this.transloco.translate('auth.googleLoginFailed'));
    }
  }

  setMode(mode: AuthMode): void {
    if (this.loading() || this.mode() === mode) return;
    this.applyMode(mode);
    this.modeChange.emit(mode);
  }

  private applyMode(mode: AuthMode): void {
    if (this.mode() !== mode) {
      this.mode.set(mode);
      this.serverError.set(null);
      this.emailServerError.set(null);
      this.submitted.set(false);
      // Giữ nguyên email/mật khẩu đã gõ khi đổi tab (pattern Notion/Netflix): xoá input
      // khiến người dùng gõ lại và gây giật layout. Chỉ gỡ trạng thái lỗi của lần trước.
      this.form.markAsUntouched();
    }
    const password = this.form.controls.password;
    password.setValidators(
      mode === 'register'
        ? [Validators.required, Validators.minLength(8), Validators.maxLength(100)]
        : [Validators.required, Validators.maxLength(100)],
    );
    password.updateValueAndValidity({ emitEvent: false });
  }

  showError(field: 'email' | 'password'): boolean {
    const control = this.form.controls[field];
    // Chỉ phạt khi người dùng đã gõ (dirty) hoặc đã thử submit — rời field rỗng bằng
    // click-through không tạo lỗi (chuẩn :user-invalid của Chrome Modern Web Guidance).
    return control.invalid && (control.dirty || this.submitted());
  }

  emailDescribedBy(): string | null {
    const ids = [
      this.showError('email') ? 'auth-email-error' : null,
      this.emailServerError() ? 'auth-email-server-error' : null,
    ].filter((id): id is string => id !== null);
    return ids.length ? ids.join(' ') : null;
  }

  fieldError(field: 'email' | 'password'): string {
    const errors = this.form.controls[field].errors;
    if (!errors) return '';
    if (field === 'email') {
      // Phân biệt lỗi bắt buộc (field rỗng) và lỗi định dạng — không nói "không hợp lệ"
      // khi user chưa gõ gì (sau submit trống).
      if (errors['required']) return this.transloco.translate('auth.emailRequired');
      return errors['maxlength']
        ? this.transloco.translate('auth.emailMaxLength')
        : this.transloco.translate('auth.emailInvalid');
    }
    if (errors['maxlength']) return this.transloco.translate('auth.passwordMaxLength');
    if (errors['required']) return this.transloco.translate('auth.passwordRequired');
    return this.transloco.translate('auth.passwordMinLength');
  }

  onSubmit(): void {
    if (this.loading()) return;
    this.serverError.set(null);
    this.emailServerError.set(null);
    if (this.form.invalid) {
      this.submitted.set(true);
      this.form.markAllAsTouched();
      this.focusFirstInvalid();
      return;
    }
    const { email, password } = this.form.getRawValue();
    this.loading.set(true);
    const credentials = { email: email.trim(), password };
    if (this.isLogin()) {
      this.login(credentials);
      return;
    }
    // Không hỏi tên lúc đăng ký (pattern Netflix/Notion): email là định danh unique nên dùng
    // làm userName mặc định — JWT subject = userName, không được phép trùng giữa hai user.
    // Người dùng có thể đổi tên hiển thị sau ở trang hồ sơ.
    this.auth
      .register({
        ...credentials,
        userName: credentials.email.slice(0, 100),
      })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => this.login(credentials, true),
        error: (err: HttpErrorResponse) => {
          this.loading.set(false);
          this.assignServerError(err, 'register');
        },
      });
  }

  private login(credentials: { email: string; password: string }, fromRegister = false): void {
    this.auth
      .login(credentials)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.loading.set(false);
          const title = this.transloco.translate(
            fromRegister ? 'auth.accountCreated' : 'auth.loginSuccess',
          );
          this.toast.success(title, this.transloco.translate('auth.welcome'));
          const params = this.route.snapshot.queryParamMap;
          const next =
            safeInternalNext(params.get('returnUrl')) ?? safeInternalNext(params.get('next'));
          void this.router.navigateByUrl(next ?? '/home');
        },
        error: (err: HttpErrorResponse) => {
          this.loading.set(false);
          if (fromRegister) {
            this.serverError.set(this.transloco.translate('auth.registerThenLoginError'));
            return;
          }
          this.assignServerError(err, 'login');
        },
      });
  }

  private assignServerError(err: HttpErrorResponse, flow: 'login' | 'register'): void {
    const status = err.status;
    if (status === 409) {
      this.emailServerError.set(this.transloco.translate('auth.emailTaken'));
      return;
    }
    if (status === 429) {
      this.serverError.set(this.transloco.translate('auth.tooManyAttempts'));
      return;
    }
    if (status === 401) {
      this.serverError.set(this.transloco.translate('auth.invalidCredentials'));
      return;
    }
    this.serverError.set(
      this.transloco.translate(flow === 'login' ? 'auth.loginError' : 'auth.registerError'),
    );
  }

  /**
   * The dialog opts out of PrimeNG's own initial focus (`focusOnShow=false`) so this component can
   * decide: pointer devices start in the first field, touch devices start on the mode switch (where
   * focusing a text field would force the keyboard open). The dialog still traps Tab either way.
   */
  ngAfterViewInit(): void {
    setTimeout(() => this.focusFirstField());
  }

  private focusFirstField(): void {
    const pointerDevice =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(hover: hover) and (pointer: fine)').matches;
    const target = pointerDevice
      ? this.host.nativeElement.querySelector<HTMLElement>('#auth-email')
      : this.host.nativeElement.querySelector<HTMLElement>('.auth-segmented .is-active');
    target?.focus();
  }

  private focusFirstInvalid(): void {
    const order = ['auth-email', 'auth-password'] as const;
    queueMicrotask(() => {
      const target = order
        .map((id) => this.host.nativeElement.querySelector<HTMLElement>(`#${id}`))
        .find((element) => element?.getAttribute('aria-invalid') === 'true');
      target?.focus();
    });
  }
}
