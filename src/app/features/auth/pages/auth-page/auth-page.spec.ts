import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter, Router } from '@angular/router';
import { provideTransloco, TranslocoLoader } from '@jsverse/transloco';
import { of, Subject, throwError } from 'rxjs';
import { AuthPageComponent } from './auth-page';
import { AuthService } from '../../../../core/services/auth.service';
import { ToastService } from '../../../../shared/services/toast.service';

class Loader implements TranslocoLoader {
  getTranslation() {
    return of({
      auth: {
        signIn: 'Sign in',
        createAccount: 'Create account',
        welcomeBack: 'Sign in to keep practising',
        registerHeading: 'Start practicing for free',
        continueAction: 'Continue',
        registerSuccess: 'Registered',
        accountCreated: 'Account created',
        welcome: 'Welcome',
        emailTaken: 'This email already has an account. Sign in instead.',
        invalidCredentials: 'The email or password is incorrect.',
        passwordMinLength: 'Password must be at least 8 characters.',
        passwordHint: 'At least 8 characters.',
        passwordHintOk: 'Looks good — 8 characters or more.',
      },
    });
  }
}

async function setup(params: Record<string, string> = {}) {
  const auth = { login: vi.fn(() => of({})), register: vi.fn(() => of({})) };
  const toast = { success: vi.fn() };
  await TestBed.configureTestingModule({
    imports: [AuthPageComponent],
    providers: [
      provideRouter([]),
      {
        provide: ActivatedRoute,
        useValue: { snapshot: { queryParamMap: convertToParamMap(params) } },
      },
      { provide: AuthService, useValue: auth },
      { provide: ToastService, useValue: toast },
      provideTransloco({
        config: { availableLangs: ['vi', 'en'], defaultLang: 'vi', prodMode: true },
        loader: Loader,
      }),
    ],
  }).compileComponents();
  const fixture = TestBed.createComponent(AuthPageComponent);
  fixture.detectChanges();
  await fixture.whenStable();
  const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
  fixture.componentInstance.form.patchValue({
    email: 'learner@example.com',
    password: 'Password123!',
  });
  return { fixture, component: fixture.componentInstance, auth, toast, navigate };
}

