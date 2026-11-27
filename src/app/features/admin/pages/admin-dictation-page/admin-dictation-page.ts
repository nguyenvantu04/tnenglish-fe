import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { PageNavigation } from '../../../../shared/navigation/page-navigation';
import { Subscription } from 'rxjs';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { DropdownDefaultsDirective } from '../../../../shared/directives/dropdown-defaults';
import { FormsModule } from '@angular/forms';
import { TranslocoDirective } from '@jsverse/transloco';
import { NgSelectComponent } from '@ng-select/ng-select';
import { AdminDictationService } from '../../services/admin-dictation.service';
import { AdminTopicsApi } from '../../services/admin-topics.api';
import { AdminTopicAssignment } from '../../components/admin-topic-assignment/admin-topic-assignment';
import {
  AdminDictationLessonAutoCreateRequest,
  AdminDictationLessonResponse,
  DictationLevel,
} from '../../dto/admin-dictation.dto';
import { PageResponse } from '../../../../core/dto/page-response.dto';
import { API_CONFIG } from '../../../../core/config/api.config';
import { AdminConfirmDialogComponent } from '../../components/admin-confirm-dialog/admin-confirm-dialog';
import { AdminPaginationComponent } from '../../components/admin-pagination/admin-pagination';
import { ToastService } from '../../../../shared/services/toast.service';
import {
  VideoNotificationResponse,
  VideoNotificationWebSocketService,
} from '../../../../core/services/video-notification-websocket.service';
import { AdminI18nService } from '../../services/admin-i18n.service';
import { AdminSearchFiltersComponent } from '../../components/admin-search-filters/admin-search-filters';
import { StrokeIcon } from '../../../../shared/components/stroke-icon/stroke-icon';

const LEVEL_OPTIONS: Exclude<DictationLevel, null>[] = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];

