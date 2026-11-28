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
  untracked,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { TranslocoDirective } from '@jsverse/transloco';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NgOptionTemplateDirective, NgSelectComponent } from '@ng-select/ng-select';
import { Observable, Subscription, forkJoin, timeout } from 'rxjs';
import { AuthService } from '../../../../core/services/auth.service';
import { DropdownDefaultsDirective } from '../../../../shared/directives/dropdown-defaults';
import { StrokeIcon } from '../../../../shared/components/stroke-icon/stroke-icon';
import {
  AdminTopic,
  AdminTopicsApi,
  CollectionTopicAssignment,
  LessonTopicAssignment,
} from '../../services/admin-topics.api';

interface SelectableTopic extends AdminTopic {
  readonly disabled: boolean;
}

@Component({
  selector: 'app-admin-topic-assignment',
  standalone: true,
  imports: [
    FormsModule,
    RouterLink,
    TranslocoDirective,
    NgSelectComponent,
    NgOptionTemplateDirective,
    DropdownDefaultsDirective,
    StrokeIcon,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section
      *transloco="let t"
      class="rounded-xl border border-[var(--hairline)] bg-[var(--color-surface)] p-4"
    >
      <div class="flex flex-wrap items-center justify-between gap-2">
        <label
          [for]="'assign-topic-select-' + id()"
          class="text-xs font-semibold text-[var(--color-on-surface)]"
        >
          {{ t('adminTopics.assignTitle') }}
        </label>
        <a
          [routerLink]="'/admin/' + module() + '/categories'"
          class="text-xs font-semibold text-[var(--color-brand-600)] hover:underline"
        >
          {{ t('adminTopics.manage') }}
        </a>
      </div>

      @if (loading()) {
        <p class="mt-2.5 text-xs text-[var(--color-on-surface-muted)]" role="status">
          {{ t('adminTopics.loading') }}
        </p>
      } @else if (assignment()) {
        <form (ngSubmit)="save()" class="mt-2.5 flex flex-col gap-2.5 sm:flex-row sm:items-center">
          <div class="min-w-0 flex-1">
            @if (module() === 'vocabulary') {
              <ng-select
                [labelForId]="'assign-topic-select-' + id()"
                appDropdownDefaults
                appendTo="body"
                [items]="selectOptions()"
                bindLabel="name"
                bindValue="id"
                [multiple]="true"
                [closeOnSelect]="false"
                [searchable]="true"
                [clearable]="true"
                [disabled]="busy() || blocked()"
                [placeholder]="t('adminTopics.assignManyPlaceholder')"
                name="topics"
                [ngModel]="selected()"
                (ngModelChange)="onSelectedChange($event)"
              >
                <ng-template ng-option-tmp let-item="item">
                  <span>{{ item.name }}</span>
                  @if (!item.active) {
                    <span class="ml-1 text-xs text-[var(--color-on-surface-muted)]"
                      >({{ t('adminTopics.retired') }})</span
                    >
                  }
                </ng-template>
              </ng-select>
            } @else {
              <ng-select
                [labelForId]="'assign-topic-select-' + id()"
                appDropdownDefaults
                appendTo="body"
                [items]="selectOptions()"
                bindLabel="name"
                bindValue="id"
                [searchable]="true"
                [clearable]="true"
                [disabled]="busy() || blocked()"
                [placeholder]="t('adminTopics.unassigned')"
                name="primaryTopic"
                [ngModel]="single()"
                (ngModelChange)="onSingleChange($event)"
              >
                <ng-template ng-option-tmp let-item="item">
                  <span>{{ item.name }}</span>
                  @if (!item.active) {
                    <span class="ml-1 text-xs text-[var(--color-on-surface-muted)]"
                      >({{ t('adminTopics.retired') }})</span
                    >
                  }
                </ng-template>
              </ng-select>
            }
          </div>

          <div class="flex shrink-0 items-center gap-2">
            <button
              type="submit"
              [disabled]="busy() || blocked() || !dirty()"
              class="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl bg-[var(--color-brand-500)] px-4 text-sm font-semibold text-[var(--color-surface-bright)] hover:bg-[var(--color-brand-600)] disabled:cursor-not-allowed disabled:opacity-50"
            >
              @if (busy()) {
                <span
                  class="h-3.5 w-3.5 shrink-0 animate-spin rounded-full border-2 border-current border-t-transparent"
                  aria-hidden="true"
                ></span>
              }
              <span>{{ t('adminTopics.saveAssignment') }}</span>
            </button>
            @if (blocked() || error()) {
              <button
                type="button"
                [disabled]="busy()"
                (click)="load()"
                class="inline-flex min-h-10 items-center justify-center rounded-xl border border-[var(--color-outline)] bg-[var(--color-surface-bright)] px-3.5 text-sm font-semibold text-[var(--color-on-surface)] hover:bg-[var(--color-surface-muted)] disabled:opacity-50"
              >
                {{ t('adminTopics.reload') }}
              </button>
            }
          </div>
        </form>

        @if (!options().length) {
          <p class="mt-2 text-xs text-[var(--color-on-surface-muted)]">
            {{ t('adminTopics.empty') }}
          </p>
        }
      } @else {
        <div class="mt-2.5 flex flex-wrap items-center justify-between gap-2">
          <span class="text-xs text-[var(--color-danger-600)]" role="alert">
            {{ t(error() || 'adminTopics.loadError') }}
          </span>
          <button
            type="button"
            (click)="load()"
            class="inline-flex min-h-9 items-center rounded-xl border border-[var(--color-outline)] bg-[var(--color-surface-bright)] px-3 text-xs font-semibold text-[var(--color-on-surface)] hover:bg-[var(--color-surface-muted)]"
          >
            {{ t('adminTopics.reload') }}
          </button>
        </div>
      }

      @if (error() && assignment()) {
        <p
          class="mt-2.5 flex items-center gap-1.5 text-xs font-medium text-[var(--color-danger-600)]"
          role="alert"
        >
          <app-stroke-icon name="alert-circle" iconClass="h-3.5 w-3.5 shrink-0" />
          <span>{{ t(error()!) }}</span>
        </p>
      }
      @if (saved()) {
        <p
          class="mt-2.5 flex items-center gap-1.5 text-xs font-medium text-[var(--color-success-700)]"
          role="status"
        >
          <app-stroke-icon name="check" iconClass="h-3.5 w-3.5 shrink-0" />
          <span>{{ t('adminTopics.saved') }}</span>
        </p>
      }
    </section>
  `,
})
export class AdminTopicAssignment {
  readonly id = input.required<number>();
  readonly module = input.required<'vocabulary' | 'dictation'>();
  readonly changed = output<void>();
  private readonly api = inject(AdminTopicsApi);
  private readonly destroy = inject(DestroyRef);
  private readonly auth = inject(AuthService);
  private read?: Subscription;
  private write?: Subscription;
  readonly options = signal<AdminTopic[]>([]);
  readonly assignment = signal<CollectionTopicAssignment | LessonTopicAssignment | null>(null);
  readonly loading = signal(true);
  readonly busy = signal(false);
  readonly blocked = signal(false);
  readonly error = signal<string | null>(null);
  readonly saved = signal(false);
  readonly selected = signal<number[]>([]);
  readonly single = signal<number | null>(null);
  private readonly initialSelected = signal<number[]>([]);
  private readonly initialSingle = signal<number | null>(null);
  private request = 0;

  readonly selectOptions = computed<SelectableTopic[]>(() =>
    this.options().map((topic) => ({ ...topic, disabled: !topic.active })),
  );

  readonly dirty = computed(() => {
    if (this.module() === 'vocabulary') {
      const a = [...this.selected()].sort((x, y) => x - y);
      const b = [...this.initialSelected()].sort((x, y) => x - y);
      return a.length !== b.length || a.some((value, idx) => value !== b[idx]);
    }
    return this.single() !== this.initialSingle();
  });

  constructor() {
    effect(() => {
      this.id();
      this.module();
      this.auth.authRevision();
      untracked(() => {
        this.write?.unsubscribe();
        this.busy.set(false);
        this.options.set([]);
        this.selected.set([]);
        this.single.set(null);
        this.initialSelected.set([]);
        this.initialSingle.set(null);
        this.load();
      });
    });
  }

  onSingleChange(value: number | null | undefined): void {
    this.single.set(value ?? null);
    this.saved.set(false);
    this.error.set(null);
  }

  onSelectedChange(values: number[] | null | undefined): void {
    this.selected.set(Array.isArray(values) ? values : []);
    this.saved.set(false);
    this.error.set(null);
  }

  load(): void {
    if (this.busy()) return;
    const request = ++this.request;
    const revision = this.auth.authRevision();
    this.read?.unsubscribe();
    this.loading.set(true);
    this.error.set(null);
    this.saved.set(false);
    this.blocked.set(false);
    this.assignment.set(null);
    // Fetch every page so existing/retired links are not silently lost beyond the first 200 topics.
    this.read = forkJoin({
      topics: this.api.all(this.module()),
      assignment:
        this.module() === 'vocabulary'
          ? this.api.collection(this.id())
          : this.api.lesson(this.id()),
    })
      .pipe(timeout(15000), takeUntilDestroyed(this.destroy))
      .subscribe({
        next: ({ topics, assignment }) => {
          if (request !== this.request || revision !== this.auth.authRevision()) return;
          this.assignment.set(assignment);
          const nextSelected = 'topicIds' in assignment ? [...assignment.topicIds] : [];
          const nextSingle = 'topicId' in assignment ? assignment.topicId : null;
          this.selected.set(nextSelected);
          this.initialSelected.set(nextSelected);
          this.single.set(nextSingle);
          this.initialSingle.set(nextSingle);
          this.options.set(
            topics.filter((t) => t.active || nextSelected.includes(t.id) || t.id === nextSingle),
          );
          this.loading.set(false);
        },
        error: () => {
          if (request === this.request && revision === this.auth.authRevision()) {
            this.loading.set(false);
            this.error.set('adminTopics.loadError');
          }
        },
      });
  }

  save(): void {
    const current = this.assignment();
    if (!current || this.busy() || this.blocked() || !this.dirty()) return;
    const request = this.request;
    const revision = this.auth.authRevision();
    this.busy.set(true);
    this.error.set(null);
    this.saved.set(false);
    const operation: Observable<CollectionTopicAssignment | LessonTopicAssignment> =
      'topicIds' in current
        ? this.api.saveCollection(current, this.selected())
        : this.api.saveLesson(current, this.single());
    this.write = operation.pipe(timeout(15000), takeUntilDestroyed(this.destroy)).subscribe({
      next: (updated) => {
        if (request !== this.request || revision !== this.auth.authRevision()) return;
        this.assignment.set(updated);
        if ('topicIds' in updated) {
          this.selected.set([...updated.topicIds]);
          this.initialSelected.set([...updated.topicIds]);
        } else {
          this.single.set(updated.topicId);
          this.initialSingle.set(updated.topicId);
        }
        this.busy.set(false);
        this.saved.set(true);
        this.changed.emit();
      },
      error: (e) => {
        if (request !== this.request || revision !== this.auth.authRevision()) return;
        this.busy.set(false);
        this.blocked.set(e.status === 409);
        this.error.set(e.status === 409 ? 'adminTopics.conflict' : 'adminTopics.assignmentError');
      },
    });
  }
}
