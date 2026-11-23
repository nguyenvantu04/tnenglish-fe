import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { TranslocoPipe } from '@jsverse/transloco';
import { finalize } from 'rxjs';
import { FileUploadService } from '../../../core/services/file-upload.service';
import { API_CONFIG } from '../../../core/config/api.config';
import { SpinnerComponent } from '../spinner/spinner.component';
import { StrokeIcon } from '../stroke-icon/stroke-icon';

@Component({
  selector: 'app-file-upload',
  standalone: true,
  imports: [SpinnerComponent, FormsModule, TranslocoPipe, StrokeIcon],
  template: `
    <div class="space-y-3" [attr.aria-busy]="uploading()">
      @if (showLabel()) {
        <p class="text-sm font-medium text-[var(--color-on-surface)]">{{ label() }}</p>
      }
      <div
        class="flex rounded-xl bg-[var(--color-surface-muted)] p-1"
        role="group"
        [attr.aria-label]="label()"
      >
        <button
          type="button"
          class="media-source-option"
          [attr.aria-pressed]="mode() === 'upload'"
          [disabled]="disabled() || uploading()"
          (click)="mode.set('upload')"
        >
          <app-stroke-icon name="upload" iconClass="h-4 w-4" />{{ 'common.upload' | transloco }}
        </button>
        <button
          type="button"
          class="media-source-option"
          [attr.aria-pressed]="mode() === 'url'"
          [disabled]="disabled() || uploading()"
          (click)="mode.set('url')"
        >
          <app-stroke-icon name="image" iconClass="h-4 w-4" />{{
            'mediaInput.pasteUrl' | transloco
          }}
        </button>
      </div>
      @if (mode() === 'upload') {
        <input
          #fileInput
          type="file"
          class="sr-only"
          tabindex="-1"
          [accept]="accept()"
          [attr.aria-label]="label()"
          [disabled]="disabled() || uploading()"
          (change)="onFileSelected($event)"
        />
        <button
          type="button"
          class="flex min-h-10 w-full items-center justify-center gap-2 rounded-xl border border-dashed border-[var(--color-outline)] bg-[var(--color-surface)] px-4 py-3 text-sm font-medium text-[var(--color-brand-700)] disabled:cursor-not-allowed disabled:opacity-50"
          [disabled]="disabled() || uploading()"
          (click)="fileInput.click()"
        >
          @if (uploading()) {
            <app-spinner size="sm" />
          } @else {
            <app-stroke-icon name="upload" iconClass="h-4 w-4" />
          }
          {{ (uploading() ? 'mediaInput.uploading' : 'mediaInput.chooseFile') | transloco }}
        </button>
        <p class="text-xs text-[var(--color-on-surface-muted)]">
          {{ 'mediaInput.fileHint' | transloco: { types: formatLabel(), size: maxMb() } }}
        </p>
      } @else {
        <input
          type="url"
          class="field-control"
          [attr.aria-label]="label()"
          [placeholder]="'common.urlPlaceholder' | transloco"
          [ngModel]="currentUrl() ?? ''"
          [ngModelOptions]="{ standalone: true }"
          (ngModelChange)="onUrlInput($event)"
          [maxlength]="maxLength()"
          [disabled]="disabled() || uploading()"
        />
      }
      @if (currentUrl()) {
        <div class="flex min-w-0 items-center gap-3">
          @if (isImage()) {
            <img
              [src]="fullUrl(currentUrl()!)"
              [alt]="label()"
              class="h-20 w-20 rounded-xl border border-[var(--hairline)] object-contain"
            />
          }
          <span class="min-w-0 flex-1 break-all text-xs text-[var(--color-on-surface-muted)]">{{
            currentUrl()
          }}</span>
          <button
            type="button"
            class="relative grid h-8 w-8 shrink-0 place-items-center rounded-lg text-[var(--color-danger-600)] hover:bg-[var(--color-danger-50)] before:absolute before:-inset-1"
            [attr.aria-label]="'common.remove' | transloco"
            [disabled]="disabled() || uploading()"
            (click)="urlChange.emit(null)"
          >
            <app-stroke-icon name="x" iconClass="h-4 w-4" />
          </button>
        </div>
      }
      @if (error()) {
        <p class="text-xs text-[var(--color-danger-600)]" role="alert">{{ error() | transloco }}</p>
      }
    </div>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FileUploadComponent {
  private readonly uploadService = inject(FileUploadService);
  private readonly destroyRef = inject(DestroyRef);
  readonly label = input.required<string>();
  readonly accept = input('image/jpeg,image/png,image/gif,image/webp');
  readonly showLabel = input(true);
  readonly folder = input('general');
  readonly maxMb = input(9);
  readonly maxLength = input(500);
  readonly disabled = input(false);
  readonly currentUrl = input<string | null>(null);
  readonly urlChange = output<string | null>();
  readonly busyChange = output<boolean>();
  readonly uploading = signal(false);
  readonly error = signal('');
  readonly mode = signal<'upload' | 'url'>('upload');

  isImage(): boolean {
    return this.accept().startsWith('image');
  }
  formatLabel(): string {
    return this.isImage() ? 'JPEG, PNG, GIF, WebP' : 'MP3, WAV, OGG';
  }

  fullUrl(path: string): string {
    return path.startsWith('/uploads/')
      ? `${new URL(API_CONFIG.baseUrl, location.origin).origin}${path}`
      : path;
  }

  onFileSelected(event: Event): void {
    const el = event.target as HTMLInputElement;
    const file = el.files?.[0];
    el.value = '';
    if (!file || this.disabled() || this.uploading()) return;
    this.error.set('');
    if (!file.size || file.size > this.maxMb() * 1024 * 1024) {
      this.error.set('mediaInput.invalidSize');
      return;
    }
    if (
      !this.accept()
        .split(',')
        .some((type) => type.trim() === file.type)
    ) {
      this.error.set('mediaInput.invalidType');
      return;
    }
    this.uploading.set(true);
    this.busyChange.emit(true);
    this.uploadService
      .upload(file, this.folder())
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => {
          this.uploading.set(false);
          this.busyChange.emit(false);
        }),
      )
      .subscribe({
        next: (res) => {
          const url = res.data?.url;
          if (!url || this.fullUrl(url).length > this.maxLength()) {
            this.error.set('mediaInput.uploadFailed');
            return;
          }
          this.urlChange.emit(this.fullUrl(url));
        },
        error: () => this.error.set('mediaInput.uploadFailed'),
      });
  }

  onUrlInput(value: string): void {
    this.error.set('');
    this.urlChange.emit(value.trim() || null);
  }
}
