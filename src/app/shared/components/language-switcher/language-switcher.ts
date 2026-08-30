import { ChangeDetectionStrategy, Component, inject, signal, OnInit, PLATFORM_ID } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { TranslocoService } from '@jsverse/transloco';

@Component({
  selector: 'app-language-switcher',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './language-switcher.html',
  styleUrl: './language-switcher.css',
})
export class LanguageSwitcherComponent implements OnInit {
  private transloco = inject(TranslocoService);
  private platformId = inject(PLATFORM_ID);
  currentLang = signal(this.transloco.getActiveLang());

  ngOnInit() {
    this.transloco.langChanges$.subscribe((lang) => {
      this.currentLang.set(lang);
    });
  }

  toggleLanguage() {
    const next = this.currentLang() === 'vi' ? 'en' : 'vi';
    this.transloco.setActiveLang(next);
    if (isPlatformBrowser(this.platformId)) {
      localStorage.setItem('preferredLang', next);
    }
  }
}
