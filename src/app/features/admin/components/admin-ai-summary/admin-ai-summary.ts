import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  effect,
  inject,
  input,
  signal,
} from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { TranslocoDirective } from '@jsverse/transloco';
import { API_CONFIG } from '../../../../core/config/api.config';
import { StrokeIcon } from '../../../../shared/components/stroke-icon/stroke-icon';

export interface AiSummaryRow {
  task: string;
  source?: string;
  configured?: boolean;
  model?: string;
  region?: string;
  /** Undefined on older services; never infer a runtime version from a saved binding. */
  connectionId?: string;
}
interface SummaryConnection {
  id: string;
  name: string;
  model: string;
  region?: string;
}
interface SummaryRegistry {
  connections: SummaryConnection[];
  bindings: { task: string; connectionId: string | null }[];
}

@Component({
  selector: 'app-admin-ai-summary',
  standalone: true,
  imports: [RouterLink, TranslocoDirective, StrokeIcon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block min-w-0' },
  template: `
    <section
      class="min-w-0 rounded-2xl border border-[var(--hairline-strong)] bg-[var(--color-surface-bright)] text-[var(--color-on-surface)]"
      *transloco="let t"
      aria-labelledby="module-ai-heading"
      [attr.aria-busy]="loading()"
    >
      <header class="space-y-2 p-4 sm:p-6">
        <h2 id="module-ai-heading" class="font-display text-lg font-semibold">
          {{ t('adminAi.summary.title') }}
        </h2>
        <p class="text-sm text-[var(--color-on-surface-muted)]">{{ t('adminAi.summary.hint') }}</p>
      </header>
      <ul class="divide-y divide-[var(--hairline-strong)] border-t border-[var(--hairline-strong)]">
        @for (row of rows(); track row.task) {
          <li
            class="flex min-w-0 flex-col gap-4 p-4 sm:flex-row sm:items-start sm:justify-between sm:p-6"
          >
            <div class="min-w-0 space-y-2">
              <h3 class="text-sm font-semibold">{{ t('adminAi.tasks.' + row.task) }}</h3>
              <p class="break-words text-sm [overflow-wrap:anywhere]">
                {{ runtimeName(row) || t('adminAi.summary.noMetadata') }}
              </p>
              @if (runtimeConnection(row); as connection) {
                @if (row.model || row.region) {
                  <p
                    class="break-words text-xs text-[var(--color-on-surface-muted)] [overflow-wrap:anywhere]"
                  >
                    {{ row.model || row.region }}
                  </p>
                }
              }
              <span
                class="inline-flex max-w-full rounded-lg bg-[var(--color-surface-muted)] px-2 py-1 text-xs font-medium text-[var(--color-on-surface-muted)]"
                >{{ t('adminAi.summary.' + sourceState(row)) }}</span
              >
              @if (registry()) {
                <p
                  class="flex items-start gap-2 text-xs leading-5 text-[var(--color-on-surface-muted)]"
                  [class.text-[var(--color-warning-700)]]="bindingState(row) === 'pending'"
                >
                  @if (bindingState(row) === 'pending') {
                    <app-stroke-icon name="alert-circle" iconClass="mt-0.5 h-4 w-4 shrink-0" />
                  }
                  <span
                    >{{ t('adminAi.summary.' + bindingState(row)) }}
                    @if (savedName(row); as name) {
                      <span class="break-words [overflow-wrap:anywhere]"> · {{ name }}</span>
                    }
                  </span>
                </p>
              }
            </div>
            <a
              class="inline-flex min-h-10 max-w-full shrink-0 items-center gap-2 self-start rounded-lg text-sm font-semibold text-[var(--color-brand-600)] underline-offset-4 hover:underline"
              routerLink="/admin/ai-connections"
              [queryParams]="{ tab: 'bindings', task: row.task }"
              [attr.aria-label]="
                t('adminAi.summary.manageTask', { task: t('adminAi.tasks.' + row.task) })
              "
            >
              <span>{{ t('adminAi.summary.manage') }}</span
              ><app-stroke-icon name="arrow-right" iconClass="h-4 w-4 shrink-0" />
            </a>
          </li>
        }
      </ul>
      <footer class="space-y-3 border-t border-[var(--hairline-strong)] p-4 sm:px-6">
        @if (loading()) {
          <p class="text-xs text-[var(--color-on-surface-muted)]" role="status">
            {{ t('adminAi.summary.loading') }}
          </p>
        }
        @if (failed()) {
          <div class="flex flex-wrap items-center justify-between gap-3" role="alert">
            <p class="text-sm text-[var(--color-danger-600)]">
              {{ t('adminAi.summary.loadError') }}
            </p>
            <button
              type="button"
              class="btn-secondary btn-secondary-compact"
              (click)="load()"
              [disabled]="loading()"
            >
              {{ t('adminAi.summary.retry') }}
            </button>
          </div>
        }
        <details class="text-xs text-[var(--color-on-surface-muted)]">
          <summary class="w-fit cursor-pointer rounded-lg py-1 font-medium">
            {{ t('adminAi.summary.details') }}
          </summary>
          <p class="mt-2 max-w-prose leading-5">{{ t('adminAi.summary.observation') }}</p>
        </details>
      </footer>
    </section>
  `,
})
export class AdminAiSummary {
  readonly rows = input.required<AiSummaryRow[]>();
  readonly refreshKey = input<unknown>(0);
  readonly registry = signal<SummaryRegistry | null>(null);
  readonly loading = signal(false);
  readonly failed = signal(false);
  private readonly http = inject(HttpClient);
  private readonly destroy = inject(DestroyRef);
  private request = 0;
  constructor() {
    effect(() => {
      this.refreshKey();
      this.load();
    });
  }
  load(): void {
    // Clear stale saved assignments on refresh or failure; service-reported metadata stays visible.
    const request = ++this.request;
    this.registry.set(null);
    this.failed.set(false);
    this.loading.set(true);
    this.http
      .get<SummaryRegistry>(`${API_CONFIG.baseUrl}/admin/ai-connections`)
      .pipe(takeUntilDestroyed(this.destroy))
      .subscribe({
        next: (value) => {
          if (request !== this.request) return;
          this.registry.set(value);
          this.loading.set(false);
        },
        error: () => {
          if (request !== this.request) return;
          this.failed.set(true);
          this.loading.set(false);
        },
      });
  }
  private sameId(a: string | null | undefined, b: string | null | undefined): boolean {
    return Boolean(a && b && a.toLowerCase() === b.toLowerCase());
  }
  runtimeConnection(row: AiSummaryRow): SummaryConnection | undefined {
    return this.registry()?.connections.find((c) => this.sameId(c.id, row.connectionId));
  }
  runtimeName(row: AiSummaryRow): string {
    return this.runtimeConnection(row)?.name || row.model || row.region || '';
  }
  sourceState(row: AiSummaryRow): string {
    if (row.source === 'SHARED') return 'shared';
    if (row.configured === false) return 'missing';
    if (row.source === 'DB' || row.source === 'CONFIG') return 'module';
    return 'unknown';
  }
  private savedBinding(row: AiSummaryRow) {
    return this.registry()?.bindings.find((b) => b.task === row.task);
  }
  savedName(row: AiSummaryRow): string {
    const id = this.savedBinding(row)?.connectionId;
    return this.registry()?.connections.find((c) => this.sameId(c.id, id))?.name ?? '';
  }
  bindingState(row: AiSummaryRow): string {
    const binding = this.savedBinding(row);
    if (!binding) return 'taskUnavailable';
    if (this.sameId(binding.connectionId, row.connectionId)) return 'matched';
    if (row.connectionId && row.connectionId !== binding.connectionId) return 'pending';
    if (!binding.connectionId) return row.source === 'SHARED' ? 'pending' : 'unassigned';
    if (row.source === 'DB' || row.source === 'CONFIG' || row.source === 'NONE') return 'pending';
    return 'savedUnknown';
  }
}
