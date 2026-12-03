import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, effect, inject, signal, viewChild } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { FormsModule, NgForm } from '@angular/forms';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { TranslocoDirective } from '@jsverse/transloco';
import { finalize } from 'rxjs';
import { UserService } from '../../services/user-service';
import { AuthService } from '../../../../core/services/auth.service';
import { StrokeIcon } from '../../../../shared/components/stroke-icon/stroke-icon';

type PasswordField = 'currentPassword' | 'newPassword' | 'confirmPassword';

@Component({
  selector: 'app-change-password-form',
  standalone: true,
  imports: [FormsModule, TranslocoDirective, StrokeIcon],
  templateUrl: './change-password-form.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChangePasswordForm {
  private readonly users = inject(UserService);
  private readonly auth = inject(AuthService);
  private readonly destroy = inject(DestroyRef);
  private readonly form = viewChild<NgForm>('passwordForm');
  private readonly formElement = viewChild<ElementRef<HTMLFormElement>>('passwordFormElement');

  readonly fields = [
    { name: 'currentPassword', autocomplete: 'current-password' },
    { name: 'newPassword', autocomplete: 'new-password' },
    { name: 'confirmPassword', autocomplete: 'new-password' },
  ] as const;
  readonly draft = signal<Record<PasswordField, string>>({ currentPassword: '', newPassword: '', confirmPassword: '' });
  readonly visible = signal<Record<PasswordField, boolean>>({ currentPassword: false, newPassword: false, confirmPassword: false });
  readonly submitted = signal(false);
  readonly saving = signal(false);
  readonly success = signal(false);
  readonly error = signal<string | null>(null);
  readonly invalidCurrent = signal(false);

  constructor() {
    this.destroy.onDestroy(() => this.eraseInputValues());
    effect(() => {
      if (this.auth.isAuthenticated()) return;
      // Never keep credentials in a cached view after session expiry, including an in-flight save.
      this.reset();
      this.success.set(false);
      this.error.set('profile.password.sessionExpired');
    });
  }

  update(field: PasswordField, value: string): void {
    this.draft.update((draft) => ({ ...draft, [field]: value }));
    this.success.set(false);
    this.error.set(null);
    if (field === 'currentPassword') this.invalidCurrent.set(false);
  }

  toggleVisibility(field: PasswordField): void {
    this.visible.update((visible) => ({ ...visible, [field]: !visible[field] }));
  }

  fieldError(field: PasswordField): string | null {
    if (field === 'currentPassword' && this.invalidCurrent()) return 'profile.password.wrongCurrent';
    const value = this.draft()[field];
    if (!value.trim()) return 'profile.password.required';
    if (value.length < 8 || value.length > 100) return 'profile.password.length';
    if (field === 'newPassword' && value === this.draft().currentPassword) return 'profile.password.sameAsCurrent';
    if (field === 'confirmPassword' && value !== this.draft().newPassword) return 'profile.password.mismatch';
    return null;
  }

  clear(): void {
    if (this.saving()) return;
    this.reset();
    this.success.set(false);
  }

  submit(): void {
    if (this.saving() || !this.auth.isAuthenticated()) return;
    this.submitted.set(true);
    this.error.set(null);
    this.success.set(false);
    const invalid = this.fields.find((field) => this.fieldError(field.name));
    if (invalid) {
      this.formElement()?.nativeElement.querySelector<HTMLInputElement>(`[name="${invalid.name}"]`)?.focus();
      return;
    }
    const { currentPassword, newPassword } = this.draft();
    this.saving.set(true);
    this.users.changePassword({ currentPassword, newPassword }).pipe(
      takeUntilDestroyed(this.destroy),
      finalize(() => this.saving.set(false)),
    ).subscribe({
      next: () => {
        if (!this.auth.isAuthenticated()) return;
        this.reset();
        this.success.set(true);
      },
      error: (error: HttpErrorResponse) => {
        // The current API returns HTTP status in `code`, not the enum's domain code.
        const message = error.error?.message;
        if (error.status === 401) {
          // Run synchronously: the parent may destroy this view before its auth effect runs.
          this.reset();
          this.error.set('profile.password.sessionExpired');
        } else if (error.status === 400 && (message === 'Mật khẩu hiện tại không chính xác' || error.error?.code === 1008)) {
          this.invalidCurrent.set(true);
        } else if (error.status === 400 && (message === 'Tài khoản này chưa thiết lập mật khẩu' || error.error?.code === 1010)) {
          this.error.set('profile.password.notSet');
        } else if (error.status === 400 && (message === 'Mật khẩu mới không được trùng mật khẩu hiện tại' || error.error?.code === 1009)) {
          this.error.set('profile.password.sameAsCurrent');
        } else {
          const errors: Record<number, string> = {
            0: 'profile.password.networkError',
            401: 'profile.password.sessionExpired',
            429: 'profile.password.rateLimited',
          };
          this.error.set(errors[error.status] ?? 'profile.password.saveError');
        }
      },
    });
  }

  private eraseInputValues(): void {
    this.formElement()?.nativeElement.querySelectorAll('input').forEach((input) => {
      input.value = '';
      input.type = 'password';
    });
  }

  private reset(): void {
    this.eraseInputValues();
    const empty = { currentPassword: '', newPassword: '', confirmPassword: '' };
    this.draft.set(empty);
    this.visible.set({ currentPassword: false, newPassword: false, confirmPassword: false });
    this.submitted.set(false);
    this.invalidCurrent.set(false);
    this.error.set(null);
    this.form()?.resetForm(empty);
  }
}
