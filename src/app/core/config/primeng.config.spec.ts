import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ButtonModule } from 'primeng/button';
import { InputTextModule } from 'primeng/inputtext';
import { PrimeNG } from 'primeng/config';
import { provideTnEnglishPrimeNG, tnEnglishPrimeNGOptions, tnEnglishThemeTokens } from './primeng.config';

// Test-only labels; production UI strings must come from Transloco.
@Component({
  standalone: true,
  imports: [ButtonModule, InputTextModule],
  template: `
    <p-button label="Smoke test" />
    <input pInputText aria-label="Smoke test field" />
  `,
})
class PrimeNGSmokeTestComponent {}

describe('TN English PrimeNG configuration', () => {
  it('registers PrimeNG and renders standalone controls', async () => {
    await TestBed.configureTestingModule({
      imports: [PrimeNGSmokeTestComponent],
      providers: [provideTnEnglishPrimeNG()],
    }).compileComponents();

    const fixture = TestBed.createComponent(PrimeNGSmokeTestComponent);
    fixture.detectChanges();

    expect(TestBed.inject(PrimeNG).ripple()).toBe(false);
    expect(fixture.nativeElement.querySelector('button.p-button')?.textContent).toContain('Smoke test');
    expect(fixture.nativeElement.querySelector('input.p-inputtext')).toBeTruthy();
  });

  it('keeps light mode and the Tailwind cascade order explicit', () => {
    expect(tnEnglishPrimeNGOptions.theme.options.darkModeSelector).toBe(false);
    expect(tnEnglishPrimeNGOptions.theme.options.cssLayer).toEqual({
      name: 'primeng',
      order: 'theme, base, primeng, components, utilities',
    });
  });

  it('uses project tokens for branding and form surfaces', () => {
    expect(tnEnglishThemeTokens.semantic.primary[500]).toBe('var(--color-brand-500)');
    expect(tnEnglishThemeTokens.semantic.colorScheme.light.primary.hoverColor).toBe('{primary.600}');
    expect(tnEnglishThemeTokens.semantic.colorScheme.light.formField.background).toBe(
      'var(--color-surface-bright)',
    );
    expect(tnEnglishThemeTokens.semantic.formField.focusRing.width).toBe('0');
  });
});
