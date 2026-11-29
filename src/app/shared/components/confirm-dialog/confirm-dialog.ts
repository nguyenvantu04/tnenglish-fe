import { DOCUMENT } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  Injectable,
  inject,
  signal,
  viewChild,
  ElementRef,
} from '@angular/core';
import { DialogModule } from 'primeng/dialog';
import { ButtonModule } from 'primeng/button';

interface Confirmation {
  title: string;
  message: string;
  confirmLabel: string;
  cancelLabel: string;
  danger?: boolean;
}

/** Provide per page: pending answers cannot outlive the page that requested them. */
@Injectable()
export class ConfirmationService {
  readonly request = signal<Confirmation | null>(null);
  private resolve: ((answer: boolean) => void) | null = null;
  private readonly document = inject(DOCUMENT);
  private opener: Element | null = null;
  get pending(): boolean {
    return this.request() !== null;
  }

  constructor() {
    inject(DestroyRef).onDestroy(() => this.finish(false));
  }

  ask(request: Confirmation): Promise<boolean> {
    // Do not replace an unresolved action with a second action/navigation.
    if (this.pending) return Promise.resolve(false);
    this.opener = this.document.activeElement;
    const answer = new Promise<boolean>((resolve) => {
      this.resolve = resolve;
    });
    this.request.set(request);
    return answer;
  }

  finish(answer: boolean): void {
    const resolve = this.resolve;
    this.resolve = null;
    this.request.set(null);
    resolve?.(answer);
  }

  restoreFocus(panel: Element | null): void {
    const opener = this.opener;
    setTimeout(() => {
      const active = this.document.activeElement;
      if (
        opener instanceof HTMLElement &&
        opener.isConnected &&
        (!active || active === this.document.body || !!panel?.contains(active))
      ) {
        opener.focus({ preventScroll: true });
      }
    }, 0);
  }
}

@Component({
  selector: 'app-confirm-dialog',
  standalone: true,
  imports: [DialogModule, ButtonModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (confirmation.request(); as request) {
      <p-dialog
        [visible]="true"
        [header]="request.title"
        appendTo="body"
        [modal]="true"
        [draggable]="false"
        [resizable]="false"
        [closable]="false"
        [dismissableMask]="false"
        [closeOnEscape]="false"
        [focusTrap]="true"
        [focusOnShow]="false"
        [blockScroll]="true"
        [motionOptions]="{ disabled: true }"
        [maskMotionOptions]="{ disabled: true }"
        [pt]="{ root: { 'aria-describedby': descriptionId } }"
        [style]="{
          width: '32rem',
          maxWidth: 'calc(100vw - 2rem)',
          maxHeight: 'calc(100dvh - 2rem)',
        }"
        (onShow)="focusCancel()"
        (visibleChange)="!$event && finish(false)"
      >
        <p [id]="descriptionId" class="text-sm leading-6 text-[var(--color-on-surface-muted)]">
          {{ request.message }}
        </p>
        <ng-template #footer>
          <div class="flex w-full flex-wrap justify-end gap-3">
            <button
              #cancelButton
              pButton
              type="button"
              severity="secondary"
              [outlined]="true"
              (click)="finish(false)"
            >
              {{ request.cancelLabel }}
            </button>
            <button
              pButton
              type="button"
              [severity]="request.danger ? 'danger' : 'primary'"
              (click)="finish(true)"
            >
              {{ request.confirmLabel }}
            </button>
          </div>
        </ng-template>
      </p-dialog>
    }
  `,
  host: { '(document:keydown.escape)': 'escape($event)' },
})
export class ConfirmDialog {
  readonly confirmation = inject(ConfirmationService);
  readonly descriptionId = `confirmation-${crypto.randomUUID()}`;
  private readonly cancelButton = viewChild<ElementRef<HTMLButtonElement>>('cancelButton');
  private panel: Element | null = null;

  focusCancel(): void {
    const button = this.cancelButton()?.nativeElement;
    this.panel = button?.closest('[role="dialog"]') ?? null;
    button?.focus();
  }
  finish(answer: boolean): void {
    this.confirmation.finish(answer);
    this.confirmation.restoreFocus(this.panel);
  }
  escape(event: Event): void {
    if (!this.confirmation.pending || event.defaultPrevented) return;
    event.preventDefault();
    this.finish(false);
  }
}
