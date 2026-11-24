import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NgSelectComponent, NgOptionComponent } from '@ng-select/ng-select';
import { DropdownDefaultsDirective } from '../../../shared/directives/dropdown-defaults';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { TranslocoDirective } from '@jsverse/transloco';
import { HomeSidebarComponent } from '../../home/components/home-sidebar/home-sidebar';
import { LanguageSwitcherComponent } from '../../../shared/components/language-switcher/language-switcher';
import { StrokeIcon } from '../../../shared/components/stroke-icon/stroke-icon';
import { SpeakingApi } from '../speaking.api';
import { SpeakingOptions, SpeakingScenario } from '../speaking.models';

@Component({
  selector: 'app-speaking-detail-page',
  standalone: true,
  imports: [
    FormsModule,
    NgSelectComponent,
    NgOptionComponent,
    DropdownDefaultsDirective,
    HomeSidebarComponent,
    LanguageSwitcherComponent,
    StrokeIcon,
    RouterLink,
    TranslocoDirective,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './speaking-detail-page.html',
})
export class SpeakingDetailPage {
  private readonly api = inject(SpeakingApi);
  private readonly router = inject(Router);
  private readonly destroy = inject(DestroyRef);
  readonly busy = signal(false);
  private request?: {
    key: string;
    scenarioId: string;
    supportMode: string;
    durationSeconds: number;
    ageConfirmed: boolean;
  };
  readonly drawer = signal(false);
  readonly item = signal<SpeakingScenario | null>(null);
  readonly duration = signal(300);
  readonly support = signal('MINIMAL');
  readonly adult = signal(false);
  readonly consent = signal(false);
  readonly error = signal('');
  readonly options = signal<SpeakingOptions | null>(null);
  constructor() {
    this.api
      .options()
      .pipe(takeUntilDestroyed(this.destroy))
      .subscribe({ next: (value) => this.options.set(value), error: () => this.error.set('load') });
    this.api
      .scenario(inject(ActivatedRoute).snapshot.paramMap.get('id') ?? '')
      .pipe(takeUntilDestroyed(this.destroy))
      .subscribe({
        next: (value) => this.item.set(value),
        error: () => this.error.set('load'),
      });
  }
  create() {
    const item = this.item();
    if (!this.options()?.newSessionsEnabled) {
      this.error.set('sessionsDisabled');
      return;
    }
    if (!item || this.busy()) return;
    if (!this.adult() || !this.consent()) {
      this.error.set('consentError');
      return;
    }
    this.request ??= {
      key: crypto.randomUUID(),
      scenarioId: item.id,
      supportMode: this.support(),
      durationSeconds: this.duration(),
      ageConfirmed: true,
    };
    this.busy.set(true);
    this.api
      .create(this.request, this.request.key)
      .pipe(takeUntilDestroyed(this.destroy))
      .subscribe({
        next: (session) => {
          this.busy.set(false);
          void this.router.navigate(['/home/speaking/sessions', session.id]);
        },
        error: () => {
          this.busy.set(false);
          this.error.set('create');
        },
      });
  }
}
