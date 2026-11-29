import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  OnInit,
  inject,
  input,
  signal,
} from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { DropdownDefaultsDirective } from '../../../shared/directives/dropdown-defaults';
import { FormsModule } from '@angular/forms';
import { TranslocoDirective } from '@jsverse/transloco';
import { NgSelectComponent } from '@ng-select/ng-select';
import { API_CONFIG } from '../../../core/config/api.config';

@Component({
  selector: 'app-content-topic-filter',
  standalone: true,
  imports: [DropdownDefaultsDirective, FormsModule, TranslocoDirective, NgSelectComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div *transloco="let t" class="grid min-w-0" [class]="compactLabel() ? 'gap-1.5' : 'gap-2'">
      <label
        for="content-topic-filter"
        [class]="
          compactLabel()
            ? 'text-xs font-semibold text-[var(--color-on-surface)]'
            : 'text-sm font-medium text-[var(--color-on-surface)]'
        "
        >{{ t('adminTopics.title') }}</label
      >
      <ng-select
        labelForId="content-topic-filter"
        [items]="topics()"
        bindLabel="name"
        bindValue="id"
        [ngModel]="selected()"
        (ngModelChange)="choose($event)"
        [loading]="loading()"
        [placeholder]="t('adminTopics.allTopics')"
        [clearable]="true"
        [searchable]="true"
      />
      @if (failed()) {
        <div class="flex flex-wrap items-center gap-2">
          <p class="text-xs text-[var(--color-on-surface-muted)]" role="status">
            {{ t('adminTopics.filterUnavailable') }}
          </p>
          <button type="button" class="btn-secondary btn-secondary-compact" (click)="retry()">
            {{ t('common.retry') }}
          </button>
        </div>
      }
    </div>
  `,
})
export class ContentTopicFilter implements OnInit {
  private readonly http = inject(HttpClient);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroy = inject(DestroyRef);
  readonly source = input<'vocabulary' | 'dictation' | 'shadowing'>('vocabulary');
  readonly compactLabel = input(false);
  readonly topics = signal<{ id: number; name: string }[]>([]);
  readonly selected = signal<number | null>(null);
  readonly loading = signal(true);
  readonly failed = signal(false);
  constructor() {
    this.route.queryParamMap
      .pipe(takeUntilDestroyed(this.destroy))
      .subscribe((params) => this.selected.set(parseTopicId(params.get('topic'))));
  }
  ngOnInit() {
    this.load(0);
  }
  retry() {
    if (this.loading()) return;
    this.topics.set([]);
    this.failed.set(false);
    this.loading.set(true);
    this.load(0);
  }
  private load(page: number) {
    this.http
      .get<{ data: { items: { id: number; name: string }[]; hasNext: boolean } }>(
        `${API_CONFIG.baseUrl}/${this.source() === 'dictation' ? 'dictation-lessons' : this.source() === 'shadowing' ? 'shadowing' : 'vocabulary'}/topics`,
        { params: { page, size: 50 } },
      )
      .pipe(takeUntilDestroyed(this.destroy))
      .subscribe({
        next: (r) => {
          this.topics.update((topics) => [...topics, ...r.data.items]);
          if (r.data.hasNext) this.load(page + 1);
          else this.loading.set(false);
        },
        error: () => {
          this.loading.set(false);
          this.failed.set(true);
        },
      });
  }
  choose(id: number | null) {
    this.selected.set(id);
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { topic: id, page: 0 },
      queryParamsHandling: 'merge',
    });
  }
}
export function parseTopicId(value: string | null): number | null {
  if (!value || !/^\d+$/.test(value)) return null;
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}
