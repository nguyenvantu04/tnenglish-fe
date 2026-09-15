import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslocoDirective } from '@jsverse/transloco';
import { AdminCategoryService } from '../../services/admin-category.service';
import { AdminCategoryResponse, CategoryCreateRequest } from '../../dto/admin-category.dto';
import { PageResponse } from '../../../../core/dto/page-response.dto';
import { AdminConfirmDialogComponent } from '../../components/admin-confirm-dialog/admin-confirm-dialog';
import { AdminPaginationComponent } from '../../components/admin-pagination/admin-pagination';
import { ToastService } from '../../../../shared/services/toast.service';
import { AdminI18nService } from '../../services/admin-i18n.service';

@Component({
  selector: 'app-admin-categories-page',
  standalone: true,
  imports: [FormsModule, TranslocoDirective, AdminConfirmDialogComponent, AdminPaginationComponent],
  templateUrl: './admin-categories-page.html',
  styleUrl: '../../styles/admin-shells.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AdminCategoriesPageComponent {
  private readonly service = inject(AdminCategoryService);
  private readonly toast = inject(ToastService);
  private readonly i18n = inject(AdminI18nService);
  private readonly destroyRef = inject(DestroyRef);

  readonly page = signal<PageResponse<AdminCategoryResponse> | undefined>(undefined);
  readonly loading = signal(true);
  readonly currentPage = signal(0);
  readonly keyword = signal('');

  readonly showForm = signal(false);
  readonly editingItem = signal<AdminCategoryResponse | null>(null);
  readonly formName = signal('');
  readonly formDescription = signal('');
  readonly formThumbnailUrl = signal('');

  readonly deleteTarget = signal<AdminCategoryResponse | null>(null);

  ngOnInit(): void {
    this.loadData();
  }

  loadData(): void {
    this.loading.set(true);
    const sub = this.service
      .getAll({ keyword: this.keyword() || undefined, page: this.currentPage(), size: 20 })
      .subscribe({
        next: (res) => { this.page.set(res.data); this.loading.set(false); },
        error: (err) => { this.toast.error(err?.error?.message ?? this.i18n.t('admin.categories.loadError')); this.loading.set(false); },
      });
    this.destroyRef.onDestroy(() => sub.unsubscribe());
  }

  search(): void { this.currentPage.set(0); this.loadData(); }
  onPageChange(p: number): void { this.currentPage.set(p); this.loadData(); }

  openCreateForm(): void {
    this.editingItem.set(null);
    this.formName.set('');
    this.formDescription.set('');
    this.formThumbnailUrl.set('');
    this.showForm.set(true);
  }

  openEditForm(item: AdminCategoryResponse): void {
    this.editingItem.set(item);
    this.formName.set(item.name);
    this.formDescription.set(item.description ?? '');
    this.formThumbnailUrl.set(item.thumbnailUrl ?? '');
    this.showForm.set(true);
  }

  saveForm(): void {
    const payload: CategoryCreateRequest = {
      name: this.formName(),
      description: this.formDescription() || undefined,
      thumbnailUrl: this.formThumbnailUrl() || undefined,
    };
    const editing = this.editingItem();
    const obs = editing ? this.service.update(editing.id, payload) : this.service.create(payload);
    obs.subscribe({
      next: () => { this.showForm.set(false); this.toast.success(this.i18n.t('admin.categories.saved')); this.loadData(); },
      error: (err) => this.toast.error(err?.error?.message ?? this.i18n.t('admin.categories.saveError')),
    });
  }

  confirmDelete(item: AdminCategoryResponse): void { this.deleteTarget.set(item); }

  doDelete(): void {
    const target = this.deleteTarget();
    if (!target) return;
    this.service.delete(target.id).subscribe({
      next: () => { this.deleteTarget.set(null); this.toast.success(this.i18n.t('admin.common.deletedSuccess')); this.loadData(); },
      error: (err) => { this.deleteTarget.set(null); this.toast.error(err?.error?.message ?? this.i18n.t('admin.categories.deleteError')) },
    });
  }

  doRestore(item: AdminCategoryResponse): void {
    this.service.restore(item.id).subscribe({
      next: () => { this.toast.success(this.i18n.t('admin.common.restoredSuccess')); this.loadData(); },
      error: (err) => this.toast.error(err?.error?.message ?? this.i18n.t('admin.categories.restoreError')),
    });
  }
}