describe('Auth dialog form', () => {
  it('uses PrimeNG controls with an accessible password toggle and keeps state across mode switches', async () => {
    const { fixture, component } = await setup();
    const root: HTMLElement = fixture.nativeElement;
    expect(root.querySelector('p-password')).toBeTruthy();
    expect(root.querySelector('.auth-divider')).toBeTruthy();
    expect(root.querySelector('p-button button[type="submit"]')).toBeTruthy();
    const toggle = root.querySelector<HTMLButtonElement>('.auth-mask-button')!;
    expect(toggle.type).toBe('button');
    expect(toggle.getAttribute('aria-controls')).toBe('auth-password');
    toggle.click();
    fixture.detectChanges();
    expect(root.querySelector<HTMLInputElement>('#auth-password')!.type).toBe('text');
    component.setMode('register');
    fixture.detectChanges();
    // Không remount p-password khi đổi tab: field không nhấp nháy/mất focus, giữ trạng thái hiển thị.
    expect(root.querySelector<HTMLInputElement>('#auth-password')!.type).toBe('text');
    expect(root.querySelector('#auth-password')!.getAttribute('autocomplete')).toBe('new-password');
    expect(root.querySelector('#auth-password')!.getAttribute('maxlength')).toBe('100');
    expect(root.querySelector('#auth-password')!.getAttribute('aria-describedby')).toBe(
      'auth-password-hint',
    );
    expect(root.querySelector('.p-password-meter, .p-password-overlay')).toBeNull();
  });

  it('clears PrimeNG invalid styling once a corrected field becomes valid', async () => {
    const { fixture, component } = await setup();
    component.setMode('register');
    component.form.patchValue({ email: '', password: '' });
    component.onSubmit();
    fixture.detectChanges();
    for (const id of ['auth-email']) {
      const invalid: HTMLInputElement = fixture.nativeElement.querySelector(`#${id}`);
      expect(invalid.classList.contains('ng-invalid')).toBe(true);
      expect(invalid.getAttribute('aria-invalid')).toBe('true');
    }
    component.form.patchValue({
      email: 'ban@example.com',
      password: 'Password123!',
    });
    fixture.detectChanges();
    for (const id of ['auth-email', 'auth-password']) {
      const valid: HTMLInputElement = fixture.nativeElement.querySelector(`#${id}`);
      expect(valid.classList.contains('ng-invalid')).toBe(false);
      expect(valid.classList.contains('p-invalid')).toBe(false);
      expect(valid.getAttribute('aria-invalid')).toBe('false');
    }
    expect(
      fixture.nativeElement
        .querySelector('#auth-password')!
        .closest('p-password')!
        .classList.contains('ng-invalid'),
    ).toBe(false);
    expect(fixture.nativeElement.querySelector('p-message')).toBeNull();
  });

  it('associates PrimeNG validation feedback with the real password input', async () => {
    const { fixture, component } = await setup();
    component.setMode('register');
    component.form.controls.password.setValue('short');
    component.onSubmit();
    fixture.detectChanges();
    const input: HTMLInputElement = fixture.nativeElement.querySelector('#auth-password');
    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect(input.getAttribute('aria-describedby')).toBe('auth-password-error');
    expect(fixture.nativeElement.querySelector('p-message#auth-password-error')).toBeTruthy();
  });

  it('does not punish an empty field left via blur, only fields the user typed into', async () => {
    const { fixture } = await setup();
    const root: HTMLElement = fixture.nativeElement;
    const email: HTMLInputElement = root.querySelector('#auth-email')!;

    // Click vào rồi rời field khi chưa gõ gì: KHÔNG được báo lỗi (Chrome :user-invalid).
    email.focus();
    email.dispatchEvent(new Event('blur'));
    fixture.detectChanges();
    expect(root.querySelector('#auth-email-error')).toBeNull();
    expect(email.getAttribute('aria-invalid')).toBe('false');
    expect(email.classList.contains('ng-dirty')).toBe(false);

    // Đã gõ sai rồi blur: báo lỗi đúng lúc (punish late).
    email.value = 'not-an-email';
    email.dispatchEvent(new Event('input'));
    email.dispatchEvent(new Event('blur'));
    fixture.detectChanges();
    expect(root.querySelector('#auth-email-error')).toBeTruthy();
    expect(email.getAttribute('aria-invalid')).toBe('true');
  });

  it('does not carry a failed submit over to the other tab', async () => {
    const { fixture, component } = await setup();
    component.form.controls.password.setValue('');
    component.onSubmit();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('#auth-password-error')).toBeTruthy();

    component.setMode('register');
    fixture.detectChanges();

    // Lỗi của lần submit trước không được hiện sớm cho người dùng vừa đổi tab.
    expect(fixture.nativeElement.querySelector('p-message')).toBeNull();
    expect(fixture.nativeElement.querySelector('#auth-password-hint')).toBeTruthy();
  });

  it('shows the password error instead of stacking it on the helper line', async () => {
    const { fixture, component } = await setup();
    component.setMode('register');
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('#auth-password-hint')).toBeTruthy();

    // Hint chạy live: đủ 8 ký tự → trạng thái thành công theo keystroke.
    component.form.controls.password.setValue('Password123!');
    fixture.detectChanges();
    const okHint = fixture.nativeElement.querySelector('#auth-password-hint');
    expect(okHint.classList.contains('is-ok')).toBe(true);
    expect(okHint.textContent).toContain('Looks good');

    component.form.controls.password.setValue('short');
    // Giả lập keystroke thật của người dùng (dirty), không chỉ touched — điều kiện hiện lỗi
    // mới là dirty || submitted nên chỉ touched không đủ để báo lỗi.
    component.form.controls.password.markAsDirty();
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('#auth-password-error')).toBeTruthy();
    expect(fixture.nativeElement.querySelector('#auth-password-hint')).toBeNull();
    expect(
      fixture.nativeElement.querySelector('#auth-password')!.getAttribute('aria-describedby'),
    ).toBe('auth-password-error');
  });

  it('registers without a name field and keeps what was typed when switching', async () => {
    const { fixture, component, auth } = await setup();
    fixture.componentRef.setInput('initialMode', 'register');
    fixture.detectChanges();
    expect(component.mode()).toBe('register');
    // Đổi tab không xoá mật khẩu người dùng đã gõ (pattern Notion/Netflix).
    expect(component.form.controls.password.value).toBe('Password123!');
    expect(fixture.nativeElement.querySelector('#auth-userName')).toBeNull();
    component.onSubmit();
    fixture.detectChanges();
    // Không hỏi tên lúc đăng ký: email (định danh unique) làm userName mặc định.
    expect(auth.register).toHaveBeenCalledWith({
      email: 'learner@example.com',
      password: 'Password123!',
      userName: 'learner@example.com',
    });
  });

  it('signs in immediately after a successful registration', async () => {
    const { fixture, component, auth, navigate } = await setup();
    component.setMode('register');
    component.form.patchValue({ password: 'Password123!' });
    component.onSubmit();
    fixture.detectChanges();
    expect(auth.register).toHaveBeenCalledWith({
      email: 'learner@example.com',
      password: 'Password123!',
      userName: 'learner@example.com',
    });
    expect(auth.login).toHaveBeenCalledWith({
      email: 'learner@example.com',
      password: 'Password123!',
    });
    expect(navigate).toHaveBeenCalledWith('/home');
    expect(component.form.controls.password.value).toBe('Password123!');
  });

  it('accepts a legacy short password on login but not on registration', async () => {
    const { component, auth } = await setup();
    component.form.patchValue({ password: 'short' });
    component.onSubmit();
    expect(auth.login).toHaveBeenCalledWith({ email: 'learner@example.com', password: 'short' });

    component.setMode('register');
    component.form.patchValue({ password: 'short' });
    component.onSubmit();
    expect(auth.register).not.toHaveBeenCalled();
    expect(component.showError('password')).toBe(true);
  });

  it('maps a duplicate email to the email field without showing the server text', async () => {
    const { fixture, component, auth } = await setup();
    auth.register.mockReturnValue(
      throwError(() => ({ status: 409, error: { message: 'raw server text' } })),
    );
    component.setMode('register');
    component.form.patchValue({ password: 'Password123!' });
    component.onSubmit();
    fixture.detectChanges();
    expect(component.emailServerError()).toBe(
      'This email already has an account. Sign in instead.',
    );
    expect(fixture.nativeElement.textContent).not.toContain('raw server text');
    expect(
      fixture.nativeElement.querySelector('#auth-email')!.getAttribute('aria-describedby'),
    ).toBe('auth-email-server-error');
  });

  it.each([
    [{ returnUrl: '/home/dictation?level=A1' }, '/home/dictation?level=A1'],
    [{ next: '/vocab/review' }, '/vocab/review'],
    [{ returnUrl: 'https://evil.example', next: '/vocab' }, '/vocab'],
    [{ returnUrl: '//evil.example' }, '/home'],
    [{ returnUrl: '/%5cevil.example' }, '/home'],
  ])('uses only safe internal destinations: %j', async (params, destination) => {
    const { component, navigate } = await setup(params);
    component.onSubmit();
    expect(navigate).toHaveBeenCalledWith(destination);
  });

  it('does not submit duplicate requests and handles server failure', async () => {
    const { component, auth } = await setup();
    const pending = new Subject<{}>();
    auth.login.mockReturnValue(pending);
    component.onSubmit();
    component.onSubmit();
    expect(auth.login).toHaveBeenCalledTimes(1);
    pending.error({ status: 401, error: { message: 'raw server text' } });
    expect(component.loading()).toBe(false);
    expect(component.serverError()).toBe('The email or password is incorrect.');
  });

  it('cancels pending callbacks when the dialog form is destroyed', async () => {
    const { fixture, component, auth, navigate } = await setup();
    const pending = new Subject<{}>();
    auth.login.mockReturnValue(pending);
    component.onSubmit();
    fixture.destroy();
    pending.next({});
    expect(navigate).not.toHaveBeenCalled();
  });

  it('keeps the dialog to the form and does not render the old marketing scene', async () => {
    const { fixture } = await setup();
    const text = fixture.nativeElement.textContent;
    expect(text).not.toContain('48k');
    expect(text).not.toContain('1.2k');
    expect(fixture.nativeElement.querySelector('.auth-scene')).toBeTruthy();
    // Tiêu đề không được lặp lại nhãn của tab đang chọn.
    expect(fixture.nativeElement.querySelector('.auth-title')?.textContent).toContain(
      'Sign in to keep practising',
    );
    expect(
      fixture.nativeElement.querySelector('.auth-segmented .is-active')?.textContent,
    ).toContain('Sign in');
    expect(
      fixture.nativeElement.querySelector('input[type="email"]')?.getAttribute('autocomplete'),
    ).toBe('email');
  });

  it('avoids duplicating the tab label in the register heading and uses a low-commitment CTA', async () => {
    const { fixture, component } = await setup();
    component.setMode('register');
    fixture.detectChanges();
    // Tab đã nói "Create account" — heading phải là giá trị proposition, không lặp lại.
    expect(fixture.nativeElement.querySelector('.auth-title')?.textContent).toContain(
      'Start practicing',
    );
    const submitLabel = fixture.nativeElement.querySelector(
      'button[type="submit"] .p-button-label',
    )?.textContent;
    expect(submitLabel).toContain('Continue');
  });
});
