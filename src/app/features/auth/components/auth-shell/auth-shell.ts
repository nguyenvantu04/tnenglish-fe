import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslocoDirective } from '@jsverse/transloco';
import { BrandLogoComponent } from '../../../../shared/components/brand-logo/brand-logo';
import { LanguageSwitcherComponent } from '../../../../shared/components/language-switcher/language-switcher';

@Component({
  selector: 'app-auth-shell',
  standalone: true,
  imports: [RouterLink, TranslocoDirective, BrandLogoComponent, LanguageSwitcherComponent],
  templateUrl: './auth-shell.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AuthShellComponent {}
