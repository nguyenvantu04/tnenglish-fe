import { LearnerHeader } from '../../../shared/components/learner-header/learner-header';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { StrokeIcon } from '../../../shared/components/stroke-icon/stroke-icon';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { TranslocoDirective } from '@jsverse/transloco';
import { NgSelectComponent, NgOptionComponent } from '@ng-select/ng-select';
import { DropdownDefaultsDirective } from '../../../shared/directives/dropdown-defaults';
import { PaginationComponent } from '../../../shared/components/pagination/pagination';
import { ReadingApi } from '../api/reading.api';
import { HistoryItem, ReadingPage } from '../api/reading.models';
import { registerReadingTranslations } from '../reading.i18n';

@Component({
  selector: 'app-reading-history-page',
  standalone: true,
  imports: [
    LearnerHeader,
    DatePipe,
    StrokeIcon,
    FormsModule,
    RouterLink,
    TranslocoDirective,
    NgSelectComponent,
    NgOptionComponent,
    DropdownDefaultsDirective,
    PaginationComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: ` <main *transloco="let t" class="learner-page">
    <app-learner-header class="mb-8">
      <a
        learnerBack
        routerLink="/home/reading"
        class="inline-flex items-center gap-2 text-sm text-[var(--color-brand-600)]"
        ><app-stroke-icon name="arrow-left" iconClass="h-4 w-4" />{{ t('reading.library') }}</a
      >
      <h1 learnerTitle class="mt-2 font-display text-2xl font-semibold sm:text-3xl">
        {{ t('reading.history') }}
      </h1>
    </app-learner-header>
    <div class="mb-8 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <div>
        <label for="history-status" class="mb-2 block text-sm font-medium">{{
          t('reading.state')
        }}</label
        ><ng-select
          labelForId="history-status"
          [(ngModel)]="status"
          (ngModelChange)="navigate(0)"
          [placeholder]="t('reading.all')"
          [searchable]="false"
        >
          @for (s of statuses; track s.value) {
            <ng-option [value]="s.value">{{ t('reading.' + s.label) }}</ng-option>
          }
        </ng-select>
      </div>
      <div>
        <label for="history-level" class="mb-2 block text-sm font-medium">{{
          t('reading.level')
        }}</label
        ><ng-select
          labelForId="history-level"
          [(ngModel)]="level"
          (ngModelChange)="navigate(0)"
          [placeholder]="t('reading.all')"
          [searchable]="false"
        >
          @for (value of ['A1', 'A2', 'B1', 'B2']; track value) {
            <ng-option [value]="value">{{ value }}</ng-option>
          }
        </ng-select>
      </div>
      <div>
        <label for="history-from" class="mb-2 block text-sm font-medium">{{
          t('reading.dateFrom')
        }}</label
        ><input
          id="history-from"
          type="date"
          class="field-control w-full px-3 py-2"
          [(ngModel)]="from"
          (ngModelChange)="navigate(0)"
        />
      </div>
      <div>
        <label for="history-to" class="mb-2 block text-sm font-medium">{{
          t('reading.dateTo')
        }}</label
        ><input
          id="history-to"
          type="date"
          class="field-control w-full px-3 py-2"
          [(ngModel)]="to"
          (ngModelChange)="navigate(0)"
        />
      </div>
    </div>
    @if (loading()) {
      <div class="skeleton h-64 w-full" aria-busy="true"></div>
    } @else if (error()) {
      <div class="banner-error" role="alert">
        {{ t('reading.error')
        }}<button type="button" class="btn-secondary ml-3" (click)="load()">
          {{ t('reading.retry') }}
        </button>
      </div>
    } @else if (page(); as p) {
      @if (!p.items.length) {
        <p class="py-12 text-center text-[var(--color-on-surface-muted)]">
          {{ t('reading.historyEmpty') }}
        </p>
      }
      <div class="divide-y divide-[var(--hairline)]">
        @for (item of p.items; track item.id) {
          <article class="flex flex-wrap items-center justify-between gap-4 py-6">
            <div class="min-w-0">
              <h2 class="font-display text-lg font-medium" lang="en">
                {{ item.title || t('reading.blocked') }}
              </h2>
              <p class="mt-2 text-xs text-[var(--color-on-surface-muted)] tabular-nums">
                {{ item.level }} · {{ t('reading.version') }} {{ item.versionNumber }} ·
                {{ item.updatedAt | date: 'dd/MM/yyyy HH:mm' : '+0700' }}
              </p>
              <p class="mt-2 text-sm tabular-nums">
                {{ t('reading.' + statusLabel(item.status)) }}
                @if (item.percentage !== null) {
                  · {{ item.correct }}/{{ item.total }} ({{ item.percentage }}%)
                }
              </p>
            </div>
            @if (!item.blocked && (item.status === 'SUBMITTED' || item.status === 'IN_PROGRESS')) {
              <a
                class="btn-secondary"
                [routerLink]="
                  item.status === 'SUBMITTED'
                    ? ['/home/reading/attempts', item.id, 'result']
                    : ['/home/reading/attempts', item.id]
                "
                >{{ t(item.status === 'SUBMITTED' ? 'reading.openResult' : 'reading.continue') }}</a
              >
            }
          </article>
        }
      </div>
      <app-pagination
        class="mt-8 block"
        [currentPage]="p.page"
        [totalPages]="p.totalPages"
        [totalElements]="p.totalElements"
        [pageSize]="pageSize()"
        [pageSizeOptions]="pageSizeOptions"
        [showPageSize]="true"
        [loading]="loading()"
        (pageChange)="navigate($event)"
        (pageSizeChange)="setPageSize($event)"
      />
    }
  </main>`,
})
export class ReadingHistoryPage {
  readonly i18n = registerReadingTranslations();
  private readonly api = inject(ReadingApi);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  readonly page = signal<ReadingPage<HistoryItem> | null>(null);
  readonly error = signal(false);
  readonly loading = signal(true);
  readonly pageSize = signal(20);
  readonly pageSizeOptions = [10, 20, 50] as const;
  status: string | null = null;
  level: string | null = null;
  from = '';
  to = '';
  index = 0;
  private generation = 0;
  readonly statuses = [
    { value: 'IN_PROGRESS', label: 'inProgress' },
    { value: 'SUBMITTED', label: 'completed' },
    { value: 'ABANDONED', label: 'abandoned' },
    { value: 'CANCELLED', label: 'cancelled' },
  ];
  constructor() {
    this.route.queryParamMap.pipe(takeUntilDestroyed()).subscribe((p) => {
      this.status = p.get('status');
      this.level = p.get('level');
      this.from = p.get('from') ?? '';
      this.to = p.get('to') ?? '';
      this.index = Math.max(0, Number(p.get('page')) || 0);
      const rawSize = Number(p.get('size'));
      this.pageSize.set([10, 20, 50].includes(rawSize) ? rawSize : 20);
      this.load();
    });
  }
  load() {
    const generation = ++this.generation;
    this.loading.set(true);
    this.error.set(false);
    this.api
      .history({
        status: this.status,
        level: this.level,
        from: this.from,
        to: this.to,
        page: this.index,
        size: this.pageSize(),
      })
      .subscribe({
        next: (p) => {
          if (generation === this.generation) {
            this.page.set(p);
            this.loading.set(false);
          }
        },
        error: () => {
          if (generation === this.generation) {
            this.error.set(true);
            this.loading.set(false);
          }
        },
      });
  }
  navigate(page: number) {
    return this.router.navigate([], {
      relativeTo: this.route,
      queryParams: {
        status: this.status,
        level: this.level,
        from: this.from || null,
        to: this.to || null,
        page: page || null,
        size: this.pageSize() === 20 ? null : this.pageSize(),
      },
      queryParamsHandling: 'merge',
    });
  }
  setPageSize(size: number) {
    this.pageSize.set(size);
    return this.router.navigate([], {
      relativeTo: this.route,
      queryParams: {
        page: null,
        size: size === 20 ? null : size,
      },
      queryParamsHandling: 'merge',
    });
  }
  statusLabel(status: string) {
    return this.statuses.find((s) => s.value === status)?.label ?? 'cancelled';
  }
}
