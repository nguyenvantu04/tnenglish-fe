import { ChangeDetectionStrategy, Component, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslocoPipe } from '@jsverse/transloco';
import { FileUploadService } from '../../../core/services/file-upload.service';
import { API_CONFIG } from '../../../core/config/api.config';
import { SpinnerComponent } from '../spinner/spinner.component';

@Component({
  selector: 'app-file-upload',
  standalone: true,
  imports: [SpinnerComponent, FormsModule, TranslocoPipe],
  template: `
    <div class="space-y-2">
      <label class="block text-2xs font-bold uppercase tracking-[0.14em] text-[var(--color-on-surface-muted)]">{{
        label()
      }}</label>

      <!-- Image preview -->
      @if (currentUrl() && isImage()) {
        <div class="relative inline-block">
          <img
            [src]="fullUrl(currentUrl()!)"
            [alt]="label()"
            class="h-24 w-24 rounded-xl object-cover border border-[var(--hairline)] shadow-sm"
          />
          <button
            type="button"
            [attr.aria-label]="'common.remove' | transloco"
            (click)="clear()"
            class="absolute -right-1.5 -top-1.5 grid h-5 w-5 place-items-center rounded-full bg-[var(--color-danger-600)] text-white shadow-sm hover:bg-[var(--color-danger-700)] transition"
          >
            <svg
              class="h-3 w-3"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="3"
              stroke-linecap="round"
            >
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>
      }

      <!-- Audio preview -->
      @if (currentUrl() && !isImage()) {
        <div class="flex items-center gap-2">
          <div
            class="flex items-center gap-2 rounded-xl border border-[var(--hairline)] bg-[var(--color-surface)] px-3 py-2 text-xs text-[var(--color-on-surface-muted)]"
          >
            <svg
              class="h-4 w-4 shrink-0"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              stroke-linejoin="round"
            >
              <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
              <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
              <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
            </svg>
            <span class="max-w-[180px] truncate">{{ currentUrl() }}</span>
          </div>
          <button
            type="button"
            [attr.aria-label]="'common.remove' | transloco"
            (click)="clear()"
            class="grid h-6 w-6 shrink-0 place-items-center rounded-full text-[var(--color-danger-600)] hover:bg-[var(--color-danger-50)] transition"
          >
            <svg
              class="h-3.5 w-3.5"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2.5"
              stroke-linecap="round"
            >
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>
      }

      <!-- Upload + URL input row -->
      <div class="flex items-center gap-2">
        <label
          class="inline-flex min-h-9 shrink-0 cursor-pointer items-center rounded-lg border border-dashed border-[var(--color-outline)] bg-[var(--color-surface)] px-3 py-2 text-xs font-semibold text-[var(--color-on-surface-muted)] transition hover:border-[var(--color-brand-500)] hover:text-[var(--color-brand-600)]"
        >
          @if (uploading()) {
            <app-spinner size="sm" />
          } @else {
            <span class="flex items-center gap-1.5">
              <svg
                class="h-3.5 w-3.5"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="2"
                stroke-linecap="round"
                stroke-linejoin="round"
              >
                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                <polyline points="17 8 12 3 7 8" />
                <line x1="12" y1="3" x2="12" y2="15" />
              </svg>
              {{ 'common.upload' | transloco }}
            </span>
          }
          <input
            type="file"
            class="hidden"
            [accept]="accept()"
            (change)="onFileSelected($event)"
            [disabled]="uploading()"
          />
        </label>
        <span class="text-xs text-[var(--color-on-surface-muted)]">{{
          'common.orLower' | transloco
        }}</span>
        <input
          type="url"
          class="field-control min-h-9 min-w-0 flex-1 rounded-lg px-2.5 py-1.5 text-xs"
          [placeholder]="'common.urlPlaceholder' | transloco"
          [ngModel]="currentUrl() ?? ''"
          (ngModelChange)="onUrlInput($event)"
        />
      </div>

      @if (error()) {
        <p class="text-xs text-[var(--color-danger-600)]">{{ error() }}</p>
      }
    </div>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FileUploadComponent {
  private readonly uploadService = inject(FileUploadService);

  readonly label = input('File');
  readonly accept = input('image/*');
  readonly folder = input('general');
  readonly currentUrl = input<string | null>(null);
  readonly urlChange = output<string | null>();

  readonly uploading = signal(false);
  readonly error = signal('');

  isImage(): boolean {
    return this.accept().startsWith('image');
  }

  fullUrl(path: string): string {
    if (path.startsWith('http')) return path;
    return `${API_CONFIG.baseUrl}${path}`;
  }

  onFileSelected(event: Event): void {
    const el = event.target as HTMLInputElement;
    const file = el.files?.[0];
    if (!file) return;
    el.value = '';

    this.uploading.set(true);
    this.error.set('');

    this.uploadService.upload(file, this.folder()).subscribe({
      next: (res) => {
        if (res.data) this.urlChange.emit(res.data.url);
        this.uploading.set(false);
      },
      error: (err) => {
        this.error.set(err?.error?.message ?? 'Upload thất bại');
        this.uploading.set(false);
      },
    });
  }

  onUrlInput(value: string): void {
    this.urlChange.emit(value || null);
  }

  clear(): void {
    this.urlChange.emit(null);
  }
}
