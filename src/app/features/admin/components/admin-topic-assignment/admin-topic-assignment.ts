import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  input,
  output,
  signal,
  effect,
  untracked,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { TranslocoDirective } from '@jsverse/transloco';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ButtonModule } from 'primeng/button';
import { CheckboxModule } from 'primeng/checkbox';
import { RadioButtonModule } from 'primeng/radiobutton';
import { MessageModule } from 'primeng/message';
import { Observable, Subscription, forkJoin, timeout } from 'rxjs';
import { AuthService } from '../../../../core/services/auth.service';
import {
  AdminTopic,
  AdminTopicsApi,
  CollectionTopicAssignment,
  LessonTopicAssignment,
} from '../../services/admin-topics.api';

@Component({
  selector: 'app-admin-topic-assignment',
  standalone: true,
  imports: [
    FormsModule,
    RouterLink,
    TranslocoDirective,
    ButtonModule,
    CheckboxModule,
    RadioButtonModule,
    MessageModule,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section
      *transloco="let t"
      class="space-y-4 rounded-2xl border border-[var(--hairline)] bg-[var(--color-surface-bright)] p-4 sm:p-5"
    >
      <header class="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 class="font-display text-lg font-semibold text-[var(--color-on-surface)]">
            {{ t('adminTopics.assignTitle') }}
          </h2>
          <p class="mt-1 text-sm text-[var(--color-on-surface-muted)]">
            {{ t(module() === 'vocabulary' ? 'adminTopics.assignMany' : 'adminTopics.assignOne') }}
          </p>
        </div>
        <a
          [routerLink]="'/admin/' + module() + '/categories'"
          class="text-sm font-semibold text-[var(--color-brand-600)] underline underline-offset-4"
          >{{ t('adminTopics.manage') }}</a
        >
      </header>
      @if (error(); as message) {
        <p-message severity="error" role="alert">{{ t(message) }}</p-message>
      }
      @if (saved()) {
        <p-message severity="success" role="status">{{ t('adminTopics.saved') }}</p-message>
      }
      @if (loading()) {
        <p class="text-sm text-[var(--color-on-surface-muted)]" role="status">
          {{ t('adminTopics.loading') }}
        </p>
      } @else if (assignment()) {
        <form (ngSubmit)="save()" class="space-y-4">
          <fieldset [disabled]="busy()" class="space-y-3">
            <legend class="sr-only">{{ t('adminTopics.assignTitle') }}</legend>
            @if (module() === 'dictation') {
              <label class="flex min-h-10 items-center gap-3 text-sm" [for]="'topic-none-' + id()">
                <p-radiobutton
                  [inputId]="'topic-none-' + id()"
                  name="primaryTopic"
                  [value]="null"
                  [(ngModel)]="single"
                />{{ t('adminTopics.unassigned') }}
              </label>
            }
            @for (topic of options(); track topic.id) {
              <label
                class="flex min-h-10 items-center gap-3 text-sm text-[var(--color-on-surface)]"
                [for]="'assign-topic-' + id() + '-' + topic.id"
              >
                @if (module() === 'vocabulary') {
                  <p-checkbox
                    [inputId]="'assign-topic-' + id() + '-' + topic.id"
                    name="topics"
                    [value]="topic.id"
                    [(ngModel)]="selected"
                    [disabled]="busy() || !topic.active"
                  />
                } @else {
                  <p-radiobutton
                    [inputId]="'assign-topic-' + id() + '-' + topic.id"
                    name="primaryTopic"
                    [value]="topic.id"
                    [(ngModel)]="single"
                    [disabled]="busy() || !topic.active"
                  />
                }
                <span
                  >{{ topic.name }}
                  @if (!topic.active) {
                    <span class="text-xs text-[var(--color-on-surface-muted)]"
                      >({{ t('adminTopics.retired') }})</span
                    >
                  }
                </span>
              </label>
            }
          </fieldset>
          @if (!options().length) {
            <p class="text-sm text-[var(--color-on-surface-muted)]">{{ t('adminTopics.empty') }}</p>
          }
          <p class="text-xs leading-5 text-[var(--color-on-surface-muted)]">
            {{ t('adminTopics.retireHint') }}
          </p>
          <div class="flex flex-wrap gap-2">
            <button pButton type="submit" size="small" [disabled]="busy() || blocked()">
              {{ t('adminTopics.saveAssignment') }}
            </button>
            <button
              pButton
              type="button"
              size="small"
              [outlined]="true"
              [disabled]="busy()"
              (click)="load()"
            >
              {{ t('adminTopics.reload') }}
            </button>
          </div>
        </form>
      } @else {
        <button pButton type="button" size="small" [outlined]="true" (click)="load()">
          {{ t('adminTopics.reload') }}
        </button>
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
  selected: number[] = [];
  single: number | null = null;
  private request = 0;
  constructor() {
    effect(() => {
      this.id();
      this.module();
      this.auth.authRevision();
      untracked(() => {
        this.write?.unsubscribe();
        this.busy.set(false);
        this.options.set([]);
        this.selected = [];
        this.single = null;
        this.load();
      });
    });
  }
  load() {
    if (this.busy()) return;
    const request = ++this.request,
      revision = this.auth.authRevision();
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
          this.selected = 'topicIds' in assignment ? [...assignment.topicIds] : [];
          this.single = 'topicId' in assignment ? assignment.topicId : null;
          this.options.set(
            topics.filter((t) => t.active || this.selected.includes(t.id) || t.id === this.single),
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
  save() {
    const current = this.assignment();
    if (!current || this.busy() || this.blocked()) return;
    const request = this.request,
      revision = this.auth.authRevision();
    this.busy.set(true);
    this.error.set(null);
    this.saved.set(false);
    const operation: Observable<CollectionTopicAssignment | LessonTopicAssignment> =
      'topicIds' in current
        ? this.api.saveCollection(current, this.selected)
        : this.api.saveLesson(current, this.single);
    this.write = operation.pipe(timeout(15000), takeUntilDestroyed(this.destroy)).subscribe({
      next: (updated) => {
        if (request !== this.request || revision !== this.auth.authRevision()) return;
        this.assignment.set(updated);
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
