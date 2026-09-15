import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { TranslocoDirective } from '@jsverse/transloco';
import { AdminVocabularySetService } from '../../services/admin-vocabulary-set.service';
import { AdminCategoryService } from '../../services/admin-category.service';
import { AdminVocabularySetResponse, VocabularySetCreateRequest } from '../../dto/admin-vocabulary-set.dto';
import { AdminPaginationComponent } from '../../components/admin-pagination/admin-pagination';
import { AdminConfirmDialogComponent } from '../../components/admin-confirm-dialog/admin-confirm-dialog';
import { ToastService } from '../../../../shared/services/toast.service';
import { AdminI18nService } from '../../services/admin-i18n.service';
import { FileUploadComponent } from '../../../../shared/components/file-upload/file-upload.component';
import { API_CONFIG } from '../../../../core/config/api.config';

const LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'] as const;

@Component({
  selector: 'app-admin-vocabulary-sets-page',
  standalone: true,
  imports: [FormsModule, RouterLink, TranslocoDirective, AdminPaginationComponent, AdminConfirmDialogComponent, FileUploadComponent],
  templateUrl: './admin-vocabulary-sets-page.html',
  styleUrl: '../../styles/admin-shells.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AdminVocabularySetsPageComponent {
  private readonly vocabSetService = inject(AdminVocabularySetService);
  private readonly categoryService = inject(AdminCategoryService);
  private readonly toast = inject(ToastService);
  private readonly i18n = inject(AdminI18nService);
  private readonly destroyRef = inject(DestroyRef);

  readonly levels = LEVELS;

  fullUrl(path: string | null): string {
    if (!path) return '';
    if (path.startsWith('http')) return path;
    return `${API_CONFIG.baseUrl}${path}`;
  }

  readonly items = signal<AdminVocabularySetResponse[]>([]);
  readonly loading = signal(true);
  readonly keyword = signal('');
  readonly viewMode = signal<'card' | 'table'>('table');
  readonly page = signal(0);
  readonly totalPages = signal(0);
  readonly totalElements = signal(0);

  readonly categories = signal<{ id: number; name: string }[]>([]);

  readonly showModal = signal(false);
  readonly editingItem = signal<AdminVocabularySetResponse | null>(null);
  readonly saving = signal(false);
  readonly form = signal<VocabularySetCreateRequest>(this.emptyForm());
  readonly selectedCategoryIds = signal<number[]>([]);

  readonly deleteTarget = signal<AdminVocabularySetResponse | null>(null);

  ngOnInit(): void {
    this.loadItems();
    this.loadCategories();
  }

  loadItems(): void {
    this.loading.set(true);
    const sub = this.vocabSetService
      .getAll({ keyword: this.keyword() || undefined, page: this.page(), size: 10 })
      .subscribe({
        next: (res) => {
          const p = res.data!;
          this.items.set(p.items);
          this.totalPages.set(p.totalPages);
          this.totalElements.set(p.totalElements);
          this.loading.set(false);
        },
        error: (err) => {
          this.toast.error(err?.error?.message ?? this.i18n.t('admin.vocabularySets.loadError'));
          this.loading.set(false);
        },
      });
    this.destroyRef.onDestroy(() => sub.unsubscribe());
  }

  private loadCategories(): void {
    const sub = this.categoryService.getAll({ page: 0, size: 100 }).subscribe({
      next: (res) => this.categories.set(res.data?.items ?? []),
      error: () => this.categories.set([]),
    });
    this.destroyRef.onDestroy(() => sub.unsubscribe());
  }

  onSearch(): void {
    this.page.set(0);
    this.loadItems();
  }

  onPageChange(p: number): void {
    this.page.set(p);
    this.loadItems();
  }

  openCreate(): void {
    this.editingItem.set(null);
    this.form.set(this.emptyForm());
    this.selectedCategoryIds.set([]);
    this.showModal.set(true);
  }

  openEdit(item: AdminVocabularySetResponse): void {
    this.editingItem.set(item);
    this.form.set({
      name: item.name,
      description: item.description ?? '',
      level: item.level ?? undefined,
      plan: item.plan,
      displayOrder: item.displayOrder,
      isPublished: item.isPublished,
      thumbnailUrl: item.thumbnailUrl ?? '',
    });
    this.selectedCategoryIds.set(item.categories.map((c) => c.id));
    this.showModal.set(true);
  }

  closeModal(): void {
    this.showModal.set(false);
  }

  toggleCategory(id: number): void {
    const ids = this.selectedCategoryIds();
    this.selectedCategoryIds.set(ids.includes(id) ? ids.filter((i) => i !== id) : [...ids, id]);
  }

  save(): void {
    const payload = { ...this.form(), categoryIds: this.selectedCategoryIds() };
    this.saving.set(true);
    const editing = this.editingItem();
    const obs = editing ? this.vocabSetService.update(editing.id, payload) : this.vocabSetService.create(payload);
    const sub = obs.subscribe({
      next: () => {
        this.saving.set(false);
        this.closeModal();
        this.toast.success(this.i18n.t(editing ? 'admin.vocabularySets.updatedToast' : 'admin.vocabularySets.createdToast'));
        this.loadItems();
      },
      error: (err) => {
        this.saving.set(false);
        this.toast.error(err?.error?.message ?? this.i18n.t('admin.vocabularySets.saveError'));
      },
    });
    this.destroyRef.onDestroy(() => sub.unsubscribe());
  }

  confirmDelete(item: AdminVocabularySetResponse): void {
    this.deleteTarget.set(item);
  }

  onDeleteConfirmed(): void {
    const target = this.deleteTarget();
    if (!target) return;
    const sub = this.vocabSetService.delete(target.id).subscribe({
      next: () => {
        this.deleteTarget.set(null);
        this.toast.success(this.i18n.t('admin.common.deletedSuccess'));
        this.loadItems();
      },
      error: (err) => this.toast.error(err?.error?.message ?? this.i18n.t('admin.vocabularySets.deleteError')),
    });
    this.destroyRef.onDestroy(() => sub.unsubscribe());
  }

  restore(item: AdminVocabularySetResponse): void {
    const sub = this.vocabSetService.restore(item.id).subscribe({
      next: () => {
        this.toast.success(this.i18n.t('admin.common.restoredSuccess'));
        this.loadItems();
      },
      error: (err) => this.toast.error(err?.error?.message ?? this.i18n.t('admin.vocabularySets.restoreError')),
    });
    this.destroyRef.onDestroy(() => sub.unsubscribe());
  }

  private emptyForm(): VocabularySetCreateRequest {
    return { name: '', description: '', plan: 'FREE', displayOrder: 0, isPublished: false, thumbnailUrl: '' };
  }
}
