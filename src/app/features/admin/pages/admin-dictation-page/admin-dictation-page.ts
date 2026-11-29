import { DOCUMENT } from '@angular/common';
import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  DestroyRef,
  ElementRef,
  HostListener,
  ViewChild,
  computed,
  inject,
  signal,
} from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { Subscription, of, switchMap } from 'rxjs';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { TranslocoDirective } from '@jsverse/transloco';
import { NgSelectComponent } from '@ng-select/ng-select';
import { ButtonModule } from 'primeng/button';
import { MenuItem } from 'primeng/api';
import { DialogModule } from 'primeng/dialog';
import { PageNavigation } from '../../../../shared/navigation/page-navigation';
import { DropdownDefaultsDirective } from '../../../../shared/directives/dropdown-defaults';
import { AdminDictationService } from '../../services/admin-dictation.service';
import { AdminTopicsApi } from '../../services/admin-topics.api';
import { AdminClassification } from '../../components/admin-classification/admin-classification';
import {
  AdminAudioQuality,
  SentenceTimingProposal,
} from '../../components/admin-audio-quality/admin-audio-quality';
import { audioPublishMessage } from '../../components/admin-audio-quality/audio-quality-presentation';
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
import { StrokeIcon } from '../../../../shared/components/stroke-icon/stroke-icon';
import { AdminSharedPractice } from '../../components/admin-shared-practice/admin-shared-practice';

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
const ALLOWED_IMAGE_MIMES = new Set(['image/png', 'image/jpeg', 'image/jpg', 'image/webp']);
const ALLOWED_IMAGE_EXT = /\.(png|jpe?g|webp)$/i;
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