@Component({
  selector: 'app-admin-dictation-page',
  providers: [PageNavigation],
  standalone: true,
  imports: [
    DropdownDefaultsDirective,
    FormsModule,
    TranslocoDirective,
    NgSelectComponent,
    AdminConfirmDialogComponent,
    AdminPaginationComponent,
    AdminSearchFiltersComponent,
    StrokeIcon,
    AdminTopicAssignment,
  ],
  templateUrl: './admin-dictation-page.html',
  styleUrl: '../../styles/admin-shells.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AdminDictationPageComponent {
  private readonly service = inject(AdminDictationService);
  private readonly categoryService = inject(AdminTopicsApi);
  private readonly toast = inject(ToastService);
  private readonly videoNotifications = inject(VideoNotificationWebSocketService);
  private readonly i18n = inject(AdminI18nService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private detailRead?: Subscription;
  private listRead?: Subscription;
  private readonly navigation = inject(PageNavigation);

  constructor() {
    this.navigation.panel('create', this.showForm, false);
    this.navigation.panel('delete', this.deleteTarget, null);
  }

  readonly levelOptions = LEVEL_OPTIONS;

  /** Chủ đề cho dropdown (bảng categories). */
  readonly categoryOptions = signal<Array<{ id: number; name: string }>>([]);

  /** Chủ đề đang chọn trong form tạo bài. */
  readonly formCategoryId = signal<number | null>(null);

  readonly page = signal<PageResponse<AdminDictationLessonResponse> | undefined>(undefined);
  readonly loading = signal(true);
  readonly currentPage = signal(0);
  readonly pageSize = signal(20);

  // Create-auto form
  readonly showForm = signal(false);
  readonly submitting = signal(false);
  readonly sourceMode = signal<'youtube' | 'audio'>('youtube');
  readonly audioFile = signal<File | null>(null);
  readonly formYoutubeUrl = signal('');
  readonly formTitle = signal('');
  readonly formLevel = signal<DictationLevel>(null);

  // Detail modal
  readonly detailItem = signal<AdminDictationLessonResponse | null>(null);

  readonly deleteTarget = signal<AdminDictationLessonResponse | null>(null);

  ngOnInit(): void {
    this.videoNotifications.connect();
    this.videoNotifications.notifications$
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((notification) => this.handleVideoNotification(notification));
    this.destroyRef.onDestroy(() => this.videoNotifications.disconnect());
    this.route.queryParamMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((params) => {
      const page = Number(params.get('page'));
      const size = Number(params.get('size'));
      this.currentPage.set(Number.isSafeInteger(page) && page >= 0 ? page : 0);
      this.pageSize.set([10, 20, 50].includes(size) ? size : 20);
      this.loadData();
      this.detailRead?.unsubscribe();
      this.detailItem.set(null);
      const lesson = Number(params.get('lesson'));
      if (Number.isSafeInteger(lesson) && lesson > 0) {
        this.detailRead = this.service
          .getById(lesson)
          .pipe(takeUntilDestroyed(this.destroyRef))
          .subscribe({
            next: (res) => this.detailItem.set(res.data ?? null),
            error: (err) =>
              this.toast.error(err?.error?.message ?? this.i18n.t('admin.dictation.loadError')),
          });
      }
    });
  }

  private navigateList(page: number, size: number): void {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { page: page || null, size, lesson: null },
      queryParamsHandling: 'merge',
    });
  }

  loadData(): void {
    this.listRead?.unsubscribe();
    this.loading.set(true);
    this.listRead = this.service
      .getAll({ page: this.currentPage(), size: this.pageSize() })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (res) => {
          this.page.set(res.data);
          this.loading.set(false);
        },
        error: (err) => {
          this.toast.error(err?.error?.message ?? this.i18n.t('admin.dictation.loadError'));
          this.loading.set(false);
        },
      });
  }

  refresh(): void {
    this.loadData();
  }

  onPageSizeChange(size: number): void {
    if (this.loading()) return;
    this.navigateList(0, size);
  }

  onPageChange(p: number): void {
    this.navigateList(p, this.pageSize());
  }

  // ===== Create auto =====

  /** Nạp danh sách chủ đề cho dropdown (chỉ gọi khi mở form). */
  private loadCategories(): void {
    this.categoryService
      .all('dictation')
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (res) =>
          this.categoryOptions.set(
            res
              .filter((item) => item.active)
              .map((item: { id: number; name: string }) => ({
                id: item.id,
                name: item.name,
              })),
          ),
        error: () => this.categoryOptions.set([]),
      });
  }

  openCreateForm(): void {
    this.sourceMode.set('youtube');
    this.audioFile.set(null);
    this.formYoutubeUrl.set('');
    this.formTitle.set('');
    this.formLevel.set(null);
    this.formCategoryId.set(null);
    this.loadCategories();
    this.showForm.set(true);
  }

  submitCreateAuto(): void {
    const youtubeUrl = this.formYoutubeUrl().trim();
    if (this.submitting()) return;
    if (this.sourceMode() === 'youtube' && !youtubeUrl) return;
    if (this.sourceMode() === 'audio' && (!this.audioFile() || !this.formTitle().trim())) return;

    const payload: AdminDictationLessonAutoCreateRequest = {
      youtubeUrl,
      title: this.formTitle().trim() || undefined,
      level: this.formLevel(),
      categoryId: null,
    };

    this.submitting.set(true);
    const operation =
      this.sourceMode() === 'audio'
        ? this.service.createAudio(
            this.audioFile()!,
            this.formTitle().trim(),
            this.formLevel(),
            null,
            this.formCategoryId(),
          )
        : this.service.createAuto(payload, this.formCategoryId());
    operation.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        this.submitting.set(false);
        this.showForm.set(false);
        this.toast.success(this.i18n.t('admin.dictation.created'));
        this.currentPage.set(0);
        this.loadData();
      },
      error: (err) => {
        this.submitting.set(false);
        this.toast.error(err?.error?.message ?? this.i18n.t('admin.dictation.saveError'));
      },
    });
  }

  selectAudio(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    if (
      !file.size ||
      file.size > 20 * 1024 * 1024 ||
      ![
        'audio/mpeg',
        'audio/wav',
        'audio/x-wav',
        'audio/ogg',
        'audio/mp4',
        'audio/x-m4a',
        'audio/webm',
      ].includes(file.type)
    ) {
      this.toast.error(this.i18n.t('dictationAudio.fileHint'));
      return;
    }
    this.audioFile.set(file);
  }

  // ===== Detail =====

  openDetail(item: AdminDictationLessonResponse): void {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { lesson: item.id },
      queryParamsHandling: 'merge',
    });
  }

  closeDetail(): void {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { lesson: null },
      queryParamsHandling: 'merge',
    });
  }

  // ===== Status =====

  publish(item: AdminDictationLessonResponse): void {
    this.service.updateStatus(item.id, 'PUBLISHED').subscribe({
      next: () => {
        this.toast.success(this.i18n.t('admin.dictation.publishedSuccess'));
        this.loadData();
      },
      error: (err) =>
        this.toast.error(err?.error?.message ?? this.i18n.t('admin.common.actionError')),
    });
  }

  unpublish(item: AdminDictationLessonResponse): void {
    this.service.updateStatus(item.id, 'DRAFT').subscribe({
      next: () => {
        this.toast.success(this.i18n.t('admin.dictation.unpublishedSuccess'));
        this.loadData();
      },
      error: (err) =>
        this.toast.error(err?.error?.message ?? this.i18n.t('admin.common.actionError')),
    });
  }

  // ===== Delete =====

  confirmDelete(item: AdminDictationLessonResponse): void {
    this.deleteTarget.set(item);
  }

  doDelete(): void {
    const target = this.deleteTarget();
    if (!target) return;
    this.service.delete(target.id).subscribe({
      next: () => {
        this.deleteTarget.set(null);
        this.toast.success(this.i18n.t('admin.dictation.deleted'));
        this.loadData();
      },
      error: (err) =>
        this.toast.error(err?.error?.message ?? this.i18n.t('admin.common.actionError')),
    });
  }

  // ===== WebSocket notifications =====

  private handleVideoNotification(notification: VideoNotificationResponse): void {
    if (notification.status === 'COMPLETED') {
      this.toast.success(notification.message || this.i18n.t('admin.dictation.videoCompleted'));
    } else {
      this.toast.error(notification.message || this.i18n.t('admin.dictation.videoFailed'));
    }

    this.loadData();
    if (this.detailItem()?.id === notification.lessonId) {
      this.refreshDetail(notification.lessonId);
    }
  }

  private refreshDetail(lessonId: number): void {
    this.service
      .getById(lessonId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (res) => this.detailItem.set(res.data ?? this.detailItem()),
        error: () => this.detailItem.set(null),
      });
  }

  // ===== Helpers =====

  formatStatus(status: string): string {
    return this.i18n.formatStatus(status);
  }

  statusBadgeClass(status: string): string {
    switch (status) {
      case 'PUBLISHED':
        return 'bg-[var(--color-success-100)] text-[var(--color-success-700)]';
      case 'DRAFT':
        return 'bg-[var(--color-warning-100)] text-[var(--color-warning-700)]';
      case 'PROCESSING':
        return 'bg-[var(--color-info-100)] text-[var(--color-info-700)]';
      case 'FAILED':
        return 'bg-[var(--color-danger-100)] text-[var(--color-danger-600)]';
      default:
        return 'bg-[var(--color-surface-muted)] text-[var(--color-on-surface-muted)]';
    }
  }

  getFullAssetUrl(relativePath: string | null): string {
    if (!relativePath) return '';
    if (relativePath.startsWith('http')) return relativePath;
    const cleanPath = relativePath.replace(/\\/g, '/').replace(/^uploads\//i, '');
    return `${API_CONFIG.baseUrl}/uploads/${cleanPath}`;
  }
}
