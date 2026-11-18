import { ChangeDetectionStrategy, Component, input, output, signal, OnInit } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { Toast } from '../../models/toast.model';

@Component({
  selector: 'app-toast',
  standalone: true,
  imports: [TranslocoPipe],
  templateUrl: './toast.component.html',
  styleUrl: './toast.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ToastComponent implements OnInit {
  readonly toast = input.required<Toast>();
  readonly dismiss = output<string>();
  readonly exiting = signal(false);

  ngOnInit(): void {
    requestAnimationFrame(() => this.exiting.set(false));
  }

  close(): void {
    this.exiting.set(true);
    setTimeout(() => this.dismiss.emit(this.toast().id), 280);
  }
}
