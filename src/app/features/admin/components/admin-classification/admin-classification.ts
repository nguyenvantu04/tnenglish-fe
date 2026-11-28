import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, input, signal } from '@angular/core';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { NgSelectComponent } from '@ng-select/ng-select';
import { forkJoin } from 'rxjs';
import { HttpErrorResponse } from '@angular/common/http';
import { ClassificationApi, ClassificationModule, ContentClassification, LearningGoal } from '../../../../core/services/classification.api';
import { AuthService } from '../../../../core/services/auth.service';
import { DropdownDefaultsDirective } from '../../../../shared/directives/dropdown-defaults';

@Component({
  selector: 'app-admin-classification',
  standalone: true,
  imports: [ReactiveFormsModule, TranslocoDirective, NgSelectComponent, DropdownDefaultsDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section *transloco="let t" class="space-y-3 rounded-xl border border-[var(--hairline)] bg-[var(--color-surface)] p-4">
      <h3 class="text-sm font-semibold">{{ t('classification.title') }}</h3>
      <p class="text-xs leading-5 text-[var(--color-on-surface-muted)]">{{ t('classification.separateHint') }}</p>
      @if (loading()) {
        <p class="text-sm" role="status">{{ t('classification.loading') }}</p>
      } @else if (assignment(); as item) {
        <label [for]="'learning-goals-' + module() + '-' + id()" class="block text-sm font-medium">{{ t('classification.goals') }}</label>
        <ng-select appDropdownDefaults [labelForId]="'learning-goals-' + module() + '-' + id()"
          [items]="options()" bindLabel="label" bindValue="code" [multiple]="true" [closeOnSelect]="false"
          [formControl]="selection" [placeholder]="t('classification.optionalGoals')" />
        <div class="flex flex-wrap items-center justify-between gap-3">
          <p class="text-xs text-[var(--color-on-surface-muted)]">{{ t('classification.basisLabel') }}: {{ t('classification.basis.' + (item.levelBasis || 'UNREVIEWED')) }}</p>
          <button type="button" class="btn-secondary btn-secondary-compact" [disabled]="busy() || blocked() || loading()" (click)="save()">{{ t('classification.saveGoals') }}</button>
        </div>
        @if (item.evidence) {
          <details class="text-xs leading-5 text-[var(--color-on-surface-muted)]">
            <summary class="cursor-pointer">{{ t('classification.evidence') }}</summary>
            <p class="mt-2 whitespace-pre-line">{{ item.evidence }}</p>
          </details>
        }
      }
      @if (error()) { <p class="text-sm text-[var(--color-danger-600)]" role="alert">{{ t(error()) }}</p> }
      @if (saved()) { <p class="text-sm text-[var(--color-success-700)]" role="status">{{ t('classification.saved') }}</p> }
      @if (!loading() && !assignment()) {
        <button type="button" class="btn-secondary btn-secondary-compact" (click)="reload.update(increment)">{{ t('classification.retry') }}</button>
      }
    </section>
  `,
})
export class AdminClassification {
  readonly module = input.required<ClassificationModule>();
  readonly id = input.required<string | number>();
  readonly blocked = input(false);
  private readonly api = inject(ClassificationApi);
  private readonly auth = inject(AuthService);
  private readonly i18n = inject(TranslocoService);
  private readonly destroy = inject(DestroyRef);
  readonly selection = new FormControl<string[]>([], { nonNullable: true });
  readonly assignment = signal<ContentClassification | null>(null);
  readonly goals = signal<LearningGoal[]>([]);
  readonly language = signal(this.i18n.getActiveLang());
  readonly options = computed(() => this.goals().map(goal => ({ ...goal, label: this.language() === 'vi' ? goal.nameVi : goal.nameEn })));
  readonly loading = signal(false);
  readonly busy = signal(false);
  readonly error = signal('');
  readonly saved = signal(false);
  readonly reload = signal(0);
  readonly increment = (value: number) => value + 1;
  constructor() {
    this.i18n.langChanges$.pipe(takeUntilDestroyed()).subscribe(lang => this.language.set(lang));
    effect(onCleanup => {
      const module = this.module();
      const id = this.id();
      this.auth.authRevision();
      this.reload();
      this.assignment.set(null);
      this.selection.setValue([]);
      this.error.set('');
      this.saved.set(false);
      this.loading.set(true);
      const request = forkJoin({ metadata: this.api.metadata(module), assignment: this.api.assignment(module, id) })
        .pipe(takeUntilDestroyed(this.destroy)).subscribe({
          next: result => {
            this.goals.set(result.metadata.goals);
            this.assignment.set(result.assignment);
            this.selection.setValue(result.assignment.goalCodes);
            this.loading.set(false);
          },
          error: () => { this.loading.set(false); this.error.set('classification.loadError'); },
        });
      onCleanup(() => request.unsubscribe());
    });
    effect(() => {
      if (this.busy() || this.blocked() || this.loading()) this.selection.disable({ emitEvent: false });
      else this.selection.enable({ emitEvent: false });
    });
  }
  save(): void {
    const assignment = this.assignment();
    if (!assignment || this.busy() || this.blocked() || this.loading()) return;
    const module = this.module();
    const id = this.id();
    const revision = this.auth.authRevision();
    this.busy.set(true);
    this.saved.set(false);
    this.error.set('');
    this.api.save(module, id, this.selection.value, assignment.version).pipe(takeUntilDestroyed(this.destroy)).subscribe({
      next: result => {
        this.busy.set(false);
        if (revision !== this.auth.authRevision() || module !== this.module() || id !== this.id()) return;
        this.assignment.set(result);
        this.selection.setValue(result.goalCodes);
        this.saved.set(true);
      },
      error: (error: HttpErrorResponse) => {
        this.busy.set(false);
        if (revision !== this.auth.authRevision() || module !== this.module() || id !== this.id()) return;
        this.error.set(error.status === 409 ? 'classification.conflict' : 'classification.saveError');
        if (error.status === 409) this.assignment.set(null);
      },
    });
  }
}
