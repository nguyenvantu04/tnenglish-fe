import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { FormControl } from '@angular/forms';
import { toSignal } from '@angular/core/rxjs-interop';
import { TranslocoDirective } from '@jsverse/transloco';
import { WritingDocument, countWritingWords } from '../api/writing.models';
import { WritingTaskTypesStore } from '../api/writing-task-types.store';
import { WritingExerciseLayout } from './writing-exercise-layout';
import { WritingDraftEditor } from './writing-draft-editor';
import { StrokeIcon } from '../../../shared/components/stroke-icon/stroke-icon';

@Component({
  selector: 'app-writing-admin-preview',
  standalone: true,
  imports: [TranslocoDirective, WritingExerciseLayout, WritingDraftEditor, StrokeIcon],
  template: `
    <section
      *transloco="let t; prefix: 'writing'"
      class="rounded-2xl border border-[var(--hairline)] bg-[var(--color-surface)] p-4 sm:p-6"
    >
      <p class="banner-info" role="status">{{ t('adminPreview') }}</p>
      <header class="workspace-heading">
        <div>
          <div class="flex flex-wrap items-center gap-3">
            <span class="level-badge">{{ document().level }}</span>
            <span class="task-type">{{ taskTypes.label(document().type) }}</span>
          </div>
          <h2 class="mt-3 break-words font-display text-2xl" lang="en">{{ document().title }}</h2>
        </div>
        <button
          type="button"
          class="btn-secondary btn-secondary-compact"
          (click)="editor.setValue('')"
        >
          {{ t('adminPreviewReset') }}
        </button>
      </header>
      <app-writing-exercise-layout [document]="document()">
        <app-writing-draft-editor
          [control]="editor"
          [min]="document().min"
          [max]="document().max"
          [count]="count()"
          [showCopy]="false"
        />
        <div class="submit-row">
          <button type="button" class="btn-primary" disabled>
            {{ t('submit') }}<app-stroke-icon name="arrow-right" iconClass="h-4 w-4" />
          </button>
          <p>{{ t('adminPreviewSubmitHint') }}</p>
        </div>
      </app-writing-exercise-layout>
    </section>
  `,
  styleUrl: '../writing.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WritingAdminPreview {
  readonly taskTypes = inject(WritingTaskTypesStore);
  readonly document = input.required<WritingDocument>();
  readonly editor = new FormControl('', { nonNullable: true });
  private readonly text = toSignal(this.editor.valueChanges, { initialValue: '' });
  readonly count = computed(() => countWritingWords(this.text()));
}
