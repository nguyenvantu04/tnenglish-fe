import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { MenuModule } from 'primeng/menu';
import { MenuItem } from 'primeng/api';
import { EMPTY, catchError, concatMap, expand, from, of, reduce, switchMap, tap } from 'rxjs';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { StrokeIcon } from '../../../../shared/components/stroke-icon/stroke-icon';
import { AuthService } from '../../../../core/services/auth.service';
import { CollectionCardDto, PageDto } from '../../../vocab-next/api/vocabulary-next.models';
import { AdminVocabularyApi } from '../../services/admin-vocabulary.api';

type Column = 'lessons' | 'words' | 'level' | 'status' | 'updated';

@Component({
  selector: 'app-admin-collection-library',
  standalone: true,
  imports: [FormsModule, TranslocoDirective, MenuModule, StrokeIcon, DatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div *transloco="let t" class="space-y-4">
      <section
        class="grid grid-cols-1 gap-4 sm:grid-cols-3"
        [attr.aria-label]="t('adminVocab.collections.metrics')"
        [attr.aria-busy]="metricsLoading()"
      >
        @for (metric of metricCards(); track metric.label) {
          <div
            class="rounded-2xl border border-[var(--hairline)] bg-[var(--color-surface-bright)] p-4 shadow-[var(--shadow-admin-surface)] sm:p-6"
          >
            <div class="flex items-center justify-between gap-3">
              <p class="text-sm text-[var(--color-on-surface-muted)]">{{ t(metric.label) }}</p>
              <span
                class="grid h-8 w-8 place-items-center rounded-lg bg-[var(--color-brand-50)] text-[var(--color-brand-600)]"
                ><app-stroke-icon [name]="metric.icon" iconClass="h-4 w-4"
              /></span>
            </div>
            <p class="mt-3 font-display text-3xl font-semibold tabular-nums">
              {{
                metricsLoading()
                  ? t('adminVocab.collections.unavailable')
                  : (metric.value ?? t('adminVocab.collections.unavailable'))
              }}
            </p>
          </div>
        }
      </section>
      @if (metricsFailed()) {
        <p class="text-xs text-[var(--color-on-surface-muted)]" role="status">
          {{ t('adminVocab.collections.metricsFailed') }}
        </p>
      }
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div class="flex flex-1 flex-wrap items-center gap-2 min-w-[280px]">
          <ng-content select="[toolbarSearch]" />
        </div>
        <div class="flex items-center gap-3">
          <p class="hidden sm:block text-xs text-[var(--color-on-surface-muted)]">
            {{ t('adminVocab.collections.selectionScope') }}
          </p>
          <details class="relative">
            <summary
              class="flex min-h-10 cursor-pointer list-none items-center gap-2 rounded-xl border border-[var(--color-outline)] bg-[var(--color-surface-bright)] px-3 text-sm font-medium hover:bg-[var(--color-surface)] transition-colors"
            >
              <app-stroke-icon name="columns" iconClass="h-4 w-4" />{{
                t('adminVocab.collections.columns')
              }}<app-stroke-icon name="chevron-down" iconClass="h-4 w-4" />
            </summary>
            <div
              class="absolute right-0 top-full z-20 mt-2 w-56 rounded-xl border border-[var(--hairline-strong)] bg-[var(--color-surface-bright)] p-2 shadow-[var(--shadow-card-hover)]"
            >
              @for (column of columns; track column) {
                <label
                  class="flex min-h-10 cursor-pointer items-center gap-3 rounded-lg px-3 text-sm hover:bg-[var(--color-surface-muted)]"
                  ><input
                    type="checkbox"
                    class="h-4 w-4 accent-[var(--color-brand-600)]"
                    [checked]="visible().has(column)"
                    (change)="toggleColumn(column)"
                  />{{ t('adminVocab.collections.' + column) }}</label
                >
              }
            </div>
          </details>
        </div>
      </div>
      @if (selected().size) {
        <div
          class="fixed bottom-6 left-1/2 z-40 flex -translate-x-1/2 items-center gap-3 rounded-2xl border border-[var(--color-brand-200)] bg-[var(--color-surface-bright)] px-5 py-3 shadow-[var(--shadow-card)]"
          role="region"
          [attr.aria-label]="t('adminVocab.collections.bulkActions')"
        >
          <div class="flex items-center gap-2 border-r border-[var(--hairline)] pr-3">
            <span
              class="flex h-6 w-6 items-center justify-center rounded-full bg-[var(--color-brand-50)] text-xs font-bold text-[var(--color-brand-700)] tabular-nums"
            >
              {{ selected().size }}
            </span>
            <p
              class="text-xs font-semibold text-[var(--color-on-surface)]"
              role="status"
            >
              {{ t('adminVocab.collections.selected', { count: selected().size }) }}
            </p>
          </div>
          <button
            type="button"
            class="min-h-8 rounded-lg bg-[var(--color-brand-500)] px-3 text-xs font-semibold text-white hover:bg-[var(--color-brand-600)] transition disabled:opacity-50"
            [disabled]="busy() || working()"
            (click)="bulkPublication(true)"
          >
            {{ t('adminVocab.collections.publish') }}
          </button>
          <button
            type="button"
            class="min-h-8 rounded-lg border border-[var(--hairline-strong)] bg-[var(--color-surface-bright)] px-3 text-xs font-medium text-[var(--color-on-surface)] hover:bg-[var(--color-surface-muted)] transition disabled:opacity-50"
            [disabled]="busy() || working()"
            (click)="bulkPublication(false)"
          >
            {{ t('adminVocab.collections.unpublish') }}
          </button>
          <button
            type="button"
            class="min-h-8 rounded-lg px-2 text-xs font-medium text-[var(--color-on-surface-muted)] hover:bg-[var(--color-surface-muted)] hover:text-[var(--color-on-surface)] transition disabled:opacity-50"
            [disabled]="working()"
            (click)="selected.set(emptySelection)"
          >
            {{ t('adminVocab.collections.clearSelection') }}
          </button>
        </div>
      }
      @if (actionError()) {
        <p class="banner-error" role="alert">{{ t(actionError()!) }}</p>
      }
      <div
        class="overflow-x-auto rounded-2xl border border-[var(--hairline)] bg-[var(--color-surface-bright)]"
        [attr.aria-busy]="busy() || working()"
      >
        <table class="w-full text-left text-sm">
          <thead
            class="border-b border-[var(--hairline)] bg-[var(--color-surface)] text-[var(--color-on-surface-muted)]"
          >
            <tr>
              <th class="w-12 p-4">
                <input
                  type="checkbox"
                  class="h-4 w-4 accent-[var(--color-brand-600)]"
                  [attr.aria-label]="t('adminVocab.collections.selectPage')"
                  [checked]="allSelected()"
                  [indeterminate]="selected().size > 0 && !allSelected()"
                  [disabled]="busy() || working() || !rows().length"
                  (change)="togglePage()"
                />
              </th>
              <th class="min-w-56 p-4 font-medium">{{ t('adminVocab.collection') }}</th>
              @for (column of columns; track column) {
                @if (visible().has(column)) {
                  <th class="whitespace-nowrap p-4 font-medium">
                    {{ t('adminVocab.collections.' + column) }}
                  </th>
                }
              }
              <th class="p-4 text-right font-medium">{{ t('adminVocab.actions') }}</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-[var(--hairline)]">
            @for (row of rows(); track row.id) {
              <tr [class]="selected().has(row.id) ? 'bg-[var(--color-brand-50)]' : ''">
                <td class="p-4">
                  <input
                    type="checkbox"
                    class="h-4 w-4 accent-[var(--color-brand-600)]"
                    [attr.aria-label]="
                      t('adminVocab.collections.selectCollection', { name: row.name })
                    "
                    [checked]="selected().has(row.id)"
                    [disabled]="busy() || working()"
                    (change)="toggleRow(row.id)"
                  />
                </td>
                <td class="p-4">
                  <div class="flex items-center gap-3">
                    <span
                      class="relative flex h-16 w-12 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-linear-to-br from-[var(--color-brand-100)] to-[var(--color-brand-200)] px-1 font-display text-sm font-semibold text-[var(--color-brand-700)]"
                      aria-hidden="true"
                    >
                      @if (row.thumbnailUrl && !brokenCovers().has(row.id)) {
                        <img
                          [src]="row.thumbnailUrl"
                          alt=""
                          class="absolute inset-0 h-full w-full object-cover"
                          loading="lazy"
                          (error)="markBrokenCover(row.id)"
                        />
                      } @else {
                        {{ initials(row.name) }}
                      }
                    </span>
                    <div class="min-w-0">
                      <button
                        type="button"
                        class="text-left font-semibold text-[var(--color-on-surface)] hover:text-[var(--color-brand-600)] disabled:opacity-50"
                        [disabled]="busy() || working()"
                        (click)="manage.emit(row.id)"
                      >
                        {{ row.name }}
                      </button>
                      <p class="mt-1 text-xs text-[var(--color-on-surface-muted)]">
                        {{
                          t(
                            row.plan === 'PREMIUM'
                              ? 'adminVocab.accessPremium'
                              : 'adminVocab.accessFree'
                          )
                        }}
                      </p>
                    </div>
                  </div>
                </td>
                @if (visible().has('lessons')) {
                  <td class="p-4 tabular-nums">{{ row.wordSetCount }}</td>
                }
                @if (visible().has('words')) {
                  <td class="p-4 tabular-nums">{{ row.totalWords }}</td>
                }
                @if (visible().has('level')) {
                  <td class="whitespace-nowrap p-4 text-xs">
                    {{ row.level || t('adminVocab.collections.unclassified') }}
                  </td>
                }
                @if (visible().has('status')) {
                  <td class="p-4">
                    <span
                      class="inline-flex whitespace-nowrap rounded-full px-2 py-1 text-xs font-medium"
                      [class]="
                        row.isPublished
                          ? 'bg-[var(--color-success-50)] text-[var(--color-success-700)]'
                          : 'bg-[var(--color-surface-muted)] text-[var(--color-on-surface-muted)]'
                      "
                      >{{ t(row.isPublished ? 'adminVocab.published' : 'adminVocab.draft') }}</span
                    >
                  </td>
                }
                @if (visible().has('updated')) {
                  <td
                    class="whitespace-nowrap p-4 text-xs text-[var(--color-on-surface-muted)] tabular-nums"
                  >
                    {{
                      updatedAt(row)
                        ? (updatedAt(row) | date: 'dd/MM/yyyy')
                        : t('adminVocab.collections.unavailable')
                    }}
                  </td>
                }
                <td class="p-4 text-right">
                  <p-menu
                    #rowMenu
                    [popup]="true"
                    appendTo="body"
                    [model]="rowActions(row)"
                  /><button
                    type="button"
                    class="relative inline-flex h-8 w-8 items-center justify-center rounded-lg text-[var(--color-on-surface-muted)] before:absolute before:-inset-1 hover:bg-[var(--color-surface-muted)] disabled:opacity-50"
                    [attr.aria-label]="t('adminVocab.collections.rowActions', { name: row.name })"
                    aria-haspopup="menu"
                    [disabled]="busy() || working()"
                    (click)="rowMenu.toggle($event)"
                  >
                    <app-stroke-icon name="more-horizontal" iconClass="h-5 w-5" />
                  </button>
                </td>
              </tr>
            } @empty {
              <tr>
                <td
                  [attr.colspan]="visible().size + 3"
                  class="p-8 text-center text-[var(--color-on-surface-muted)]"
                >
                  {{ t(busy() ? 'adminTopics.loading' : 'adminVocab.empty') }}
                </td>
              </tr>
            }
          </tbody>
        </table>
      </div>
    </div>
  `,
})
export class CollectionLibrary {
  readonly page = input<PageDto<CollectionCardDto> | null>(null);
  readonly busy = input(false);
  readonly manage = output<number>();
  readonly edit = output<number>();
  readonly remove = output<number>();
  readonly refresh = output<void>();
  readonly workingChange = output<boolean>();
  readonly columns: Column[] = ['lessons', 'words', 'level', 'status', 'updated'];
  readonly visible = signal(new Set<Column>(this.columns));
  readonly emptySelection = new Set<number>();
  readonly selected = signal(new Set<number>());
  readonly brokenCovers = signal(new Set<number>());
  readonly rows = computed(() => this.page()?.items ?? []);
  readonly allSelected = computed(
    () => this.rows().length > 0 && this.rows().every((row) => this.selected().has(row.id)),
  );
  readonly working = signal(false);
  readonly actionError = signal<string | null>(null);
  readonly metricsLoading = signal(true);
  readonly metricsFailed = signal(false);
  readonly metrics = signal<{ total: number; published: number; draft: number } | null>(null);
  readonly metricCards = computed(() => [
    { label: 'adminVocab.collections.total', value: this.metrics()?.total, icon: 'book' as const },
    {
      label: 'adminVocab.collections.published',
      value: this.metrics()?.published,
      icon: 'eye' as const,
    },
    { label: 'adminVocab.collections.drafts', value: this.metrics()?.draft, icon: 'pen' as const },
  ]);
  private readonly api = inject(AdminVocabularyApi);
  private readonly auth = inject(AuthService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly transloco = inject(TranslocoService);

  constructor() {
    effect((onCleanup) => {
      const page = this.page();
      const revision = this.auth.authRevision();
      this.selected.set(new Set());
      this.actionError.set(null);
      this.working.set(false);
      this.metrics.set(null);
      if (!page || !this.auth.isAuthenticated()) return;
      this.metricsLoading.set(true);
      this.metricsFailed.set(false);
      const subscription = this.api
        .collections('', 0, 50)
        .pipe(
          expand((result) =>
            result.hasNext ? this.api.collections('', result.page + 1, 50) : EMPTY,
          ),
          reduce(
            (totals, result) => ({
              total: result.totalElements,
              published: totals.published + result.items.filter((row) => row.isPublished).length,
              draft: totals.draft + result.items.filter((row) => !row.isPublished).length,
            }),
            { total: 0, published: 0, draft: 0 },
          ),
          takeUntilDestroyed(this.destroyRef),
        )
        .subscribe({
          next: (result) => {
            if (revision === this.auth.authRevision()) {
              this.metrics.set(result);
              this.metricsLoading.set(false);
            }
          },
          error: () => {
            this.metricsLoading.set(false);
            this.metricsFailed.set(true);
          },
        });
      onCleanup(() => subscription.unsubscribe());
    });
  }
  toggleColumn(column: Column) {
    this.visible.update((value) => {
      const next = new Set(value);
      if (next.has(column)) next.delete(column);
      else next.add(column);
      return next;
    });
  }
  toggleRow(id: number) {
    this.selected.update((value) => {
      const next = new Set(value);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }
  togglePage() {
    this.selected.set(this.allSelected() ? new Set() : new Set(this.rows().map((row) => row.id)));
  }
  initials(name: string) {
    return name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((word) => Array.from(word)[0])
      .join('')
      .toLocaleUpperCase();
  }
  markBrokenCover(id: number) {
    this.brokenCovers.update((value) => new Set([...value, id]));
  }
  updatedAt(row: CollectionCardDto): string | null {
    return (row as CollectionCardDto & { updatedAt?: string }).updatedAt ?? null;
  }
  rowActions(row: CollectionCardDto): MenuItem[] {
    return [
      {
        label: this.transloco.translate('adminVocab.collections.manageLessons'),
        command: () => this.manage.emit(row.id),
      },
      {
        label: this.transloco.translate('adminVocab.workspace.edit'),
        command: () => this.edit.emit(row.id),
      },
      {
        label: this.transloco.translate(
          row.isPublished ? 'adminVocab.collections.unpublish' : 'adminVocab.collections.publish',
        ),
        command: () => this.changePublication([row.id], !row.isPublished),
      },
      { separator: true },
      {
        label: this.transloco.translate('adminVocab.collections.delete'),
        command: () => this.remove.emit(row.id),
      },
    ];
  }
  bulkPublication(published: boolean) {
    this.changePublication([...this.selected()], published);
  }
  private changePublication(ids: number[], published: boolean) {
    if (this.busy() || this.working() || !this.auth.isAuthenticated()) return;
    const revision = this.auth.authRevision();
    this.working.set(true);
    this.workingChange.emit(true);
    this.actionError.set(null);
    let failed = false;
    from(ids)
      .pipe(
        concatMap((id) =>
          revision !== this.auth.authRevision()
            ? EMPTY
            : this.api.publication(id).pipe(
                switchMap((current) =>
                  current.published === published
                    ? of(current)
                    : this.api.publish(current, published),
                ),
                tap(() =>
                  this.selected.update(
                    (value) => new Set([...value].filter((selected) => selected !== id)),
                  ),
                ),
                catchError(() => {
                  failed = true;
                  return of(null);
                }),
              ),
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        complete: () => {
          if (revision !== this.auth.authRevision()) return;
          this.working.set(false);
          this.workingChange.emit(false);
          if (failed) this.actionError.set('adminVocab.collections.publicationFailed');
          else this.refresh.emit();
        },
      });
  }
}
