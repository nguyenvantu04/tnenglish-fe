import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  ViewChild,
  inject,
  signal,
} from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { PageNavigation } from '../../../../shared/navigation/page-navigation';
import { Subscription, of, switchMap } from 'rxjs';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { DropdownDefaultsDirective } from '../../../../shared/directives/dropdown-defaults';
import { FormsModule } from '@angular/forms';
import { TranslocoDirective } from '@jsverse/transloco';
import { NgSelectComponent } from '@ng-select/ng-select';
import { AdminDictationService } from '../../services/admin-dictation.service';
import { AdminTopicsApi } from '../../services/admin-topics.api';
import { AdminClassification } from '../../components/admin-classification/admin-classification';
import { AdminTopicAssignment } from '../../components/admin-topic-assignment/admin-topic-assignment';
import {
  AdminDictationLessonAutoCreateRequest,
  AdminDictationLessonManualCreateRequest,
  AdminDictationLessonResponse,
  AdminDictationLessonUpdateRequest,
  DictationLevel,
  DictationSentenceRequest,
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
const ALLOWED_AUDIO_MIMES = new Set([
  'audio/mpeg',
  'audio/mp3',
  'audio/wav',
  'audio/x-wav',
  'audio/wave',
  'audio/ogg',
  'audio/mp4',
  'audio/x-m4a',
  'audio/m4a',
  'audio/webm',
]);
const ALLOWED_AUDIO_EXT = /\.(mp3|wav|ogg|m4a|mp4|webm)$/i;

export interface EditableSentenceRow {
  startTime: number;
  endTime: number;
  transcript: string;
  audioUrl: string | null;
}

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
    AdminClassification,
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
  private previewStopTimer: ReturnType<typeof setInterval> | null = null;
  private previewAudio: HTMLAudioElement | null = null;
  private readonly navigation = inject(PageNavigation);

  @ViewChild('lessonAudioEl') lessonAudioEl?: ElementRef<HTMLAudioElement>;

  constructor() {
    this.navigation.panel('create', this.showForm, false);
    this.navigation.panel('delete', this.deleteTarget, null);
    this.destroyRef.onDestroy(() => this.stopPreview());
  }

  readonly levelOptions = LEVEL_OPTIONS;

  /** Chủ đề cho dropdown. */
  readonly categoryOptions = signal<Array<{ id: number; name: string }>>([]);

  /** Chủ đề đang chọn trong form tạo bài. */
  readonly formCategoryId = signal<number | null>(null);

  readonly page = signal<PageResponse<AdminDictationLessonResponse> | undefined>(undefined);
  readonly loading = signal(true);
  readonly currentPage = signal(0);
  readonly pageSize = signal(20);

  // Create form (3 modes: youtube, audio auto-sub, manual sentence-by-sentence)
  readonly showForm = signal(false);
  readonly submitting = signal(false);
  readonly sourceMode = signal<'youtube' | 'audio' | 'manual'>('youtube');
  readonly audioFile = signal<File | null>(null);
  readonly formYoutubeUrl = signal('');
  readonly formTitle = signal('');
  readonly formDescription = signal('');
  readonly formLevel = signal<DictationLevel>(null);
  readonly manualSentences = signal<EditableSentenceRow[]>([]);

  // Detail & Sentence editor modal
  readonly detailItem = signal<AdminDictationLessonResponse | null>(null);
  readonly editMode = signal(false);
  readonly savingEdit = signal(false);
  readonly uploadingAudio = signal(false);
  readonly uploadingSentenceIndex = signal<number | null>(null);
  readonly editTitle = signal('');
  readonly editDescription = signal('');
  readonly editYoutubeUrl = signal('');
  readonly editLevel = signal<DictationLevel>(null);
  readonly editSentences = signal<EditableSentenceRow[]>([]);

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
      this.stopPreview();
      this.detailItem.set(null);
      this.editMode.set(false);
      const lesson = Number(params.get('lesson'));
      if (Number.isSafeInteger(lesson) && lesson > 0) {
        this.detailRead = this.service
          .getById(lesson)
          .pipe(takeUntilDestroyed(this.destroyRef))
          .subscribe({
            next: (res) => {
              const data = res.data ?? null;
              this.detailItem.set(data);
              if (data) {
                this.seedEditFromDetail(data);
              }
            },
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

  // ===== Create form =====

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
    this.formDescription.set('');
    this.formLevel.set(null);
    this.formCategoryId.set(null);
    this.manualSentences.set([{ startTime: 0, endTime: 5, transcript: '', audioUrl: null }]);
    this.loadCategories();
    this.showForm.set(true);
  }

  setSourceMode(mode: 'youtube' | 'audio' | 'manual'): void {
    if (this.submitting()) return;
    this.sourceMode.set(mode);
    if (mode === 'manual' && this.manualSentences().length === 0) {
      this.manualSentences.set([{ startTime: 0, endTime: 5, transcript: '', audioUrl: null }]);
    }
  }

  addManualSentence(): void {
    if (this.submitting()) return;
    this.manualSentences.update((rows) => {
      const lastEnd = rows.at(-1)?.endTime ?? 0;
      const start = Number.isFinite(lastEnd) && lastEnd >= 0 ? this.roundTime(lastEnd) : 0;
      return [...rows, { startTime: start, endTime: this.roundTime(start + 5), transcript: '', audioUrl: null }];
    });
  }

  removeManualSentence(index: number): void {
    if (this.submitting()) return;
    this.manualSentences.update((rows) => rows.filter((_, i) => i !== index));
  }

  updateManualSentence(index: number, patch: Partial<EditableSentenceRow>): void {
    this.manualSentences.update((rows) =>
      rows.map((row, i) => (i === index ? { ...row, ...patch } : row)),
    );
  }

  canSubmitCreate(): boolean {
    if (this.submitting()) return false;
    const mode = this.sourceMode();
    if (mode === 'youtube') return Boolean(this.formYoutubeUrl().trim());
    if (mode === 'audio') return Boolean(this.audioFile() && this.formTitle().trim());
    if (!this.formTitle().trim()) return false;
    const rows = this.manualSentences().filter((r) => r.transcript.trim().length > 0);
    return rows.every((r) => this.isValidSentence(r));
  }

  submitCreateAuto(): void {
    if (!this.canSubmitCreate()) return;
    const mode = this.sourceMode();

    if (mode === 'manual') {
      const filled = this.manualSentences().filter((r) => r.transcript.trim().length > 0);
      if (filled.some((r) => !this.isValidSentence(r))) {
        this.toast.error(this.i18n.t('admin.dictation.sentenceInvalid'));
        return;
      }
      const sentences: DictationSentenceRequest[] = filled.map((row, index) => ({
        orderIndex: index,
        startTime: Number(row.startTime),
        endTime: Number(row.endTime),
        transcript: row.transcript.trim(),
        audioUrl: row.audioUrl,
      }));
      const manualPayload: AdminDictationLessonManualCreateRequest = {
        title: this.formTitle().trim(),
        description: this.formDescription().trim() || null,
        youtubeUrl: this.formYoutubeUrl().trim() || null,
        level: this.formLevel(),
        categoryId: null,
        sentences,
      };
      const attachedAudio = this.audioFile();
      this.submitting.set(true);
      this.service
        .createManual(manualPayload, this.formCategoryId())
        .pipe(
          switchMap((res) => {
            const created = res.data;
            if (created && attachedAudio) {
              return this.service.uploadLessonAudio(created.id, attachedAudio);
            }
            return of(res);
          }),
          takeUntilDestroyed(this.destroyRef),
        )
        .subscribe({
          next: (res) => {
            this.submitting.set(false);
            this.showForm.set(false);
            this.toast.success(this.i18n.t('admin.dictation.manualCreated'));
            this.currentPage.set(0);
            this.loadData();
            if (res.data) {
              this.openDetail(res.data);
            }
          },
          error: (err) => {
            this.submitting.set(false);
            this.toast.error(err?.error?.message ?? this.i18n.t('admin.dictation.saveError'));
          },
        });
      return;
    }

    const youtubeUrl = this.formYoutubeUrl().trim();
    const payload: AdminDictationLessonAutoCreateRequest = {
      youtubeUrl,
      title: this.formTitle().trim() || undefined,
      level: this.formLevel(),
      categoryId: null,
    };

    const uploadFile = this.audioFile();
    if (mode === 'audio' && !uploadFile) return;

    this.submitting.set(true);
    const operation =
      mode === 'audio' && uploadFile
        ? this.service.createAudio(
            uploadFile,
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
    const file = this.extractValidAudioFile(event);
    if (!file) return;
    this.audioFile.set(file);
  }

  clearAudioFile(): void {
    this.audioFile.set(null);
  }

  // ===== Detail & Sentence Editor =====

  openDetail(item: AdminDictationLessonResponse): void {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { lesson: item.id },
      queryParamsHandling: 'merge',
    });
  }

  closeDetail(): void {
    this.stopPreview();
    this.editMode.set(false);
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { lesson: null },
      queryParamsHandling: 'merge',
    });
  }

  private seedEditFromDetail(detail: AdminDictationLessonResponse): void {
    this.editTitle.set(detail.title ?? '');
    this.editDescription.set(detail.description ?? '');
    this.editYoutubeUrl.set(detail.youtubeUrl ?? '');
    this.editLevel.set(detail.level ?? null);
    const sorted = [...(detail.sentences ?? [])].sort((a, b) => a.orderIndex - b.orderIndex);
    this.editSentences.set(
      sorted.map((s) => ({
        startTime: s.startTime,
        endTime: s.endTime,
        transcript: s.transcript ?? '',
        audioUrl: s.audioUrl ?? null,
      })),
    );
  }

  startEdit(): void {
    const detail = this.detailItem();
    if (!detail || detail.status === 'PROCESSING') return;
    this.seedEditFromDetail(detail);
    if (this.editSentences().length === 0) {
      this.editSentences.set([{ startTime: 0, endTime: 5, transcript: '', audioUrl: null }]);
    }
    this.editMode.set(true);
  }

  cancelEdit(): void {
    this.stopPreview();
    const detail = this.detailItem();
    if (detail) {
      this.seedEditFromDetail(detail);
    }
    this.editMode.set(false);
  }

  addEditSentence(): void {
    if (this.savingEdit()) return;
    this.editSentences.update((rows) => {
      const lastEnd = rows.at(-1)?.endTime ?? 0;
      const start = Number.isFinite(lastEnd) && lastEnd >= 0 ? this.roundTime(lastEnd) : 0;
      return [...rows, { startTime: start, endTime: this.roundTime(start + 5), transcript: '', audioUrl: null }];
    });
  }

  removeEditSentence(index: number): void {
    if (this.savingEdit()) return;
    this.editSentences.update((rows) => rows.filter((_, i) => i !== index));
  }

  updateEditSentence(index: number, patch: Partial<EditableSentenceRow>): void {
    this.editSentences.update((rows) =>
      rows.map((row, i) => (i === index ? { ...row, ...patch } : row)),
    );
  }

  markSentenceStart(index: number): void {
    const audio = this.lessonAudioEl?.nativeElement;
    if (!audio || !Number.isFinite(audio.currentTime)) return;
    const t = this.roundTime(audio.currentTime);
    const current = this.editSentences()[index];
    const nextEnd = current && current.endTime > t ? current.endTime : this.roundTime(t + 3);
    this.updateEditSentence(index, { startTime: t, endTime: nextEnd });
  }

  markSentenceEnd(index: number): void {
    const audio = this.lessonAudioEl?.nativeElement;
    if (!audio || !Number.isFinite(audio.currentTime)) return;
    const t = this.roundTime(audio.currentTime);
    const current = this.editSentences()[index];
    if (!current || t <= current.startTime) {
      this.toast.error(this.i18n.t('admin.dictation.sentenceInvalid'));
      return;
    }
    this.updateEditSentence(index, { endTime: t });
  }

  previewSentence(row: EditableSentenceRow): void {
    this.stopPreview();
    if (row.audioUrl) {
      const audio = new Audio(this.getFullAssetUrl(row.audioUrl));
      this.previewAudio = audio;
      void audio.play().catch(() => {});
      return;
    }
    const lessonAudio = this.lessonAudioEl?.nativeElement;
    if (!lessonAudio || !Number.isFinite(row.startTime) || !Number.isFinite(row.endTime)) return;
    try {
      lessonAudio.currentTime = Math.max(0, row.startTime);
    } catch {
      return;
    }
    void lessonAudio.play().catch(() => {});
    this.previewStopTimer = setInterval(() => {
      if (lessonAudio.paused || lessonAudio.currentTime >= row.endTime) {
        lessonAudio.pause();
        this.stopPreview();
      }
    }, 40);
  }

  private stopPreview(): void {
    if (this.previewStopTimer) {
      clearInterval(this.previewStopTimer);
      this.previewStopTimer = null;
    }
    if (this.previewAudio) {
      this.previewAudio.pause();
      this.previewAudio = null;
    }
  }

  uploadDetailLessonAudio(event: Event): void {
    const detail = this.detailItem();
    const file = this.extractValidAudioFile(event);
    if (!detail || !file || this.uploadingAudio()) return;

    this.uploadingAudio.set(true);
    this.service
      .uploadLessonAudio(detail.id, file)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (res) => {
          this.uploadingAudio.set(false);
          if (res.data) {
            this.detailItem.set(res.data);
          }
          this.toast.success(this.i18n.t('admin.dictation.lessonAudioUploaded'));
          this.loadData();
        },
        error: (err) => {
          this.uploadingAudio.set(false);
          this.toast.error(err?.error?.message ?? this.i18n.t('admin.dictation.saveError'));
        },
      });
  }

  uploadRowSentenceAudio(index: number, event: Event): void {
    const detail = this.detailItem();
    const file = this.extractValidAudioFile(event);
    if (!detail || !file || this.uploadingSentenceIndex() !== null) return;

    this.uploadingSentenceIndex.set(index);
    this.service
      .uploadSentenceAudio(detail.id, file)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (res) => {
          this.uploadingSentenceIndex.set(null);
          const data = res.data;
          if (data?.audioUrl) {
            const duration =
              Number.isFinite(data.durationSeconds) && data.durationSeconds > 0
                ? this.roundTime(data.durationSeconds)
                : 5;
            this.updateEditSentence(index, {
              audioUrl: data.audioUrl,
              startTime: 0,
              endTime: duration,
            });
            this.toast.success(this.i18n.t('admin.dictation.sentenceAudioUploaded'));
          }
        },
        error: (err) => {
          this.uploadingSentenceIndex.set(null);
          this.toast.error(err?.error?.message ?? this.i18n.t('admin.dictation.saveError'));
        },
      });
  }

  canSaveEdit(): boolean {
    if (this.savingEdit() || !this.editTitle().trim()) return false;
    const rows = this.editSentences();
    return rows.length > 0 && rows.every((r) => this.isValidSentence(r));
  }

  saveEdit(): void {
    const detail = this.detailItem();
    if (!detail || !this.canSaveEdit()) {
      this.toast.error(this.i18n.t('admin.dictation.sentenceInvalid'));
      return;
    }

    const payload: AdminDictationLessonUpdateRequest = {
      title: this.editTitle().trim(),
      description: this.editDescription().trim() || null,
      youtubeUrl: this.editYoutubeUrl().trim(),
      level: this.editLevel(),
      sentences: this.editSentences().map((row, index) => ({
        orderIndex: index,
        startTime: Number(row.startTime),
        endTime: Number(row.endTime),
        transcript: row.transcript.trim(),
        audioUrl: row.audioUrl,
      })),
    };

    this.savingEdit.set(true);
    this.service
      .update(detail.id, payload)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (res) => {
          this.savingEdit.set(false);
          if (res.data) {
            this.detailItem.set(res.data);
            this.seedEditFromDetail(res.data);
          }
          this.editMode.set(false);
          this.toast.success(this.i18n.t('admin.dictation.updatedSuccess'));
          this.loadData();
        },
        error: (err) => {
          this.savingEdit.set(false);
          this.toast.error(err?.error?.message ?? this.i18n.t('admin.dictation.saveError'));
        },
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
        next: (res) => {
          const data = res.data ?? this.detailItem();
          this.detailItem.set(data);
          if (data && !this.editMode()) {
            this.seedEditFromDetail(data);
          }
        },
        error: () => this.detailItem.set(null),
      });
  }

  // ===== Helpers =====

  isValidSentence(row: EditableSentenceRow): boolean {
    const start = Number(row.startTime);
    const end = Number(row.endTime);
    return (
      Number.isFinite(start) &&
      Number.isFinite(end) &&
      start >= 0 &&
      end > start &&
      end <= 86400 &&
      row.transcript.trim().length > 0
    );
  }

  private extractValidAudioFile(event: Event): File | null {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return null;
    const normalizedType = (file.type || '').split(';')[0].trim().toLowerCase();
    const mimeAllowed = normalizedType !== '' && ALLOWED_AUDIO_MIMES.has(normalizedType);
    const extAllowed =
      (normalizedType === '' || normalizedType === 'application/octet-stream') &&
      ALLOWED_AUDIO_EXT.test(file.name);
    if (!file.size || file.size > 20 * 1024 * 1024 || (!mimeAllowed && !extAllowed)) {
      this.toast.error(this.i18n.t('dictationAudio.fileHint'));
      return null;
    }
    return file;
  }

  private roundTime(value: number): number {
    return Math.round(value * 100) / 100;
  }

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
