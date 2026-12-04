import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { provideTransloco, TranslocoLoader } from '@jsverse/transloco';
import { of, Subject, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { ChangePasswordForm } from './change-password-form';
import { AuthService } from '../../../../core/services/auth.service';
import { UserService } from '../../services/user-service';

class Loader implements TranslocoLoader {
  getTranslation() {
    return of({
      profile: {
        cancel: 'Cancel',
        password: {
          securityTitle: 'Account security',
          title: 'Change password',
          label: 'Sign-in password',
          submit: 'Save new password',
          success: 'Password updated',
          required: 'Required',
          mismatch: 'Passwords do not match',
          wrongCurrent: 'Incorrect current password',
        },
      },
    });
  }
}

async function setup() {
  const authenticated = signal(true);
  const users = { changePassword: vi.fn(() => of({})) };
  await TestBed.configureTestingModule({
    imports: [ChangePasswordForm],
    providers: [
      { provide: AuthService, useValue: { isAuthenticated: authenticated } },
      { provide: UserService, useValue: users },
      provideTransloco({
        config: { availableLangs: ['en'], defaultLang: 'en', prodMode: true },
        loader: Loader,
      }),
    ],
  }).compileComponents();
  const fixture = TestBed.createComponent(ChangePasswordForm);
  fixture.detectChanges();
  await fixture.whenStable();
  const component = fixture.componentInstance;
  const dialog = fixture.nativeElement.querySelector('dialog') as HTMLDialogElement;
  // JSDOM does not model the browser top layer or native focus trapping.
  const showModal = vi.fn(() => dialog.setAttribute('open', ''));
  const close = vi.fn(() => dialog.removeAttribute('open'));
  Object.defineProperties(dialog, {
    showModal: { value: showModal, configurable: true },
    close: { value: close, configurable: true },
  });
  const open = async () => {
    component.open();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  };
  const fill = () => {
    component.update('currentPassword', 'Existing123!');
    component.update('newPassword', 'Different456!');
    component.update('confirmPassword', 'Different456!');
    fixture.detectChanges();
  };
  return { fixture, component, authenticated, users, open, fill, dialog, showModal, close };
}

describe('Account security modal', () => {
  it('starts closed without password inputs and opens an accessible modal form', async () => {
    const { fixture, component, open, dialog, showModal } = await setup();
    const root: HTMLElement = fixture.nativeElement;
    expect(root.querySelector('input')).toBeNull();
    const trigger = root.querySelector<HTMLButtonElement>('[aria-controls="password-panel"]')!;
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    const expanded = vi.spyOn(component.expandedChange, 'emit');
    await open();
    expect(root.querySelectorAll('input')).toHaveLength(3);
    expect(trigger.getAttribute('aria-haspopup')).toBe('dialog');
    expect(dialog.getAttribute('aria-labelledby')).toBe('password-dialog-title');
    expect(dialog.open).toBe(true);
    expect(showModal).toHaveBeenCalledOnce();
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    expect(expanded).toHaveBeenCalledWith(true);
    expect(root.querySelector('#password-currentPassword')?.getAttribute('autocomplete')).toBe(
      'current-password',
    );
    expect(root.querySelector('#password-newPassword')?.getAttribute('autocomplete')).toBe(
      'new-password',
    );
  });

  it('erases credentials, visibility and errors on cancel, including detached input values', async () => {
    const { fixture, component, open, fill, users } = await setup();
    await open();
    fill();
    component.toggleVisibility('newPassword');
    fixture.detectChanges();
    const input = fixture.nativeElement.querySelector('#password-newPassword') as HTMLInputElement;
    expect(input.type).toBe('text');
    component.error.set('profile.password.saveError');
    component.cancel();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(input.value).toBe('');
    expect(input.type).toBe('password');
    expect(component.expanded()).toBe(false);
    expect(component.error()).toBeNull();
    expect(component.draft()).toEqual({
      currentPassword: '',
      newPassword: '',
      confirmPassword: '',
    });
    expect(fixture.nativeElement.querySelector('input')).toBeNull();
    expect(users.changePassword).not.toHaveBeenCalled();
    await open();
    expect(fixture.nativeElement.querySelector('#password-newPassword').value).toBe('');
  });

  it('handles Escape as cancel and prevents native closing while saving', async () => {
    const { fixture, component, open, fill, users, dialog } = await setup();
    await open();
    fill();
    const escape = new Event('cancel', { cancelable: true });
    dialog.dispatchEvent(escape);
    fixture.detectChanges();
    expect(escape.defaultPrevented).toBe(true);
    expect(component.expanded()).toBe(false);
    expect(dialog.open).toBe(false);
    expect(component.draft().newPassword).toBe('');
    await open();
    fill();
    const pending = new Subject<object>();
    users.changePassword.mockReturnValue(pending);
    component.submit();
    const pendingEscape = new Event('cancel', { cancelable: true });
    dialog.dispatchEvent(pendingEscape);
    expect(pendingEscape.defaultPrevented).toBe(true);
    expect(dialog.open).toBe(true);
    expect(component.expanded()).toBe(true);
    pending.next({});
    pending.complete();
    fixture.detectChanges();
    expect(dialog.open).toBe(false);
  });

  it('blocks invalid submissions and keeps the form open for correction', async () => {
    const { fixture, component, users, open, fill } = await setup();
    component.submit();
    expect(users.changePassword).not.toHaveBeenCalled();
    await open();
    component.submit();
    fixture.detectChanges();
    expect(component.submitted()).toBe(true);
    expect(fixture.nativeElement.querySelectorAll('[aria-invalid="true"]')).toHaveLength(3);
    fill();
    component.update('confirmPassword', 'Mismatch123!');
    component.submit();
    expect(component.fieldError('confirmPassword')).toBe('profile.password.mismatch');
    expect(users.changePassword).not.toHaveBeenCalled();
    expect(component.expanded()).toBe(true);
  });

  it('sends only current and new password, then collapses with persistent success feedback', async () => {
    const { fixture, component, users, open, fill } = await setup();
    await open();
    fill();
    component.submit();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(users.changePassword).toHaveBeenCalledExactlyOnceWith({
      currentPassword: 'Existing123!',
      newPassword: 'Different456!',
    });
    expect(component.expanded()).toBe(false);
    expect(component.saving()).toBe(false);
    expect(fixture.nativeElement.querySelector('input')).toBeNull();
    expect(fixture.nativeElement.querySelector('[role="status"]').textContent).toContain(
      'Password updated',
    );
    expect(component.draft().newPassword).toBe('');
  });

  it('disables disclosure during profile editing without sending requests', async () => {
    const { fixture, component, users, open } = await setup();
    fixture.componentRef.setInput('profileEditing', true);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[aria-controls="password-panel"]').disabled).toBe(
      true,
    );
    await open();
    expect(component.expanded()).toBe(false);
    expect(users.changePassword).not.toHaveBeenCalled();
  });

  it('prevents cancel and duplicate saves while a request is pending', async () => {
    const { fixture, component, users, open, fill } = await setup();
    const pending = new Subject<object>();
    users.changePassword.mockReturnValue(pending);
    await open();
    fill();
    component.submit();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('fieldset').disabled).toBe(true);
    component.cancel();
    component.submit();
    expect(component.expanded()).toBe(true);
    expect(users.changePassword).toHaveBeenCalledTimes(1);
    pending.next({});
    pending.complete();
    fixture.detectChanges();
    expect(component.expanded()).toBe(false);
  });

  it('keeps the form available after a network failure so the user can retry', async () => {
    const { fixture, component, users, open, fill } = await setup();
    users.changePassword.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 0 })));
    await open();
    fill();
    component.submit();
    fixture.detectChanges();
    expect(component.expanded()).toBe(true);
    expect(component.saving()).toBe(false);
    expect(component.error()).toBe('profile.password.networkError');
    expect(fixture.nativeElement.querySelector('[role="alert"]')).not.toBeNull();
  });

  it('erases detached input values when the component is destroyed', async () => {
    const { fixture, component, open, fill } = await setup();
    await open();
    fill();
    component.toggleVisibility('newPassword');
    fixture.detectChanges();
    const input = fixture.nativeElement.querySelector('#password-newPassword') as HTMLInputElement;
    fixture.destroy();
    await Promise.resolve();
    expect(input.value).toBe('');
    expect(input.type).toBe('password');
  });

  it('clears credentials immediately for an expired-session response', async () => {
    const { fixture, component, users, open, fill } = await setup();
    users.changePassword.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 401 })));
    await open();
    fill();
    component.submit();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(component.error()).toBe('profile.password.sessionExpired');
    expect(component.draft().currentPassword).toBe('');
    expect(fixture.nativeElement.querySelector('#password-currentPassword').value).toBe('');
  });

  it('preserves inline recovery on wrong current password and clears credentials on session expiry', async () => {
    const { fixture, component, users, authenticated, open, fill } = await setup();
    users.changePassword.mockReturnValue(
      throwError(() => new HttpErrorResponse({ status: 400, error: { code: 1008 } })),
    );
    await open();
    fill();
    component.submit();
    fixture.detectChanges();
    expect(component.expanded()).toBe(true);
    expect(component.fieldError('currentPassword')).toBe('profile.password.wrongCurrent');
    authenticated.set(false);
    fixture.detectChanges();
    expect(component.expanded()).toBe(false);
    expect(component.draft().currentPassword).toBe('');
    expect(fixture.nativeElement.querySelector('input')).toBeNull();
  });
});
