import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslocoDirective } from '@jsverse/transloco';
import { SpeakingApi } from '../speaking.api';
import { SpeakingSession } from '../speaking.models';

@Component({
  selector: 'app-speaking-history-page', standalone: true, imports: [RouterLink, TranslocoDirective],
  changeDetection: ChangeDetectionStrategy.OnPush, templateUrl: './speaking-history-page.html',
})
export class SpeakingHistoryPage {
  private readonly api = inject(SpeakingApi);
  readonly items = signal<SpeakingSession[]>([]);
  readonly page = signal(0);
  readonly total = signal(0);
  readonly error = signal(false);
  constructor() { this.load(0); }
  load(page: number) {
    this.api.history(page).subscribe({
      next: (value) => { this.page.set(page); this.total.set(value.total); this.items.set(value.items); this.error.set(false); },
      error: () => this.error.set(true),
    });
  }
  remove(id: string) { this.api.remove(id).subscribe(() => this.load(this.page())); }
}
