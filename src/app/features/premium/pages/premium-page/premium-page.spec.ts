import { Component, input, output } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideTransloco, TranslocoLoader } from '@jsverse/transloco';
import { of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { HomeSidebarComponent } from '../../../home/components/home-sidebar/home-sidebar';
import { UserService } from '../../../user/services/user-service';
import { ToastService } from '../../../../shared/services/toast.service';
import { PremiumService } from '../../services/premium.service';
import { PremiumPageComponent } from './premium-page';

class Loader implements TranslocoLoader {
  getTranslation() { return of({}); }
}
@Component({ selector: 'app-home-sidebar', standalone: true, template: '' })
class SidebarStub {
  readonly mobileOpen = input(false);
  readonly closeMobile = output<void>();
}

async function render() {
  const register = vi.fn();
  await TestBed.configureTestingModule({
    imports: [PremiumPageComponent],
    providers: [
      { provide: UserService, useValue: { getMe: () => of({ data: { premiumActive: false } }) } },
      { provide: PremiumService, useValue: { register } },
      { provide: ToastService, useValue: { error: vi.fn() } },
      provideTransloco({ config: { availableLangs: ['en'], defaultLang: 'en', prodMode: true }, loader: Loader }),
    ],
  }).overrideComponent(PremiumPageComponent, { remove: { imports: [HomeSidebarComponent] }, add: { imports: [SidebarStub] } }).compileComponents();
  const fixture = TestBed.createComponent(PremiumPageComponent);
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
  return { fixture, component: fixture.componentInstance, register };
}

describe('Premium package choice', () => {
  it('exposes native button semantics and selection without starting checkout', async () => {
    const { fixture, component, register } = await render();
    const choices = [...fixture.nativeElement.querySelectorAll('button[aria-pressed]')] as HTMLButtonElement[];
    expect(choices).toHaveLength(3);
    expect(choices.map((button) => button.type)).toEqual(['button', 'button', 'button']);
    expect(choices.map((button) => button.getAttribute('aria-pressed'))).toEqual(['false', 'true', 'false']);
    choices[0].click();
    fixture.detectChanges();
    expect(component.selectedPackage()).toBe('ONE_MONTH');
    expect(choices.map((button) => button.getAttribute('aria-pressed'))).toEqual(['true', 'false', 'false']);
    expect(register).not.toHaveBeenCalled();
  });

  it('disables every package while payment is pending and preserves the original choice', async () => {
    const { fixture, component, register } = await render();
    component.submittingPackage.set('THREE_MONTHS');
    fixture.detectChanges();
    const choices = [...fixture.nativeElement.querySelectorAll('button[aria-pressed]')] as HTMLButtonElement[];
    expect(choices.every((button) => button.disabled)).toBe(true);
    choices[0].click();
    component.selectPackage('ONE_YEAR');
    expect(component.selectedPackage()).toBe('THREE_MONTHS');
    expect(register).not.toHaveBeenCalled();
  });
});
