import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  effect,
  computed,
  untracked,
  HostListener,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { DialogModule } from 'primeng/dialog';
import { ButtonModule } from 'primeng/button';
import { StrokeIcon } from '../../../shared/components/stroke-icon/stroke-icon';
import { ToastService } from '../../../shared/services/toast.service';
import { WordlistApi } from '../api/wordlist.api';
import { BatchImportResponse, PersonalWordSet } from '../api/wordlist.models';
import { FormsModule } from '@angular/forms';
import { NgSelectComponent, NgOptionComponent } from '@ng-select/ng-select';
import { DropdownDefaultsDirective } from '../../../shared/directives/dropdown-defaults';
import { wordImageUrl } from '../services/word-image-url';
import { AuthService } from '../../../core/services/auth.service';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subscription } from 'rxjs';
import {
  ParsedExcelResult,
  downloadWordlistTemplate,
  parseWordlistFile,
  WORDLIST_COLUMNS,
} from '../services/wordlist-excel';

type ImportStep = 'upload' | 'parsing' | 'preview' | 'importing';

@Component({
  selector: 'app-wordlist-import-dialog',
  standalone: true,
  imports: [
    TranslocoDirective,
    DialogModule,
    ButtonModule,
    StrokeIcon,
    FormsModule,
    NgSelectComponent,
    NgOptionComponent,
    DropdownDefaultsDirective,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './wordlist-import-dialog.html',
  styleUrl: './wordlist-import-dialog.css',
})
export class WordlistImportDialog {
  readonly visible = input(false);
  readonly setId = input<number | null>(null);
  readonly sets = input<PersonalWordSet[]>([]);
  readonly targetSetId = signal<number | null>(null);
  readonly columns = WORDLIST_COLUMNS;
  readonly wordImage = wordImageUrl;
  readonly failedImages = signal<ReadonlySet<number>>(new Set());
  readonly missingMeanings = computed(
    () => this.parsedData()?.validRows.filter((row) => !row.meaning).length ?? 0,
  );
  readonly targetSelect = viewChild<NgSelectComponent>('targetSelect');
  readonly selectKey = (event: KeyboardEvent) =>
    event.key !== 'Escape' || !!this.targetSelect()?.isOpen();
  private returnFocus: HTMLElement | null = null;
  readonly closed = output<void>();
  readonly imported = output<BatchImportResponse>();

  private readonly api = inject(WordlistApi);
  private readonly toast = inject(ToastService);
  private readonly transloco = inject(TranslocoService);
  private readonly auth = inject(AuthService);
  private readonly destroy = inject(DestroyRef);
  private request?: Subscription;
  private generation = 0;

  constructor() {
    effect(() => {
      this.auth.authRevision();
      this.visible();
      this.setId();
      untracked(() => {
        this.generation++;
        this.request?.unsubscribe();
        this.reset();
        this.targetSetId.set(this.setId());
        if (
          this.visible() &&
          document.activeElement instanceof HTMLElement &&
          !document.activeElement.closest('[role="dialog"]')
        )
          this.returnFocus = document.activeElement;
      });
    });
    this.destroy.onDestroy(() => {
      this.generation++;
      this.request?.unsubscribe();
    });
  }

  readonly fileInput = viewChild<ElementRef<HTMLInputElement>>('fileInputEl');

  readonly step = signal<ImportStep>('upload');
  readonly isDragging = signal(false);
  readonly parsedData = signal<ParsedExcelResult | null>(null);
  readonly previewLimited = computed(() => (this.parsedData()?.parsedRows.length ?? 0) > 50);
  readonly parseError = signal<string | null>(null);
  readonly importing = signal(false);

  @HostListener('document:keydown.escape', ['$event'])
  onEscape(event: Event): void {
    if (!this.visible() || this.importing() || event.defaultPrevented) return;
    event.preventDefault();
    this.close();
  }

  close(): void {
    if (this.importing()) return;
    this.generation++;
    this.reset();
    this.closed.emit();
    setTimeout(
      () => this.returnFocus?.isConnected && this.returnFocus.focus({ preventScroll: true }),
    );
  }

  downloadTemplate(type: 'xlsx' | 'csv'): void {
    downloadWordlistTemplate(type, this.transloco.getActiveLang());
  }

  triggerFileInput(): void {
    this.fileInput()?.nativeElement.click();
  }

  onDragOver(event: DragEvent): void {
    event.preventDefault();
    event.stopPropagation();
    this.isDragging.set(true);
  }

  onDragLeave(event: DragEvent): void {
    event.preventDefault();
    event.stopPropagation();
    this.isDragging.set(false);
  }

  onDrop(event: DragEvent): void {
    event.preventDefault();
    event.stopPropagation();
    this.isDragging.set(false);
    const files = event.dataTransfer?.files;
    if (files && files.length > 0) {
      void this.handleFile(files[0]);
    }
  }

  onFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    if (input.files && input.files.length > 0) {
      void this.handleFile(input.files[0]);
      input.value = '';
    }
  }

  private async handleFile(file: File): Promise<void> {
    if (this.importing() || !this.visible()) return;
    const generation = ++this.generation;
    const validExts = /\.(xlsx|xls|csv)$/i;
    if (!validExts.test(file.name)) {
      this.parseError.set(this.transloco.translate('wordlist.import.unsupportedFormat'));
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      this.parseError.set(this.transloco.translate('wordlist.import.fileTooLarge'));
      return;
    }

    this.parseError.set(null);
    this.step.set('parsing');

    try {
      const result = await parseWordlistFile(file);
      if (generation !== this.generation || !this.visible()) return;
      this.parsedData.set(result);
      this.step.set('preview');
    } catch (err: unknown) {
      if (generation !== this.generation || !this.visible()) return;
      const msg = err instanceof Error ? err.message : 'UNKNOWN';
      this.step.set('upload');
      if (msg === 'EXCEEDS_500_LIMIT') {
        this.parseError.set(this.transloco.translate('wordlist.import.limit500'));
      } else if (msg === 'NO_DATA' || msg === 'NO_ROWS' || msg === 'FILE_EMPTY') {
        this.parseError.set(this.transloco.translate('wordlist.import.noData'));
      } else if (msg === 'MISSING_WORD_COLUMN' || msg === 'DUPLICATE_COLUMNS') {
        this.parseError.set(this.transloco.translate('wordlist.import.headerError'));
      } else {
        this.parseError.set(this.transloco.translate('wordlist.import.parseError'));
      }
    }
  }

  confirmImport(): void {
    const data = this.parsedData();
    if (!data || data.validRows.length === 0 || this.importing()) return;

    this.importing.set(true);
    this.step.set('importing');

    const generation = this.generation;
    this.request = this.api
      .importBatch({ items: data.validRows }, this.targetSetId())
      .pipe(takeUntilDestroyed(this.destroy))
      .subscribe({
        next: (res) => {
          if (generation !== this.generation) return;
          this.importing.set(false);
          this.toast.success(
            this.transloco.translate('wordlist.import.successToast', {
              created: res.createdCount,
              updated: res.updatedCount,
              skipped: res.skippedCount,
            }),
          );
          this.imported.emit(res);
          this.close();
        },
        error: () => {
          this.importing.set(false);
          this.step.set('preview');
          this.toast.error(this.transloco.translate('wordlist.import.failedToast'));
        },
      });
  }

  imageFailed(rowNumber: number): void {
    this.failedImages.update((rows) => new Set(rows).add(rowNumber));
  }

  chooseAnotherFile(): void {
    this.generation++;
    this.reset();
  }

  private reset(): void {
    this.step.set('upload');
    this.failedImages.set(new Set());
    this.isDragging.set(false);
    this.parsedData.set(null);
    this.parseError.set(null);
    this.importing.set(false);
  }
}
