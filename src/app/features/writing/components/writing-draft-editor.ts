import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { TranslocoDirective } from '@jsverse/transloco';
import { StrokeIcon } from '../../../shared/components/stroke-icon/stroke-icon';

@Component({
  selector: 'app-writing-draft-editor',
  standalone: true,
  imports: [ReactiveFormsModule, TranslocoDirective, StrokeIcon],
  templateUrl: './writing-draft-editor.html',
  styleUrl: '../writing.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WritingDraftEditor {
  readonly control = input.required<FormControl<string>>();
  readonly min = input(0);
  readonly max = input(0);
  readonly count = input(0);
  readonly readonly = input(false);
  readonly copyFeedback = input('');
  readonly showCopy = input(true);
  readonly blurEditor = output<void>();
  readonly copyWriting = output<void>();
}
