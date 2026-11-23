import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { PageNavigation, pageIndex, pageSize } from '../../../../shared/navigation/page-navigation';
import { HttpErrorResponse } from '@angular/common/http';
import { ButtonModule } from 'primeng/button';
import { MessageModule } from 'primeng/message';
import { DialogModule } from 'primeng/dialog';
import { InputTextModule } from 'primeng/inputtext';
import { TextareaModule } from 'primeng/textarea';
import { Subscription } from 'rxjs';
import { AuthService } from '../../../../core/services/auth.service';
import { TranslocoDirective } from '@jsverse/transloco';
import { AdminCategoryService } from '../../services/admin-category.service';
import { AdminCategoryResponse, CategoryCreateRequest } from '../../dto/admin-category.dto';
import { PageResponse } from '../../../../core/dto/page-response.dto';
import { AdminConfirmDialogComponent } from '../../components/admin-confirm-dialog/admin-confirm-dialog';
import { AdminPaginationComponent } from '../../components/admin-pagination/admin-pagination';
import { ToastService } from '../../../../shared/services/toast.service';
import { AdminI18nService } from '../../services/admin-i18n.service';
import {
  AdminActiveFilterChip,
  AdminSearchFiltersComponent,
} from '../../components/admin-search-filters/admin-search-filters';
import { StrokeIcon } from '../../../../shared/components/stroke-icon/stroke-icon';

