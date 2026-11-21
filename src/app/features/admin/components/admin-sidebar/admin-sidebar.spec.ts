import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideTransloco, TranslocoLoader } from '@jsverse/transloco';
import { of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { AdminSidebarComponent } from './admin-sidebar';
import { UserService } from '../../../user/services/user-service';
import { AuthService } from '../../../../core/services/auth.service';

class Loader implements TranslocoLoader { getTranslation() { return of({}); } }
@Component({ standalone: true, imports: [AdminSidebarComponent], template: '<button id="opener" (click)="open.set(true)">Menu</button><app-admin-sidebar [mobileOpen]="open()" (closeMobile)="open.set(false)" />' })
class Host { readonly open = signal(false); }

describe('Admin navigation keyboard behavior', () => {
  it('closes an open drawer on Escape and restores the opener without logging out', async () => {
    const logout = vi.fn();
    await TestBed.configureTestingModule({ imports: [Host], providers: [provideRouter([]),
      { provide: UserService, useValue: { getMe: () => of({ data: { userName: 'Admin' } }) } },
      { provide: AuthService, useValue: { logout } },
      provideTransloco({ config: { availableLangs: ['en'], defaultLang: 'en', prodMode: true }, loader: Loader }),
    ] }).compileComponents();
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges(); await fixture.whenStable(); fixture.detectChanges();
    const opener = fixture.nativeElement.querySelector('#opener') as HTMLButtonElement;
    opener.focus(); opener.click(); fixture.detectChanges(); await fixture.whenStable();
    expect(fixture.componentInstance.open()).toBe(true);
    const focus = vi.spyOn(opener, 'focus');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    fixture.detectChanges(); await fixture.whenStable();
    expect(fixture.componentInstance.open()).toBe(false);
    expect(focus).toHaveBeenCalled();
    expect(fixture.nativeElement.querySelector('aside').classList.contains('invisible')).toBe(true);
    expect(logout).not.toHaveBeenCalled();
  });
});
