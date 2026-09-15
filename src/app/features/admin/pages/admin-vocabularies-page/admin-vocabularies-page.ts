import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { Observable } from 'rxjs';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { TranslocoDirective } from '@jsverse/transloco';
import { AdminVocabularyService } from '../../services/admin-vocabulary.service';
import { AdminWordSetService } from '../../services/admin-word-set.service';
import { AdminVocabularyResponse, PartOfSpeech, VocabularyCreateRequest, VocabularyImportError, VocabularyImportResponse } from '../../dto/admin-vocabulary.dto';
import { ApiResponse } from '../../../../core/dto/api-response.dto';
import { PageResponse } from '../../../../core/dto/page-response.dto';
import { AdminConfirmDialogComponent } from '../../components/admin-confirm-dialog/admin-confirm-dialog';
import { AdminPaginationComponent } from '../../components/admin-pagination/admin-pagination';
import { ToastService } from '../../../../shared/services/toast.service';
import { AdminI18nService } from '../../services/admin-i18n.service';

type Level = 'A1' | 'A2' | 'B1' | 'B2' | 'C1' | 'C2';
type ImportFileType = 'csv' | 'excel';

@Component({
  selector: 'app-admin-vocabularies-page',
  standalone: true,
  imports: [FormsModule, RouterLink, TranslocoDirective, AdminConfirmDialogComponent, AdminPaginationComponent],
  templateUrl: './admin-vocabularies-page.html',
  styleUrl: '../../styles/admin-shells.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AdminVocabulariesPageComponent {
  private readonly service = inject(AdminVocabularyService);
  private readonly wordSetService = inject(AdminWordSetService);
  private readonly route = inject(ActivatedRoute);
  private readonly toast = inject(ToastService);
  private readonly i18n = inject(AdminI18nService);
  private readonly destroyRef = inject(DestroyRef);

  readonly page = signal<PageResponse<AdminVocabularyResponse> | undefined>(undefined);
  readonly loading = signal(true);
  readonly currentPage = signal(0);
  readonly wordSetId = signal<number | null>(null);
  readonly wordSetName = signal('');
  readonly vocabularySetId = signal<number | null>(null);
  readonly vocabularySetName = signal('');
  readonly keyword = signal('');

  readonly levels: Level[] = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];
  readonly partsOfSpeech: PartOfSpeech[] = [
    'NOUN', 'VERB', 'ADJECTIVE', 'ADVERB', 'PREPOSITION',
    'CONJUNCTION', 'PRONOUN', 'DETERMINER', 'INTERJECTION', 'PHRASAL_VERB',
  ];

  readonly showForm = signal(false);
  readonly editingItem = signal<AdminVocabularyResponse | null>(null);
  readonly formWord = signal('');
  readonly formMeaning = signal('');
  readonly formPronunciation = signal('');
  readonly formExample = signal('');
  readonly formPartOfSpeech = signal<PartOfSpeech | ''>('');
  readonly formLevel = signal<Level | ''>('');

  readonly deleteTarget = signal<AdminVocabularyResponse | null>(null);

  readonly showImportDialog = signal(false);
  readonly selectedFile = signal<File | null>(null);
  readonly importResult = signal<VocabularyImportResponse | null>(null);
  readonly importing = signal(false);

  ngOnInit(): void {
    const sub = this.route.queryParams.subscribe((params) => {
      const wordSetId = params['wordSetId'] ? Number(params['wordSetId']) : null;
      const vocabularySetId = params['vocabularySetId'] ? Number(params['vocabularySetId']) : null;
      const previousWordSetId = this.wordSetId();

      if (previousWordSetId !== wordSetId) {
        this.currentPage.set(0);
        this.keyword.set('');
        this.page.set(undefined);
        this.showImportDialog.set(false);
        this.selectedFile.set(null);
        this.importResult.set(null);
      }

      this.wordSetId.set(wordSetId);
      this.wordSetName.set(params['wordSetName'] ? String(params['wordSetName']) : '');
      this.vocabularySetId.set(vocabularySetId);
      this.vocabularySetName.set(params['vocabularySetName'] ? String(params['vocabularySetName']) : '');

      if (wordSetId) this.loadData();
      else this.loading.set(false);
    });
    this.destroyRef.onDestroy(() => sub.unsubscribe());
  }

  search(): void {
    this.currentPage.set(0);
    this.loadData();
  }

  loadData(): void {
    const wsId = this.wordSetId();
    if (!wsId) return;
    this.loading.set(true);
    this.service.getAll({
      keyword: this.keyword() || undefined,
      wordSetId: wsId,
      page: this.currentPage(),
      size: 10,
    }).subscribe({
      next: (res) => {
        this.page.set(res.data);
        if (res.data?.items?.length) {
          const firstItem = res.data.items[0];
          if (!this.wordSetName()) this.wordSetName.set(firstItem.wordSetName);
          if (!this.vocabularySetName()) this.vocabularySetName.set(firstItem.vocabularySetName);
          if (!this.vocabularySetId()) this.vocabularySetId.set(firstItem.vocabularySetId);
        }
        this.loading.set(false);
      },
      error: (err) => {
        this.toast.error(err?.error?.message ?? this.i18n.t('admin.vocabularies.loadError'));
        this.loading.set(false);
      },
    });
  }

  onPageChange(p: number): void {
    this.currentPage.set(p);
    this.loadData();
  }

  openCreateForm(): void {
    this.editingItem.set(null);
    this.formWord.set('');
    this.formMeaning.set('');
    this.formPronunciation.set('');
    this.formExample.set('');
    this.formPartOfSpeech.set('');
    this.formLevel.set('');
    this.showForm.set(true);
  }

  openEditForm(item: AdminVocabularyResponse): void {
    this.editingItem.set(item);
    this.formWord.set(item.word);
    this.formMeaning.set(item.meaning);
    this.formPronunciation.set(item.pronunciation ?? '');
    this.formExample.set(item.exampleSentence ?? '');
    this.formPartOfSpeech.set(item.partOfSpeech ?? '');
    this.formLevel.set(item.level ?? '');
    this.showForm.set(true);
  }

  saveForm(): void {
    const payload: VocabularyCreateRequest = {
      word: this.formWord(),
      meaning: this.formMeaning(),
      pronunciation: this.formPronunciation() || undefined,
      exampleSentence: this.formExample() || undefined,
      partOfSpeech: (this.formPartOfSpeech() as PartOfSpeech) || undefined,
      level: (this.formLevel() as Level) || undefined,
      wordSetId: this.wordSetId()!,
    };
    const editing = this.editingItem();
    const obs = editing ? this.service.update(editing.id, payload) : this.service.create(payload);
    obs.subscribe({
      next: () => {
        this.showForm.set(false);
        this.toast.success(this.i18n.t('admin.common.save'));
        this.loadData();
      },
      error: (err) => this.toast.error(err?.error?.message ?? this.i18n.t('admin.vocabularies.saveError')),
    });
  }

  confirmDelete(item: AdminVocabularyResponse): void {
    this.deleteTarget.set(item);
  }

  doDelete(): void {
    const t = this.deleteTarget();
    if (!t) return;
    this.service.delete(t.id).subscribe({
      next: () => {
        this.deleteTarget.set(null);
        this.toast.success(this.i18n.t('admin.common.deletedSuccess'));
        this.loadData();
      },
      error: (err) => this.toast.error(err?.error?.message ?? this.i18n.t('admin.vocabularies.deleteError')),
    });
  }

  doRestore(item: AdminVocabularyResponse): void {
    this.service.restore(item.id).subscribe({
      next: () => {
        this.toast.success(this.i18n.t('admin.common.restoredSuccess'));
        this.loadData();
      },
      error: (err) => this.toast.error(err?.error?.message ?? this.i18n.t('admin.vocabularies.restoreError')),
    });
  }

  openImportDialog(): void {
    this.selectedFile.set(null);
    this.importResult.set(null);
    this.showImportDialog.set(true);
  }

  onFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    if (input.files?.length) {
      this.selectedFile.set(input.files[0]);
      this.importResult.set(null);
    }
  }

  selectedImportType(): ImportFileType | null {
    const file = this.selectedFile();
    if (!file) return null;
    const filename = file.name.toLowerCase();
    if (filename.endsWith('.csv')) return 'csv';
    if (filename.endsWith('.xlsx') || filename.endsWith('.xls')) return 'excel';
    return null;
  }

  selectedImportTypeLabel(): string {
    const type = this.selectedImportType();
    if (type === 'csv') return 'CSV';
    if (type === 'excel') return 'Excel';
    return this.i18n.t('admin.vocabularies.unknownFileType');
  }

  doImport(): void {
    const wordSetId = this.wordSetId();
    const file = this.selectedFile();
    const importType = this.selectedImportType();
    if (!wordSetId || !file) return;
    if (!importType) {
      this.toast.error(this.i18n.t('admin.vocabularies.unsupportedImportFile'));
      return;
    }

    this.importing.set(true);
    const request: Observable<ApiResponse<VocabularyImportResponse>> = importType === 'excel'
      ? this.wordSetService.importExcel(wordSetId, file)
      : this.wordSetService.importCsv(wordSetId, file);

    request.subscribe({
      next: (res) => {
        this.importing.set(false);
        if (res.data) {
          this.importResult.set(res.data);
          this.selectedFile.set(null); // clear so the import button disables; user closes & re-opens dialog to import more
          this.toast.success(this.i18n.t('admin.vocabularies.importSuccess', { imported: res.data.imported, total: res.data.totalRows }));
          this.loadData();
        }
      },
      error: (err) => {
        this.importing.set(false);
        this.toast.error(err?.error?.message ?? this.i18n.t('admin.vocabularies.importError'));
      },
    });
  }

  formatImportError(error: VocabularyImportError): string {
    if (typeof error === 'string') return error;
    const row = error.rowError ? `${this.i18n.t('admin.vocabularies.row')} ${error.rowError}: ` : '';
    const word = error.wordError?.word ? ` (${error.wordError.word})` : '';
    return `${row}${error.message}${word}`;
  }

  downloadErrorReport(): void {
    const reportUrl = this.importResult()?.errorDownLoadUrl;
    if (!reportUrl) return;

    this.wordSetService.downloadImportErrorReport(reportUrl).subscribe({
      next: (blob) => this.triggerDownload(blob, 'import_errors.xlsx'),
      error: (err) => this.toast.error(err?.error?.message ?? this.i18n.t('admin.vocabularies.errorReportDownloadError')),
    });
  }

  private triggerDownload(blob: Blob, fileName: string): void {
    const url = window.URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = fileName;
    anchor.click();
    window.URL.revokeObjectURL(url);
  }

  closeImportDialog(): void {
    this.showImportDialog.set(false);
    this.selectedFile.set(null);
    this.importResult.set(null);
  }

  /** Allow user to pick another file for import without closing the whole dialog (keeps context) */
  prepareAnotherImport(): void {
    this.importResult.set(null);
    this.selectedFile.set(null);
  }
}
