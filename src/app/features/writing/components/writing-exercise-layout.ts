import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { StrokeIcon } from '../../../shared/components/stroke-icon/stroke-icon';
import { Copy, WritingDocument } from '../api/writing.models';

/** Presentation only: accepts either a published document or an unsaved admin draft. */
@Component({
  selector: 'app-writing-exercise-layout',
  standalone: true,
  imports: [TranslocoDirective, StrokeIcon],
  templateUrl: './writing-exercise-layout.html',
  styleUrl: '../writing.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WritingExerciseLayout {
  readonly document = input<WritingDocument | null>(null);
  private readonly i18n = inject(TranslocoService);
  copy(value: Copy) {
    return this.i18n.getActiveLang() === 'en' ? value.en || value.vi : value.vi || value.en;
  }
}
