import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { TranslocoDirective } from '@jsverse/transloco';
import { NgSelectComponent, NgOptionComponent } from '@ng-select/ng-select';
import { DropdownDefaultsDirective } from '../../../../shared/directives/dropdown-defaults';
import { StrokeIcon } from '../../../../shared/components/stroke-icon/stroke-icon';
import { ReadingApi } from '../../../reading/api/reading.api';
import { Lesson, ReadingPage } from '../../../reading/api/reading.models';
import { registerReadingTranslations } from '../../../reading/reading.i18n';

@Component({
  selector: 'app-admin-reading-list',
  standalone: true,
  imports: [
    FormsModule,
    StrokeIcon,
    RouterLink,
    TranslocoDirective,
    NgSelectComponent,
    NgOptionComponent,
    DropdownDefaultsDirective,
  ],
  templateUrl: './admin-reading-list.html',
  styleUrl: '../../styles/admin-shells.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AdminReadingList {
  readonly i18n = registerReadingTranslations();
  private readonly api = inject(ReadingApi);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  readonly page = signal<ReadingPage<Lesson> | null>(null);
  readonly loading = signal(true);
  readonly error = signal(false);
  q = '';
  level: string | null = null;
  status: string | null = null;
  index = 0;
  private generation = 0;
  constructor() {
    this.route.queryParamMap.pipe(takeUntilDestroyed()).subscribe((p) => {
      this.q = p.get('q') ?? '';
      this.level = p.get('level');
      this.status = p.get('status');
      this.index = Math.max(0, Number(p.get('page')) || 0);
      this.load();
    });
  }
  load() {
    const gen = ++this.generation;
    this.loading.set(true);
    this.error.set(false);
    this.api
      .lessons(
        { q: this.q, level: this.level, status: this.status, page: this.index, size: 20 },
        true,
      )
      .subscribe({
        next: (p) => {
          if (gen === this.generation) {
            this.page.set(p);
            this.loading.set(false);
          }
        },
        error: () => {
          if (gen === this.generation) {
            this.error.set(true);
            this.loading.set(false);
          }
        },
      });
  }
  navigate(page = 0) {
    return this.router.navigate([], {
      relativeTo: this.route,
      queryParams: {
        q: this.q || null,
        level: this.level,
        status: this.status,
        page: page || null,
      },
      queryParamsHandling: 'merge',
    });
  }
  state(l: Lesson) {
    return l.lifecycle === 'PUBLISHED'
      ? 'published'
      : l.lifecycle === 'ARCHIVED'
        ? 'archived'
        : 'draft';
  }
}