export interface EditableSentenceRow {
  id?: number;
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
    DialogModule,
    ButtonModule,
    AdminConfirmDialogComponent,
    AdminPaginationComponent,
    StrokeIcon,
    AdminTopicAssignment,
    AdminClassification,
    AdminAudioQuality,
    AdminSharedPractice,
  ],
  templateUrl: './admin-dictation-page.html',
  styleUrl: '../../styles/admin-shells.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AdminDictationPageComponent {
  private readonly service = inject(AdminDictationService);
  private readonly changeDetector = inject(ChangeDetectorRef);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly document = inject(DOCUMENT);
  private readonly categoryService = inject(AdminTopicsApi);
  private readonly toast = inject(ToastService);
  private readonly videoNotifications = inject(VideoNotificationWebSocketService);
  private readonly i18n = inject(AdminI18nService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly navigation = inject(PageNavigation);

  private detailRead?: Subscription;
  private listRead?: Subscription;
  private previewStopTimer: ReturnType<typeof setInterval> | null = null;
  private previewAudio: HTMLAudioElement | null = null;
  private opener: HTMLElement | null = null;
  private leaveResolver: ((allow: boolean) => void) | null = null;
  private baseline = '';

  @ViewChild('lessonAudioEl') lessonAudioEl?: ElementRef<HTMLAudioElement>;
  @ViewChild(AdminAudioQuality) audioQuality?: AdminAudioQuality;

  readonly levelOptions = LEVEL_OPTIONS;

  /** Chủ đề cho dropdown tạo/import bài. */
  readonly categoryOptions = signal<Array<{ id: number; name: string }>>([]);

  readonly page = signal<PageResponse<AdminDictationLessonResponse> | undefined>(undefined);
  readonly loading = signal(true);
  readonly currentPage = signal(0);
  readonly pageSize = signal(20);

  // Import dialog (YouTube URL / Audio auto-sub)
  readonly showImportDialog = signal(false);
  readonly importMode = signal<'youtube' | 'audio'>('youtube');
  readonly importing = signal(false);
  readonly importYoutubeUrl = signal('');
  readonly importTitle = signal('');
  readonly importLevel = signal<DictationLevel>(null);
  readonly importTopicId = signal<number | null>(null);
  readonly importAudioFile = signal<File | null>(null);

  // Unified Editor Dialog (Create manual + View/Edit existing)
  readonly showEditor = signal(false);
  readonly editingId = signal<number | null>(null);
  readonly editorLoading = signal(false);
  readonly detailItem = signal<AdminDictationLessonResponse | null>(null);
  readonly savingEdit = signal(false);
  readonly uploadingAudio = signal(false);
  readonly uploadingThumbnail = signal(false);
  readonly uploadingSentenceIndex = signal<number | null>(null);
  readonly thumbnailBroken = signal(false);
  readonly discardDialogOpen = signal(false);

  // Draft fields shared between Create Manual and Edit
  readonly editTitle = signal('');
  readonly editDescription = signal('');
  readonly editYoutubeUrl = signal('');
  readonly editLevel = signal<DictationLevel>(null);
  readonly editTopicId = signal<number | null>(null);
  readonly editSentences = signal<EditableSentenceRow[]>([]);

  // Local media attachments while creating a brand-new manual lesson (uploaded right after create)
  readonly pendingAudioFile = signal<File | null>(null);
  readonly pendingAudioUrl = signal<string | null>(null);
  readonly pendingThumbnailFile = signal<File | null>(null);
  readonly pendingThumbnailUrl = signal<string | null>(null);

  readonly deleteTarget = signal<AdminDictationLessonResponse | null>(null);

  readonly isCreating = computed(() => this.editingId() === null);
  readonly currentStatus = computed(() => this.detailItem()?.status ?? 'DRAFT');
  readonly readOnly = computed(() => {
    const detail = this.detailItem();
    if (!detail) return false;
    return detail.status === 'PROCESSING' || detail.status === 'PUBLISHED';
  });
  readonly sharedContentBusy = signal(false);
  readonly editorBusy = computed(
    () =>
      this.sharedContentBusy() ||
      this.savingEdit() ||
      this.uploadingAudio() ||
      this.uploadingThumbnail() ||
      this.uploadingSentenceIndex() !== null,
  );
  readonly activeAudioSrc = computed(() => {
    const detail = this.detailItem();
    if (detail?.audioUrl) return this.getFullAssetUrl(detail.audioUrl);
    return this.pendingAudioUrl() ?? '';
  });
  readonly activeThumbnailSrc = computed(() => {
    const detail = this.detailItem();
    if (detail?.thumbnailUrl) return this.getFullAssetUrl(detail.thumbnailUrl);
    return this.pendingThumbnailUrl() ?? '';
  });

  constructor() {
    this.navigation.panel('import', this.showImportDialog, false);
    this.navigation.panel('delete', this.deleteTarget, null);
    this.destroyRef.onDestroy(() => {
      this.finishDiscard(false);
      this.stopPreview();
      this.revokePendingAudio();
      this.revokePendingThumbnail();
    });
  }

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
      const lesson = Number(params.get('lesson'));
      if (Number.isSafeInteger(lesson) && lesson > 0) {
        this.loadLessonIntoEditor(lesson);
      } else if (this.detailItem() !== null) {
        this.finishCloseEditor(false);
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

  // ===== Auto Import Dialog (YouTube / Audio) =====

  openImportDialog(): void {
    if (this.importing() || this.editorBusy()) return;
    this.opener = this.document.activeElement as HTMLElement | null;
    this.importMode.set('youtube');
    this.importYoutubeUrl.set('');
    this.importTitle.set('');
    this.importLevel.set(null);
    this.importTopicId.set(null);
    this.importAudioFile.set(null);
    this.loadCategories();
    this.showImportDialog.set(true);
  }

  closeImportDialog(): void {
    if (this.importing()) return;
    this.showImportDialog.set(false);
  }

  setImportMode(mode: 'youtube' | 'audio'): void {
    if (this.importing()) return;
    this.importMode.set(mode);
  }

  selectImportAudio(event: Event): void {
    const file = this.extractValidAudioFile(event);
    if (!file) return;
    this.importAudioFile.set(file);
  }

  canSubmitImport(): boolean {
    if (this.importing()) return false;
    if (this.importMode() === 'youtube') {
      return this.importYoutubeUrl().trim().length > 0;
    }
    return this.importAudioFile() !== null && this.importTitle().trim().length > 0;
  }

  submitImport(): void {
    if (!this.canSubmitImport()) return;
    const mode = this.importMode();

    const payload: AdminDictationLessonAutoCreateRequest = {
      youtubeUrl: this.importYoutubeUrl().trim(),
      title: this.importTitle().trim() || undefined,
      level: this.importLevel(),
      categoryId: null,
    };

    const uploadFile = this.importAudioFile();
    if (mode === 'audio' && !uploadFile) return;

    this.importing.set(true);
    const operation =
      mode === 'audio' && uploadFile
        ? this.service.createAudio(
            uploadFile,
            this.importTitle().trim(),
            this.importLevel(),
            null,
            this.importTopicId(),
          )
        : this.service.createAuto(payload, this.importTopicId());

    operation.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        this.importing.set(false);
        this.showImportDialog.set(false);
        this.toast.success(this.i18n.t('admin.dictation.created'));
        this.currentPage.set(0);
        this.loadData();
      },
      error: (err) => {
        this.importing.set(false);
        this.toast.error(err?.error?.message ?? this.i18n.t('admin.dictation.saveError'));
      },
    });
  }

  // ===== Unified Editor Dialog (Create Manual + View/Edit) =====

  openCreateEditor(): void {
    if (this.importing() || this.editorBusy()) return;
    this.stopPreview();
    this.detailRead?.unsubscribe();
    this.opener = this.document.activeElement as HTMLElement | null;
    this.revokePendingAudio();
    this.revokePendingThumbnail();
    this.editingId.set(null);
    this.detailItem.set(null);
    this.editorLoading.set(false);
    this.thumbnailBroken.set(false);
    this.editTitle.set('');
    this.editDescription.set('');
    this.editYoutubeUrl.set('');
    this.editLevel.set(null);
    this.editTopicId.set(null);
    this.editSentences.set([{ startTime: 0, endTime: 5, transcript: '', audioUrl: null }]);
    this.baseline = this.draftSnapshot();
    this.loadCategories();
    this.showEditor.set(true);
  }

  openDetail(item: AdminDictationLessonResponse): void {
    if (this.importing() || this.editorBusy()) return;
    this.opener = this.document.activeElement as HTMLElement | null;
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { lesson: item.id },
      queryParamsHandling: 'merge',
    });
  }

  private loadLessonIntoEditor(lessonId: number): void {
    this.stopPreview();
    this.revokePendingAudio();
    this.revokePendingThumbnail();
    this.thumbnailBroken.set(false);
    this.editingId.set(lessonId);
    this.showEditor.set(true);
    this.editorLoading.set(true);
    this.detailRead = this.service
      .getById(lessonId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (res) => {
          const data = res.data ?? null;
          this.detailItem.set(data);
          this.editorLoading.set(false);
          if (data) {
            this.seedEditFromDetail(data);
          } else {
            this.finishCloseEditor(true);
          }
        },
        error: (err) => {
          this.editorLoading.set(false);
          this.toast.error(err?.error?.message ?? this.i18n.t('admin.dictation.loadError'));
          this.finishCloseEditor(true);
        },
      });
  }

  private seedEditFromDetail(detail: AdminDictationLessonResponse): void {
    this.editTitle.set(detail.title ?? '');
    this.editDescription.set(detail.description ?? '');
    this.editYoutubeUrl.set(detail.youtubeUrl ?? '');
    this.editLevel.set(detail.level ?? null);
    this.thumbnailBroken.set(false);
    const sorted = [...(detail.sentences ?? [])].sort((a, b) => a.orderIndex - b.orderIndex);
    const rows = sorted.map((s) => ({
      id: s.id,
      startTime: s.startTime,
      endTime: s.endTime,
      transcript: s.transcript ?? '',
      audioUrl: s.audioUrl ?? null,
    }));
    this.editSentences.set(
      rows.length > 0 || detail.status === 'PUBLISHED' || detail.status === 'PROCESSING'
        ? rows
        : [{ startTime: 0, endTime: 5, transcript: '', audioUrl: null }],
    );
    this.baseline = this.draftSnapshot();
  }

  private draftSnapshot(): string {
    return JSON.stringify({
      title: this.editTitle(),
      description: this.editDescription(),
      youtubeUrl: this.editYoutubeUrl(),
      level: this.editLevel(),
      topicId: this.isCreating() ? this.editTopicId() : null,
      pendingAudio: this.pendingAudioFile()?.name ?? null,
      pendingThumb: this.pendingThumbnailFile()?.name ?? null,
      sentences: this.editSentences(),
    });
  }

  dirty(): boolean {
    return (
      this.showEditor() &&
      !this.editorLoading() &&
      !this.readOnly() &&
      this.draftSnapshot() !== this.baseline
    );
  }

  canLeave(): boolean | Promise<boolean> {
    if (this.editorBusy() || this.importing()) return false;
    if (!this.dirty()) return true;
    if (this.discardDialogOpen()) return false;
    this.discardDialogOpen.set(true);
    return new Promise<boolean>((resolve) => {
      this.leaveResolver = resolve;
    });
  }

  finishDiscard(allow: boolean): void {
    if (!this.discardDialogOpen() && !this.leaveResolver) return;
    this.discardDialogOpen.set(false);
    const resolve = this.leaveResolver;
    this.leaveResolver = null;
    resolve?.(allow);
  }

  closeEditor(): void {
    const decision = this.canLeave();
    if (decision === true) {
      this.finishCloseEditor(true);
    } else if (decision instanceof Promise) {
      void decision.then((allow) => {
        if (allow) this.finishCloseEditor(true);
      });
    }
  }

  private finishCloseEditor(syncRoute: boolean): void {
    const hadLessonParam = Boolean(this.route.snapshot.queryParamMap.get('lesson'));
    this.stopPreview();
    this.detailRead?.unsubscribe();
    this.revokePendingAudio();
    this.revokePendingThumbnail();
    this.showEditor.set(false);
    this.editorLoading.set(false);
    this.detailItem.set(null);
    this.baseline = '';
    if (syncRoute && hadLessonParam) {
      void this.router.navigate([], {
        relativeTo: this.route,
        queryParams: { lesson: null },
        queryParamsHandling: 'merge',
      });
    }
  }

  restoreFocus(): void {
    if (this.opener?.isConnected) this.opener.focus();
    else this.document.getElementById('dictation-create')?.focus();
  }

  @HostListener('window:beforeunload', ['$event'])
  beforeUnload(event: BeforeUnloadEvent): void {
    if (this.editorBusy() || this.importing() || this.dirty()) {
      event.preventDefault();
      event.returnValue = '';
    }
  }

  @HostListener('document:keydown.escape', ['$event'])
  escape(event: Event): void {
    if (
      event.defaultPrevented ||
      this.editorBusy() ||
      this.importing() ||
      this.discardDialogOpen() ||
      this.deleteTarget()
    ) {
      return;
    }
    if (this.showImportDialog()) {
      this.closeImportDialog();
      event.preventDefault();
    } else if (this.showEditor()) {
      this.closeEditor();
      event.preventDefault();
    }
  }

  // ===== Sentences & Playback =====

  qualitySentenceStructureMatches(): boolean {
    const saved = [...(this.detailItem()?.sentences ?? [])].sort(
      (a, b) => a.orderIndex - b.orderIndex,
    );
    const draft = this.editSentences();
    return (
      saved.length === draft.length &&
      saved.every(
        (row, i) => row.id === draft[i]?.id && (row.audioUrl ?? null) === draft[i]?.audioUrl,
      )
    );
  }

  editQualitySentence(number: number): void {
    if (this.editorBusy() || this.readOnly() || !this.qualitySentenceStructureMatches()) return;
    const detail = this.detailItem();
    if (!detail || detail.status !== 'DRAFT' || !this.editSentences()[number - 1]) return;
    this.pauseQualityPlayback();
    this.changeDetector.detectChanges();
    const target = this.host.nativeElement.querySelector<HTMLInputElement>(
      '#dictation-edit-start-' + (number - 1),
    );
    target?.scrollIntoView({ block: 'center', behavior: 'instant' });
    target?.focus({ preventScroll: true });
  }

  applyQualitySentence(value: SentenceTimingProposal): void {
    if (
      this.editorBusy() ||
      this.readOnly() ||
      this.pendingAudioFile() ||
      !this.qualitySentenceStructureMatches() ||
      !value.applicable
    )
      return;
    const index = value.sentence - 1;
    const row = this.editSentences()[index];
    const next = value.proposed;
    if (
      !row ||
      row.startTime !== value.original.startTime ||
      row.endTime !== value.original.endTime ||
      row.transcript !== value.original.transcript ||
      next.transcript !== row.transcript ||
      !Number.isFinite(next.startTime) ||
      !Number.isFinite(next.endTime) ||
      next.startTime < 0 ||
      next.endTime <= next.startTime ||
      (index > 0 &&
        (!Number.isFinite(this.editSentences()[index - 1].endTime) ||
          this.editSentences()[index - 1].endTime > next.startTime)) ||
      (index + 1 < this.editSentences().length &&
        (!Number.isFinite(this.editSentences()[index + 1].startTime) ||
          next.endTime > this.editSentences()[index + 1].startTime))
    )
      return;
    this.pauseQualityPlayback();
    this.updateEditSentence(index, { startTime: next.startTime, endTime: next.endTime });
    this.changeDetector.detectChanges();
    const target = this.host.nativeElement.querySelector<HTMLInputElement>(
      '#dictation-edit-start-' + index,
    );
    target?.scrollIntoView({ block: 'center', behavior: 'instant' });
    target?.focus({ preventScroll: true });
    this.toast.info(this.i18n.t('audioQuality.sentenceProposalApplied'));
  }

  pauseQualityPlayback(): void {
    this.stopPreview();
    this.lessonAudioEl?.nativeElement.pause();
  }

  addEditSentence(): void {
    if (this.editorBusy() || this.readOnly()) return;
    this.editSentences.update((rows) => {
      const lastEnd = rows.at(-1)?.endTime ?? 0;
      const start = Number.isFinite(lastEnd) && lastEnd >= 0 ? this.roundTime(lastEnd) : 0;
      return [
        ...rows,
        { startTime: start, endTime: this.roundTime(start + 5), transcript: '', audioUrl: null },
      ];
    });
  }

  removeEditSentence(index: number): void {
    if (this.editorBusy() || this.readOnly()) return;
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
    this.audioQuality?.stop();
    this.pauseQualityPlayback();
    if (
      !Number.isFinite(row.startTime) ||
      !Number.isFinite(row.endTime) ||
      row.startTime < 0 ||
      row.endTime <= row.startTime
    )
      return;
    if (row.audioUrl) {
      const audio = new Audio(this.getFullAssetUrl(row.audioUrl));
      this.previewAudio = audio;
      audio.addEventListener(
        'loadedmetadata',
        () => {
          if (this.previewAudio !== audio) return;
          const end = Math.min(audio.duration, row.endTime);
          if (row.startTime >= end) {
            this.stopPreview();
            return;
          }
          try {
            audio.currentTime = row.startTime;
          } catch {
            this.stopPreview();
            return;
          }
          void audio.play().catch(() => {
            if (this.previewAudio === audio) this.stopPreview();
          });
          this.previewStopTimer = setInterval(() => {
            if (this.previewAudio === audio && audio.currentTime >= end) this.stopPreview();
          }, 20);
        },
        { once: true },
      );
      audio.addEventListener(
        'ended',
        () => {
          if (this.previewAudio === audio) this.stopPreview();
        },
        { once: true },
      );
      audio.addEventListener(
        'error',
        () => {
          if (this.previewAudio === audio) this.stopPreview();
        },
        { once: true },
      );
      audio.load();
      return;
    }
    const lessonAudio = this.lessonAudioEl?.nativeElement;
    if (!lessonAudio) return;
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
    }, 20);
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

  // ===== Lesson Audio & Thumbnail Upload =====

  onEditorAudioSelected(event: Event): void {
    if (this.editorBusy() || this.readOnly()) return;
    const file = this.extractValidAudioFile(event);
    if (!file) return;

    const detail = this.detailItem();
    if (!detail) {
      this.revokePendingAudio();
      this.pendingAudioFile.set(file);
      this.pendingAudioUrl.set(URL.createObjectURL(file));
      return;
    }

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

  clearPendingAudio(): void {
    if (this.editorBusy()) return;
    this.stopPreview();
    this.revokePendingAudio();
  }

  onEditorThumbnailSelected(event: Event): void {
    if (this.editorBusy() || this.readOnly()) return;
    const file = this.extractValidImageFile(event);
    if (!file) return;

    const detail = this.detailItem();
    if (!detail) {
      this.revokePendingThumbnail();
      this.pendingThumbnailFile.set(file);
      this.pendingThumbnailUrl.set(URL.createObjectURL(file));
      this.thumbnailBroken.set(false);
      return;
    }

    this.uploadingThumbnail.set(true);
    this.service
      .uploadLessonThumbnail(detail.id, file)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (res) => {
          this.uploadingThumbnail.set(false);
          if (res.data) {
            this.detailItem.set(res.data);
          }
          this.thumbnailBroken.set(false);
          this.toast.success(this.i18n.t('admin.dictation.thumbnailUploaded'));
          this.loadData();
        },
        error: (err) => {
          this.uploadingThumbnail.set(false);
          this.toast.error(err?.error?.message ?? this.i18n.t('admin.dictation.saveError'));
        },
      });
  }

  clearThumbnail(): void {
    if (this.editorBusy() || this.readOnly()) return;
    const detail = this.detailItem();
    if (!detail) {
      this.revokePendingThumbnail();
      this.thumbnailBroken.set(false);
      return;
    }

    this.uploadingThumbnail.set(true);
    this.service
      .clearLessonThumbnail(detail.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (res) => {
          this.uploadingThumbnail.set(false);
          if (res.data) {
            this.detailItem.set(res.data);
          }
          this.thumbnailBroken.set(false);
          this.toast.success(this.i18n.t('admin.dictation.thumbnailCleared'));
          this.loadData();
        },
        error: (err) => {
          this.uploadingThumbnail.set(false);
          this.toast.error(err?.error?.message ?? this.i18n.t('admin.dictation.saveError'));
        },
      });
  }

  uploadRowSentenceAudio(index: number, event: Event): void {
    const detail = this.detailItem();
    const file = this.extractValidAudioFile(event);
    if (!detail || !file || this.uploadingSentenceIndex() !== null || this.readOnly()) return;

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

  private revokePendingAudio(): void {
    const url = this.pendingAudioUrl();
    if (url) URL.revokeObjectURL(url);
    this.pendingAudioUrl.set(null);
    this.pendingAudioFile.set(null);
  }

  private revokePendingThumbnail(): void {
    const url = this.pendingThumbnailUrl();
    if (url) URL.revokeObjectURL(url);
    this.pendingThumbnailUrl.set(null);
    this.pendingThumbnailFile.set(null);
  }

  // ===== Save (Create Manual or Update Existing) =====

  canSaveEditor(): boolean {
    if (this.editorBusy() || this.readOnly() || !this.editTitle().trim()) return false;
    const rows = this.editSentences();
    if (this.isCreating()) {
      const filled = rows.filter((r) => r.transcript.trim().length > 0);
      return filled.every((r) => this.isValidSentence(r));
    }
    return rows.length > 0 && rows.every((r) => this.isValidSentence(r));
  }

  saveEditor(): void {
    if (!this.canSaveEditor()) {
      this.toast.error(this.i18n.t('admin.dictation.sentenceInvalid'));
      return;
    }

    const detail = this.detailItem();
    if (!detail) {
      this.submitCreateManual();
      return;
    }

    // Listening approval is saved independently; an unchanged Save only closes the editor.
    if (!this.dirty()) {
      this.finishCloseEditor(true);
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
        next: () => {
          this.savingEdit.set(false);
          this.baseline = this.draftSnapshot();
          this.finishCloseEditor(true);
          this.toast.success(this.i18n.t('admin.dictation.updatedSuccess'));
          this.loadData();
        },
        error: (err) => {
          this.savingEdit.set(false);
          this.toast.error(err?.error?.message ?? this.i18n.t('admin.dictation.saveError'));
        },
      });
  }

  private submitCreateManual(): void {
    const filled = this.editSentences().filter((r) => r.transcript.trim().length > 0);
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
      title: this.editTitle().trim(),
      description: this.editDescription().trim() || null,
      youtubeUrl: this.editYoutubeUrl().trim() || null,
      level: this.editLevel(),
      categoryId: null,
      sentences,
    };

    const attachedAudio = this.pendingAudioFile();
    const attachedThumb = this.pendingThumbnailFile();

    this.savingEdit.set(true);
    this.service
      .createManual(manualPayload, this.editTopicId())
      .pipe(
        switchMap((res) => {
          const created = res.data;
          if (created && attachedAudio) {
            return this.service.uploadLessonAudio(created.id, attachedAudio);
          }
          return of(res);
        }),
        switchMap((res) => {
          const created = res.data;
          if (created && attachedThumb) {
            return this.service.uploadLessonThumbnail(created.id, attachedThumb);
          }
          return of(res);
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (res) => {
          this.savingEdit.set(false);
          this.revokePendingAudio();
          this.revokePendingThumbnail();
          this.baseline = this.draftSnapshot();
          this.showEditor.set(false);
          this.toast.success(this.i18n.t('admin.dictation.manualCreated'));
          this.currentPage.set(0);
          this.loadData();
          if (res.data) {
            this.openDetail(res.data);
          }
        },
        error: (err) => {
          this.savingEdit.set(false);
          this.toast.error(err?.error?.message ?? this.i18n.t('admin.dictation.saveError'));
        },
      });
  }

  // Secondary row actions retain the existing publication/deletion handlers and guards.
  rowActions(item: AdminDictationLessonResponse): MenuItem[] {
    const actions: MenuItem[] = [];
    if (item.status === 'DRAFT') {
      actions.push({
        label: this.i18n.t('admin.dictation.publish'),
        command: () => this.publish(item),
      });
    } else if (item.status === 'PUBLISHED') {
      actions.push({
        label: this.i18n.t('admin.dictation.unpublish'),
        command: () => this.unpublish(item),
      });
    }
    if (item.status === 'DRAFT' || item.status === 'FAILED') {
      actions.push(
        { separator: true },
        {
          label: this.i18n.t('admin.common.delete'),
          styleClass: 'text-[var(--color-danger-700)]',
          command: () => this.confirmDelete(item),
        },
      );
    }
    return actions;
  }

  // ===== Status =====

  publish(item: AdminDictationLessonResponse): void {
    this.service.updateStatus(item.id, 'PUBLISHED').subscribe({
      next: () => {
        this.toast.success(this.i18n.t('admin.dictation.publishedSuccess'));
        this.loadData();
      },
      error: (err) =>
        this.toast.error(
          audioPublishMessage(err?.error?.message, (key, params) => this.i18n.t(key, params)) ??
            this.i18n.t('admin.common.actionError'),
        ),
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
    if (item.status === 'PUBLISHED') {
      this.toast.error(this.i18n.t('admin.dictation.cannotDeletePublished'));
      return;
    }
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
          if (data && !this.dirty()) {
            this.seedEditFromDetail(data);
          }
        },
        error: () => this.finishCloseEditor(true),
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

  private extractValidImageFile(event: Event): File | null {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return null;
    const normalizedType = (file.type || '').split(';')[0].trim().toLowerCase();
    const mimeAllowed = normalizedType !== '' && ALLOWED_IMAGE_MIMES.has(normalizedType);
    const extAllowed =
      (normalizedType === '' || normalizedType === 'application/octet-stream') &&
      ALLOWED_IMAGE_EXT.test(file.name);
    if (!file.size || file.size > MAX_IMAGE_BYTES || (!mimeAllowed && !extAllowed)) {
      this.toast.error(this.i18n.t('admin.dictation.thumbnailHint'));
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
        return 'bg-[var(--color-success-50)] text-[var(--color-success-700)]';
      case 'DRAFT':
        return 'bg-[var(--color-surface-muted)] text-[var(--color-on-surface-muted)]';
      case 'PROCESSING':
        return 'bg-[var(--color-info-50)] text-[var(--color-info-700)]';
      case 'FAILED':
        return 'bg-[var(--color-danger-50)] text-[var(--color-danger-600)]';
      default:
        return 'bg-[var(--color-surface-muted)] text-[var(--color-on-surface-muted)]';
    }
  }

  getFullAssetUrl(relativePath: string | null): string {
    if (!relativePath) return '';
    if (relativePath.startsWith('http') || relativePath.startsWith('blob:')) return relativePath;
    const cleanPath = relativePath.replace(/\\/g, '/').replace(/^uploads\//i, '');
    return `${API_CONFIG.baseUrl}/uploads/${cleanPath}`;
  }
}