@Component({
  selector: 'app-admin-categories-page',
  providers: [PageNavigation],
  standalone: true,
  imports: [
    FormsModule,
    TranslocoDirective,
    ButtonModule,
    MessageModule,
    DialogModule,
    InputTextModule,
    TextareaModule,
    AdminConfirmDialogComponent,
    AdminPaginationComponent,
    AdminSearchFiltersComponent,
    StrokeIcon,
  ],
  templateUrl: './admin-categories-page.html',
  styleUrl: '../../styles/admin-shells.css',
  host: { '(document:keydown.escape)': 'onEditorEscape($event)' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AdminCategoriesPageComponent {
  private readonly service = inject(AdminCategoryService);
  private readonly navigation = inject(PageNavigation);
  private restoringList = false;
  private readonly toast = inject(ToastService);
  private readonly i18n = inject(AdminI18nService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly auth = inject(AuthService);
  private activeRevision = this.auth.authRevision();
  private destroyed = false;
  private read?: Subscription;
  private write?: Subscription;
  private readVersion = 0;
  private writeVersion = 0;
  readonly saving = signal(false);
  readonly reloadRequired = signal(false);

  readonly page = signal<PageResponse<AdminCategoryResponse> | undefined>(undefined);
  readonly loading = signal(true);
  readonly currentPage = signal(0);
  readonly pageSize = signal(20);
  readonly keyword = signal('');
  readonly activeFilterChips = computed<AdminActiveFilterChip[]>(() => {
    const keyword = this.keyword().trim();
    return keyword
      ? [{ id: 'keyword', label: this.i18n.t('admin.common.search'), valueLabel: keyword }]
      : [];
  });

  readonly showForm = signal(false);
  readonly editingItem = signal<AdminCategoryResponse | null>(null);
  readonly formName = signal('');
  readonly formDescription = signal('');

  readonly deleteTarget = signal<AdminCategoryResponse | null>(null);

  constructor() {
    this.navigation.panel('editor', this.showForm, false);
    this.navigation.panel('delete', this.deleteTarget, null);
    this.navigation.watch(() => {
      if (this.currentSession() !== null) this.restoreList();
    });
    effect(() => {
      const revision = this.auth.authRevision();
      const authenticated = this.auth.isAuthenticated();
      untracked(() => {
        this.clearSession();
        this.activeRevision = revision;
        if (authenticated) this.restoreList();
      });
    });
    this.destroyRef.onDestroy(() => {
      this.destroyed = true;
      this.clearSession();
    });
  }

  onEditorEscape(event: Event): void {
    if (event.defaultPrevented || !this.showForm() || this.saving()) return;
    this.closeEditor();
    event.preventDefault();
  }

  closeEditor(): void {
    if (this.currentSession() === null || this.saving()) return;
    this.showForm.set(false);
  }

  private currentSession(): number | null {
    if (this.destroyed) return null;
    if (!this.auth.isAuthenticated() || this.auth.authRevision() !== this.activeRevision) {
      this.clearSession();
      return null;
    }
    return this.activeRevision;
  }

  private clearSession(): void {
    ++this.readVersion;
    ++this.writeVersion;
    this.read?.unsubscribe();
    this.write?.unsubscribe();
    this.read = undefined;
    this.write = undefined;
    this.page.set(undefined);
    this.loading.set(false);
    this.saving.set(false);
    this.reloadRequired.set(false);
    this.currentPage.set(0);
    this.keyword.set('');
    this.showForm.set(false);
    this.editingItem.set(null);
    this.formName.set('');
    this.formDescription.set('');
    this.deleteTarget.set(null);
  }

  private restoreList(): void {
    const params = this.navigation.params;
    this.keyword.set(params['keyword'] ?? '');
    this.currentPage.set(pageIndex(params['page']));
    this.pageSize.set(pageSize(params['size']));
    this.restoringList = true;
    try {
      this.loadData();
    } finally {
      this.restoringList = false;
    }
  }

  loadData(): void {
    const revision = this.currentSession();
    if (revision === null || this.saving()) return;
    if (
      !this.restoringList &&
      this.navigation.update({
        keyword: this.keyword().trim() || null,
        page: this.currentPage() || null,
        size: this.pageSize() === 20 ? null : this.pageSize(),
      })
    )
      return;
    this.read?.unsubscribe();
    const version = ++this.readVersion;
    this.page.set(undefined);
    this.loading.set(true);
    this.read = this.service
      .getAll({
        keyword: this.keyword() || undefined,
        page: this.currentPage(),
        size: this.pageSize(),
      })
      .subscribe({
        next: (res) => {
          if (this.currentSession() !== revision || version !== this.readVersion) return;
          this.page.set(res.data);
          this.loading.set(false);
          if (this.reloadRequired()) {
            this.showForm.set(false);
            this.editingItem.set(null);
            this.formName.set('');
            this.formDescription.set('');
            this.deleteTarget.set(null);
            this.reloadRequired.set(false);
          }
        },
        error: (err) => {
          if (this.currentSession() !== revision || version !== this.readVersion) return;
          this.toast.error(err?.error?.message ?? this.i18n.t('admin.categories.loadError'));
          this.loading.set(false);
        },
      });
  }

  private handleWriteError(err: HttpErrorResponse): void {
    if (err.status === 0 || err.status === 408 || err.status === 409 || err.status >= 500) {
      // A read started before the uncertain outcome cannot reconcile that outcome.
      ++this.readVersion;
      this.read?.unsubscribe();
      this.read = undefined;
      this.loading.set(false);
      this.reloadRequired.set(true);
      this.showForm.set(false);
      this.deleteTarget.set(null);
    }
  }

  search(): void {
    if (this.saving()) return;
    this.currentPage.set(0);
    this.loadData();
  }

  resetFilters(): void {
    if (this.saving()) return;
    this.keyword.set('');
    this.search();
  }
  onPageSizeChange(size: number): void {
    if (this.loading() || this.saving() || this.reloadRequired()) return;
    this.pageSize.set(size);
    this.currentPage.set(0);
    this.loadData();
  }

  onPageChange(p: number): void {
    this.currentPage.set(p);
    this.loadData();
  }

  openCreateForm(): void {
    if (this.currentSession() === null || this.saving() || this.reloadRequired()) return;
    this.editingItem.set(null);
    this.formName.set('');
    this.formDescription.set('');
    this.showForm.set(true);
  }

  openEditForm(item: AdminCategoryResponse): void {
    if (this.currentSession() === null || this.saving() || this.reloadRequired()) return;
    this.editingItem.set(item);
    this.formName.set(item.name);
    this.formDescription.set(item.description ?? '');
    this.showForm.set(true);
  }

  saveForm(): void {
    const revision = this.currentSession();
    if (
      revision === null ||
      this.saving() ||
      this.reloadRequired() ||
      !this.showForm() ||
      !this.formName().trim()
    )
      return;
    const version = ++this.writeVersion;
    this.saving.set(true);
    const payload: CategoryCreateRequest = {
      name: this.formName(),
      description: this.formDescription() || undefined,
    };
    const editing = this.editingItem();
    const obs = editing ? this.service.update(editing.id, payload) : this.service.create(payload);
    this.write = obs.subscribe({
      next: () => {
        if (this.currentSession() !== revision || version !== this.writeVersion) return;
        this.saving.set(false);
        this.showForm.set(false);
        this.toast.success(this.i18n.t('admin.categories.saved'));
        this.loadData();
      },
      error: (err) => {
        if (this.currentSession() !== revision || version !== this.writeVersion) return;
        this.saving.set(false);
        this.handleWriteError(err);
        this.toast.error(err?.error?.message ?? this.i18n.t('admin.categories.saveError'));
      },
    });
  }

  confirmDelete(item: AdminCategoryResponse): void {
    if (this.currentSession() === null || this.saving() || this.reloadRequired()) return;
    this.deleteTarget.set(item);
  }

  doDelete(): void {
    const revision = this.currentSession();
    const target = this.deleteTarget();
    if (revision === null || !target || this.saving() || this.reloadRequired()) return;
    const version = ++this.writeVersion;
    this.saving.set(true);
    this.write = this.service.delete(target.id).subscribe({
      next: () => {
        if (this.currentSession() !== revision || version !== this.writeVersion) return;
        this.saving.set(false);
        this.deleteTarget.set(null);
        this.toast.success(this.i18n.t('admin.common.deletedSuccess'));
        this.loadData();
      },
      error: (err) => {
        if (this.currentSession() !== revision || version !== this.writeVersion) return;
        this.saving.set(false);
        this.handleWriteError(err);
        this.deleteTarget.set(null);
        this.toast.error(err?.error?.message ?? this.i18n.t('admin.categories.deleteError'));
      },
    });
  }
}
