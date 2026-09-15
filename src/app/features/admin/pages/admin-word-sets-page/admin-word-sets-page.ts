import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { TranslocoDirective } from '@jsverse/transloco';
import { AdminWordSetService } from '../../services/admin-word-set.service';
import { AdminWordSetResponse, WordSetCreateRequest } from '../../dto/admin-word-set.dto';
import { PageResponse } from '../../../../core/dto/page-response.dto';
import { AdminConfirmDialogComponent } from '../../components/admin-confirm-dialog/admin-confirm-dialog';
import { AdminPaginationComponent } from '../../components/admin-pagination/admin-pagination';
import { ToastService } from '../../../../shared/services/toast.service';
import { AdminI18nService } from '../../services/admin-i18n.service';

@Component({
  selector: 'app-admin-word-sets-page',
  standalone: true,
  imports: [FormsModule, RouterLink, TranslocoDirective, AdminConfirmDialogComponent, AdminPaginationComponent],
  templateUrl: './admin-word-sets-page.html',
  styleUrl: '../../styles/admin-shells.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AdminWordSetsPageComponent {
  private readonly service = inject(AdminWordSetService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);
  private readonly i18n = inject(AdminI18nService);
  private readonly destroyRef = inject(DestroyRef);

  readonly page = signal<PageResponse<AdminWordSetResponse> | undefined>(undefined);
  readonly loading = signal(true);
  readonly viewMode = signal<'card' | 'table'>('table');
  readonly currentPage = signal(0);
  readonly vocabularySetId = signal<number | null>(null);
  readonly vocabularySetName = signal('');

  readonly showForm = signal(false);
  readonly editingItem = signal<AdminWordSetResponse | null>(null);
  readonly formName = signal('');
  readonly formDescription = signal('');
  readonly formDisplayOrder = signal<number | undefined>(undefined);

  readonly deleteTarget = signal<AdminWordSetResponse | null>(null);

  ngOnInit(): void {
    const sub = this.route.queryParams.subscribe((params) => {
      const id = params['vocabularySetId'] ? Number(params['vocabularySetId']) : null;
      const name = params['vocabularySetName'] ? String(params['vocabularySetName']) : '';
      const previousId = this.vocabularySetId();

      if (previousId !== id) {
        this.currentPage.set(0);
        this.page.set(undefined);
      }

      this.vocabularySetId.set(id);
      this.vocabularySetName.set(name);
      if (id) this.loadData();
      else this.loading.set(false);
    });
    this.destroyRef.onDestroy(() => sub.unsubscribe());
  }

  loadData(): void {
    const vocabSetId = this.vocabularySetId();
    if (!vocabSetId) return;
    this.loading.set(true);
    this.service.getAll({ vocabularySetId: vocabSetId, page: this.currentPage(), size: 20 }).subscribe({
      next: (res) => {
        this.page.set(res.data);
        if (res.data?.items?.length && !this.vocabularySetName()) {
          this.vocabularySetName.set(res.data.items[0].vocabularySetName);
        }
        this.loading.set(false);
      },
      error: (err) => {
        this.toast.error(err?.error?.message ?? this.i18n.t('admin.wordSets.loadError'));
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
    this.formName.set('');
    this.formDescription.set('');
    this.formDisplayOrder.set(undefined);
    this.showForm.set(true);
  }

  openEditForm(item: AdminWordSetResponse): void {
    this.editingItem.set(item);
    this.formName.set(item.name);
    this.formDescription.set(item.description ?? '');
    this.formDisplayOrder.set(item.displayOrder);
    this.showForm.set(true);
  }

  saveForm(openVocabAfterCreate = false): void {
    const payload: WordSetCreateRequest = {
      name: this.formName(),
      description: this.formDescription() || undefined,
      vocabularySetId: this.vocabularySetId()!,
      displayOrder: this.formDisplayOrder(),
    };
    const editing = this.editingItem();
    const obs = editing ? this.service.update(editing.id, payload) : this.service.create(payload);
    obs.subscribe({
      next: (res) => {
        this.showForm.set(false);

        if (!editing && openVocabAfterCreate && res.data?.id) {
          this.toast.success(this.i18n.t('admin.wordSets.createdAddToast'));
          this.router.navigate(['/admin/vocabularies'], {
            queryParams: {
              wordSetId: res.data.id,
              wordSetName: res.data.name,
              vocabularySetId: this.vocabularySetId(),
              vocabularySetName: this.vocabularySetName() || res.data.vocabularySetName,
            },
          });
          return;
        }

        this.toast.success(this.i18n.t('admin.wordSets.savedToast'));
        this.loadData();
      },
      error: (err) => this.toast.error(err?.error?.message ?? this.i18n.t('admin.wordSets.saveError')),
    });
  }

  confirmDelete(item: AdminWordSetResponse): void {
    this.deleteTarget.set(item);
  }

  doDelete(): void {
    const target = this.deleteTarget();
    if (!target) return;
    this.service.delete(target.id).subscribe({
      next: () => {
        this.deleteTarget.set(null);
        this.toast.success(this.i18n.t('admin.common.deletedSuccess'));
        this.loadData();
      },
      error: (err) => this.toast.error(err?.error?.message ?? this.i18n.t('admin.wordSets.deleteError')),
    });
  }

  doRestore(item: AdminWordSetResponse): void {
    this.service.restore(item.id).subscribe({
      next: () => {
        this.toast.success(this.i18n.t('admin.common.restoredSuccess'));
        this.loadData();
      },
      error: (err) => this.toast.error(err?.error?.message ?? this.i18n.t('admin.wordSets.restoreError')),
    });
  }
}
