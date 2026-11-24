import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslocoDirective } from '@jsverse/transloco';
import { HomeSidebarComponent } from '../../home/components/home-sidebar/home-sidebar';
import { LanguageSwitcherComponent } from '../../../shared/components/language-switcher/language-switcher';
import { StrokeIcon } from '../../../shared/components/stroke-icon/stroke-icon';
import { SpeakingApi } from '../speaking.api';
import { SpeakingOptions, SpeakingScenario, SpeakingSession } from '../speaking.models';

@Component({
  selector: 'app-speaking-library-page',
  standalone: true,
  imports: [
    HomeSidebarComponent,
    LanguageSwitcherComponent,
    StrokeIcon,
    RouterLink,
    TranslocoDirective,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './speaking-library-page.html',
})
export class SpeakingLibraryPage {
  private readonly api = inject(SpeakingApi);
  readonly drawer = signal(false);
  readonly options = signal<SpeakingOptions | null>(null);
  readonly scenarios = signal<SpeakingScenario[]>([]);
  readonly openSession = signal<SpeakingSession | null>(null);
  readonly error = signal(false);
  constructor() {
    this.api
      .options()
      .subscribe({ next: (value) => this.options.set(value), error: () => this.error.set(true) });
    this.api
      .scenarios()
      .subscribe({ next: (value) => this.scenarios.set(value), error: () => this.error.set(true) });
    this.api.history().subscribe({
      next: (value) =>
        this.openSession.set(
          value.items.find((item) => ['READY', 'IN_PROGRESS', 'FINISHING'].includes(item.status)) ??
            null,
        ),
    });
  }
}
