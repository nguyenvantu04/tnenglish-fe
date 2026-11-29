import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  HostListener,
  ViewChild,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { DOCUMENT } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { NgSelectComponent, NgOptionTemplateDirective } from '@ng-select/ng-select';
import { DialogModule } from 'primeng/dialog';
import { ButtonModule } from 'primeng/button';
import { MenuItem } from 'primeng/api';
import { MessageModule } from 'primeng/message';
import { Subscription, timeout } from 'rxjs';
import { AuthService } from '../../../../core/services/auth.service';
import { PageResponse } from '../../../../core/dto/page-response.dto';
import { PageNavigation, pageIndex } from '../../../../shared/navigation/page-navigation';
import { DropdownDefaultsDirective } from '../../../../shared/directives/dropdown-defaults';
import { StrokeIcon } from '../../../../shared/components/stroke-icon/stroke-icon';
import { ToastService } from '../../../../shared/services/toast.service';
import { AdminPaginationComponent } from '../../components/admin-pagination/admin-pagination';
import { AdminConfirmDialogComponent } from '../../components/admin-confirm-dialog/admin-confirm-dialog';
import {
  AdminShadowingApi,
  AdminShadowingLesson,
  ShadowingLessonDraft,
  ShadowingLessonStatus,
  ShadowingSentenceDraft,
} from '../../services/admin-shadowing.api';
import { AdminTopic, AdminTopicsApi } from '../../services/admin-topics.api';
import { AdminClassification } from '../../components/admin-classification/admin-classification';
import {
  AdminAudioQuality,
  SentenceTimingProposal,
} from '../../components/admin-audio-quality/admin-audio-quality';
import { audioPublishMessage } from '../../components/admin-audio-quality/audio-quality-presentation';
import { API_CONFIG } from '../../../../core/config/api.config';
import { AdminSharedPractice } from '../../components/admin-shared-practice/admin-shared-practice';

const ALLOWED_AUDIO_MIMES = new Set([
  'audio/mpeg',
  'audio/mp3',
  'audio/wav',
  'audio/x-wav',
  'audio/wave',
  'audio/mp4',
  'audio/x-m4a',
  'audio/m4a',
  'audio/ogg',
  'audio/webm',
]);
const ALLOWED_AUDIO_EXT = /\.(mp3|wav|ogg|m4a|mp4|webm)$/i;
const ALLOWED_IMAGE_MIMES = new Set(['image/png', 'image/jpeg', 'image/jpg', 'image/webp']);
const ALLOWED_IMAGE_EXT = /\.(png|jpe?g|webp)$/i;
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

const emptyDraft = (): ShadowingLessonDraft => ({
  title: '',
  description: null,
  youtubeUrl: null,
  audioUrl: null,
  thumbnailUrl: null,
  level: null,
  topicId: null,
  expectedVersion: 0,
  sentences: [],
});

@Component({
  selector: 'app-admin-shadowing-page',
  standalone: true,
  providers: [PageNavigation],
  imports: [
    FormsModule,
    TranslocoDirective,
    NgSelectComponent,
    NgOptionTemplateDirective,
    DropdownDefaultsDirective,
    DialogModule,
    ButtonModule,
    MessageModule,
    StrokeIcon,
    AdminPaginationComponent,
    AdminConfirmDialogComponent,
    AdminClassification,
    AdminAudioQuality,
    AdminSharedPractice,
  ],
  templateUrl: './admin-shadowing-page.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AdminShadowingPage {
  private readonly api = inject(AdminShadowingApi);
  private readonly topicsApi = inject(AdminTopicsApi);
  private readonly navigation = inject(PageNavigation);
  private readonly destroy = inject(DestroyRef);
  private readonly auth = inject(AuthService);
  private readonly document = inject(DOCUMENT);
  private readonly i18n = inject(TranslocoService);
  private readonly toast = inject(ToastService);
  private read?: Subscription;
  private detail?: Subscription;
  private topicRead?: Subscription;
  private topicRequest = 0;
  private write?: Subscription;
  private opener: HTMLElement | null = null;
  private revision = this.auth.authRevision();
  private destroyed = false;
  private request = 0;
  private baseline = '';
  readonly savedQualitySentences = signal<ShadowingSentenceDraft[]>([]);
  readonly savedQualityAudio = signal<string | null>(null);
  private previewStopTimer: ReturnType<typeof setInterval> | null = null;

  @ViewChild('editorAudioEl') editorAudioEl?: ElementRef<HTMLAudioElement>;
  @ViewChild(AdminAudioQuality) audioQuality?: AdminAudioQuality;

  readonly page = signal<PageResponse<AdminShadowingLesson> | null>(null);
  readonly loading = signal(false);
  readonly listFailed = signal(false);
  readonly error = signal<string | null>(null);
  readonly errorDetail = signal<string | null>(null);
  readonly topics = signal<AdminTopic[]>([]);
  readonly topicsError = signal(false);
  readonly busy = signal(false);
  readonly uploadingThumbnail = signal(false);
  readonly thumbnailBroken = signal(false);
  readonly discardDialogOpen = signal(false);
  private leaveResolver: ((allow: boolean) => void) | null = null;
  readonly showEditor = signal(false);
  readonly editingId = signal<number | null>(null);
  readonly currentStatus = signal<ShadowingLessonStatus>('DRAFT');
  readonly currentErrorMessage = signal<string | null>(null);
  readonly statusTarget = signal<{
    lesson: AdminShadowingLesson;
    next: 'DRAFT' | 'PUBLISHED' | 'ARCHIVED';
  } | null>(null);
  readonly reloadRequired = signal(false);
  readonly statusReloadRequired = signal(false);
  readonly levels = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];
  keyword = '';
  draft: ShadowingLessonDraft = emptyDraft();
  readonly editorLoading = signal(false);
  readonly readOnly = computed(() => !['DRAFT', 'FAILED'].includes(this.currentStatus()));
  readonly topicOptions = computed(() =>
    this.topics().map((topic) => ({ ...topic, disabled: !topic.active })),
  );

  // Auto-import dialog state (YouTube URL or Uploaded Audio via media-core)
  readonly showImportDialog = signal(false);
  readonly importMode = signal<'youtube' | 'audio'>('youtube');
  importYoutubeUrl = '';
  importTitle = '';
  importLevel: string | null = null;
  importTopicId: number | null = null;
  readonly importAudioFile = signal<File | null>(null);

  constructor() {
    this.navigation.watch((params) => {
      this.keyword = params['keyword'] ?? '';
      this.load(pageIndex(params['page']));
    });
    this.loadTopics();
    effect(() => {
      const revision = this.auth.authRevision();
      if (revision === this.revision) return;
      untracked(() => {
        this.revision = revision;
        ++this.request;
        ++this.topicRequest;
        this.read?.unsubscribe();
        this.detail?.unsubscribe();
        this.write?.unsubscribe();
        this.topicRead?.unsubscribe();
        this.stopPreview();
        this.finishDiscard(false);
        this.busy.set(false);
        this.uploadingThumbnail.set(false);
        this.thumbnailBroken.set(false);
        this.showEditor.set(false);
        this.showImportDialog.set(false);
        this.statusTarget.set(null);
        this.page.set(null);
        this.loading.set(false);
        this.listFailed.set(false);
        this.topicsError.set(false);
        this.statusReloadRequired.set(false);
        this.draft = emptyDraft();
        this.topics.set([]);
        this.error.set(null);
        this.errorDetail.set(null);
        this.editorLoading.set(false);
        if (this.auth.isAuthenticated()) {
          this.load();
          this.loadTopics();
        }
      });
    });
    this.destroy.onDestroy(() => {
      this.destroyed = true;
      this.finishDiscard(false);
      this.stopPreview();
      this.read?.unsubscribe();
      this.detail?.unsubscribe();
      this.write?.unsubscribe();
      this.topicRead?.unsubscribe();
    });
  }

  private active(revision: number) {
    return !this.destroyed && this.auth.authRevision() === revision;
  }

  load(index = pageIndex(this.navigation.params['page'])) {
    const revision = this.auth.authRevision();
    const request = ++this.request;
    this.read?.unsubscribe();
    this.loading.set(true);
    this.listFailed.set(false);
    this.read = this.api
      .list(this.keyword.trim(), index)
      .pipe(timeout(15000), takeUntilDestroyed(this.destroy))
      .subscribe({
        next: (value) => {
          if (this.active(revision) && request === this.request) {
            if (
              index > 0 &&
              !value.items.length &&
              this.navigation.update({ page: Math.max(0, value.totalPages - 1) || null })
            )
              return;
            this.page.set(value);
            this.loading.set(false);
            const lessonId = Number(this.navigation.params['lesson']);
            if (Number.isSafeInteger(lessonId) && lessonId > 0 && !this.showEditor()) {
              const selected = value.items.find((item) => item.id === lessonId);
              // open() loads authoritative details, including a counterpart outside this list page.
              this.open(selected ?? { id: lessonId, status: 'DRAFT' });
            }
          }
        },
        error: () => {
          if (this.active(revision) && request === this.request) {
            this.loading.set(false);
            this.listFailed.set(true);
          }
        },
      });
  }

  search() {
    if (
      !this.busy() &&
      !this.navigation.update({ keyword: this.keyword.trim() || null, page: null })
    )
      this.load(0);
  }

  changePage(page: number) {
    if (!this.busy() && !this.navigation.update({ page: page || null })) this.load(page);
  }

  loadTopics() {
    const revision = this.auth.authRevision();
    const request = ++this.topicRequest;
    this.topicsError.set(false);
    this.topicRead?.unsubscribe();
    this.topicRead = this.topicsApi
      .all('shadowing')
      .pipe(timeout(15000), takeUntilDestroyed(this.destroy))
      .subscribe({
        next: (value) => {
          if (this.active(revision) && request === this.topicRequest) this.topics.set(value);
        },
        error: () => {
          if (this.active(revision) && request === this.topicRequest) this.topicsError.set(true);
        },
      });
  }

  // ===== Auto Import (YouTube / Audio via media-core) =====

  openImportDialog() {
    if (this.busy()) return;
    this.opener = this.document.activeElement as HTMLElement | null;
    this.error.set(null);
    this.errorDetail.set(null);
    this.importMode.set('youtube');
    this.importYoutubeUrl = '';
    this.importTitle = '';
    this.importLevel = null;
    this.importTopicId = null;
    this.importAudioFile.set(null);
    this.showImportDialog.set(true);
  }

  closeImportDialog() {
    if (this.busy()) return;
    this.showImportDialog.set(false);
  }

  selectImportAudio(event: Event) {
    const file = this.extractValidAudio(event);
    if (!file) {
      this.error.set('adminShadowing.audioHint');
      return;
    }
    this.error.set(null);
    this.errorDetail.set(null);
    this.importAudioFile.set(file);
  }

  canSubmitImport(): boolean {
    if (this.busy()) return false;
    if (this.importMode() === 'youtube') {
      return this.importYoutubeUrl.trim().length > 0;
    }
    return this.importAudioFile() !== null && this.importTitle.trim().length > 0;
  }

  submitImport() {
    if (!this.canSubmitImport()) return;
    const revision = this.auth.authRevision();
    this.busy.set(true);
    this.error.set(null);
    this.errorDetail.set(null);

    const audioFile = this.importAudioFile();
    const op =
      this.importMode() === 'audio' && audioFile
        ? this.api.createAudio(
            audioFile,
            this.importTitle.trim(),
            this.importLevel,
            this.importTopicId,
          )
        : this.api.createAuto({
            youtubeUrl: this.importYoutubeUrl.trim(),
            title: this.importTitle.trim() || null,
            level: this.importLevel,
            topicId: this.importTopicId,
          });

    this.write = op.pipe(timeout(45000), takeUntilDestroyed(this.destroy)).subscribe({
      next: () => {
        if (!this.active(revision)) return;
        this.busy.set(false);
        this.showImportDialog.set(false);
        this.toast.success(this.i18n.translate('adminShadowing.importSubmitted'));
        this.load(0);
      },
      error: (e) => {
        if (!this.active(revision)) return;
        this.busy.set(false);
        this.errorDetail.set(e?.error?.message || null);
        this.error.set('adminShadowing.importError');
      },
    });
  }

  // ===== Manual Editor =====

  open(lesson?: Pick<AdminShadowingLesson, 'id' | 'status'> & { errorMessage?: string | null }) {
    if (this.busy()) return;
    this.stopPreview();
    this.opener = this.document.activeElement as HTMLElement | null;
    this.error.set(null);
    this.errorDetail.set(null);
    this.reloadRequired.set(false);
    this.thumbnailBroken.set(false);
    this.draft = emptyDraft();
    this.savedQualitySentences.set([]);
    this.savedQualityAudio.set(null);
    this.editorLoading.set(false);
    this.detail?.unsubscribe();
    this.editingId.set(lesson?.id ?? null);
    this.currentStatus.set(lesson?.status ?? 'DRAFT');
    this.currentErrorMessage.set(lesson?.errorMessage ?? null);
    this.showEditor.set(true);
    if (!lesson) {
      this.draft.sentences.push({ id: null, startTime: 0, endTime: 5, transcript: '' });
      this.baseline = JSON.stringify(this.draft);
      return;
    }
    const revision = this.auth.authRevision();
    const id = lesson.id;
    this.editorLoading.set(true);
    this.detail?.unsubscribe();
    this.detail = this.api
      .one(id)
      .pipe(timeout(15000), takeUntilDestroyed(this.destroy))
      .subscribe({
        next: (value) => {
          if (!this.active(revision) || !this.showEditor() || this.editingId() !== id) return;
          this.currentStatus.set(value.status);
          this.currentErrorMessage.set(value.errorMessage ?? null);
          this.draft = {
            title: value.title,
            description: value.description,
            youtubeUrl: value.youtubeUrl,
            audioUrl: value.audioUrl,
            thumbnailUrl: value.thumbnailUrl,
            level: value.level,
            topicId: value.topicId,
            expectedVersion: value.contentVersion,
            sentences: (value.sentences ?? []).map((s) => ({
              id: s.id,
              startTime: s.startTime,
              endTime: s.endTime,
              transcript: s.transcript,
            })),
          };
          this.savedQualitySentences.set(this.draft.sentences.map((row) => ({ ...row })));
          this.savedQualityAudio.set(this.draft.audioUrl);
          this.baseline = JSON.stringify(this.draft);
          this.editorLoading.set(false);
        },
        error: () => {
          if (this.active(revision) && this.showEditor() && this.editingId() === id) {
            this.editorLoading.set(false);
            this.reloadRequired.set(true);
            this.error.set('adminShadowing.loadError');
          }
        },
      });
  }

  dirty() {
    return (
      this.showEditor() &&
      !this.editorLoading() &&
      !this.readOnly() &&
      JSON.stringify(this.draft) !== this.baseline
    );
  }

  canLeave(): boolean | Promise<boolean> {
    if (this.busy() || this.uploadingThumbnail()) return false;
    if (!this.dirty()) return true;
    if (this.discardDialogOpen()) return false;
    this.discardDialogOpen.set(true);
    return new Promise<boolean>((resolve) => {
      this.leaveResolver = resolve;
    });
  }

  finishDiscard(allow: boolean) {
    if (!this.discardDialogOpen() && !this.leaveResolver) return;
    this.discardDialogOpen.set(false);
    const resolve = this.leaveResolver;
    this.leaveResolver = null;
    resolve?.(allow);
  }

  close() {
    const decision = this.canLeave();
    if (decision === true) {
      this.finishCloseEditor();
    } else if (decision instanceof Promise) {
      void decision.then((allow) => {
        if (allow) this.finishCloseEditor();
      });
    }
  }

  private finishCloseEditor() {
    this.stopPreview();
    this.detail?.unsubscribe();
    this.showEditor.set(false);
    this.editorLoading.set(false);
    if (this.navigation.params['lesson']) this.navigation.update({ lesson: null }, true);
  }

  restoreFocus() {
    if (this.opener?.isConnected) this.opener.focus();
    else this.document.getElementById('shadowing-create')?.focus();
  }

  @HostListener('window:beforeunload', ['$event']) beforeUnload(event: BeforeUnloadEvent) {
    if (this.busy() || this.uploadingThumbnail() || this.dirty()) {
      event.preventDefault();
      event.returnValue = '';
    }
  }

  @HostListener('document:keydown.escape', ['$event']) escape(event: Event) {
    if (event.defaultPrevented || this.busy() || this.discardDialogOpen()) return;
    if (this.statusTarget()) {
      this.statusTarget.set(null);
      event.preventDefault();
    } else if (this.showImportDialog()) {
      this.closeImportDialog();
      event.preventDefault();
    } else if (this.showEditor()) {
      this.close();
      event.preventDefault();
    }
  }

  addSentence() {
    if (!this.busy() && !this.readOnly() && this.draft.sentences.length < 500) {
      const start = this.draft.sentences.at(-1)?.endTime ?? 0;
      this.draft.sentences.push({ id: null, startTime: start, endTime: start + 5, transcript: '' });
    }
  }

  removeSentence(index: number) {
    if (!this.busy() && !this.readOnly()) this.draft.sentences.splice(index, 1);
  }

  qualitySentenceStructureMatches(): boolean {
    const saved = this.savedQualitySentences();
    return (
      saved.length === this.draft.sentences.length &&
      saved.every((row, i) => row.id === this.draft.sentences[i]?.id)
    );
  }

  editQualitySentence(number: number): void {
    if (
      this.busy() ||
      this.readOnly() ||
      this.reloadRequired() ||
      !this.qualitySentenceStructureMatches() ||
      !this.draft.sentences[number - 1]
    )
      return;
    this.pauseQualityPlayback();
    const target = this.document.getElementById('sentence-start-' + (number - 1));
    target?.scrollIntoView({ block: 'center', behavior: 'instant' });
    target?.focus({ preventScroll: true });
  }

  applyQualitySentence(value: SentenceTimingProposal): void {
    if (
      this.busy() ||
      this.readOnly() ||
      this.reloadRequired() ||
      this.draft.audioUrl !== this.savedQualityAudio() ||
      !this.qualitySentenceStructureMatches() ||
      !value.applicable
    )
      return;
    const index = value.sentence - 1;
    const row = this.draft.sentences[index];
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
        (!Number.isFinite(this.draft.sentences[index - 1].endTime) ||
          this.draft.sentences[index - 1].endTime > next.startTime)) ||
      (index + 1 < this.draft.sentences.length &&
        (!Number.isFinite(this.draft.sentences[index + 1].startTime) ||
          next.endTime > this.draft.sentences[index + 1].startTime))
    )
      return;
    this.pauseQualityPlayback();
    row.startTime = next.startTime;
    row.endTime = next.endTime;
    const target = this.document.getElementById('sentence-start-' + index);
    target?.scrollIntoView({ block: 'center', behavior: 'instant' });
    target?.focus({ preventScroll: true });
    this.toast.info(this.i18n.translate('audioQuality.sentenceProposalApplied'));
  }

  pauseQualityPlayback(): void {
    this.stopPreview();
    this.editorAudioEl?.nativeElement.pause();
  }

  previewSentence(sentence: ShadowingSentenceDraft) {
    this.audioQuality?.stop();
    this.pauseQualityPlayback();
    const audio = this.editorAudioEl?.nativeElement;
    if (
      !audio ||
      !Number.isFinite(sentence.startTime) ||
      !Number.isFinite(sentence.endTime) ||
      sentence.startTime < 0 ||
      sentence.endTime <= sentence.startTime
    )
      return;
    try {
      audio.currentTime = Math.max(0, sentence.startTime);
    } catch {
      return;
    }
    void audio.play().catch(() => {});
    this.previewStopTimer = setInterval(() => {
      if (audio.paused || audio.currentTime >= sentence.endTime) {
        audio.pause();
        this.stopPreview();
      }
    }, 20);
  }

  markStart(index: number) {
    const audio = this.editorAudioEl?.nativeElement;
    const target = this.draft.sentences[index];
    if (!audio || !target || !Number.isFinite(audio.currentTime)) return;
    const t = Math.round(audio.currentTime * 100) / 100;
    target.startTime = t;
    if (target.endTime <= t) {
      target.endTime = Math.round((t + 3) * 100) / 100;
    }
  }

  markEnd(index: number) {
    const audio = this.editorAudioEl?.nativeElement;
    const target = this.draft.sentences[index];
    if (!audio || !target || !Number.isFinite(audio.currentTime)) return;
    const t = Math.round(audio.currentTime * 100) / 100;
    if (t > target.startTime) {
      target.endTime = t;
    }
  }

  private stopPreview() {
    if (this.previewStopTimer) {
      clearInterval(this.previewStopTimer);
      this.previewStopTimer = null;
    }
  }

  validSentence(s: ShadowingSentenceDraft) {
    return (
      Number.isFinite(s.startTime) &&
      Number.isFinite(s.endTime) &&
      s.startTime >= 0 &&
      s.endTime > s.startTime &&
      s.endTime <= 86400 &&
      !!s.transcript.trim()
    );
  }

  validDraft() {
    return !!this.draft.title.trim() && this.draft.sentences.every((s) => this.validSentence(s));
  }

  save() {
    if (this.busy() || this.readOnly() || this.reloadRequired() || !this.validDraft()) return;
    // Approval has its own persistence; do not submit a redundant save after reviewing.
    if (this.editingId() && !this.dirty()) {
      this.finishCloseEditor();
      return;
    }
    const revision = this.auth.authRevision();
    this.busy.set(true);
    this.error.set(null);
    this.errorDetail.set(null);
    this.write = this.api
      .save(this.editingId(), this.draft)
      .pipe(timeout(20000), takeUntilDestroyed(this.destroy))
      .subscribe({
        next: () => {
          if (!this.active(revision)) return;
          this.busy.set(false);
          const deepLinked = Boolean(this.navigation.params['lesson']);
          this.finishCloseEditor();
          this.toast.success(this.i18n.translate('adminShadowing.savedSuccess'));
          if (!deepLinked) this.load();
        },
        error: (e) => {
          if (!this.active(revision)) return;
          this.busy.set(false);
          this.reloadRequired.set(
            e.status === 409 || e.name === 'TimeoutError' || !e.status || e.status >= 500,
          );
          this.errorDetail.set(e?.error?.message || null);
          this.error.set(e.status === 409 ? 'adminShadowing.conflict' : 'adminShadowing.saveError');
        },
      });
  }

  upload(event: Event) {
    if (this.busy() || this.readOnly()) return;
    const file = this.extractValidAudio(event);
    if (!file) {
      this.error.set('adminShadowing.audioHint');
      return;
    }
    const revision = this.auth.authRevision();
    this.busy.set(true);
    this.error.set(null);
    this.errorDetail.set(null);
    this.write = this.api
      .upload(file)
      .pipe(timeout(45000), takeUntilDestroyed(this.destroy))
      .subscribe({
        next: (value) => {
          if (!this.active(revision)) return;
          this.draft.audioUrl = value.url;
          this.busy.set(false);
        },
        error: (e) => {
          if (this.active(revision)) {
            this.busy.set(false);
            this.errorDetail.set(e?.error?.message || null);
            this.error.set('adminShadowing.uploadError');
          }
        },
      });
  }

  private extractValidAudio(event: Event): File | null {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file || !file.size || file.size > 20 * 1024 * 1024) return null;
    const type = (file.type || '').split(';')[0].trim().toLowerCase();
    const mimeOk = type !== '' && ALLOWED_AUDIO_MIMES.has(type);
    const extOk =
      (type === '' || type === 'application/octet-stream') && ALLOWED_AUDIO_EXT.test(file.name);
    return mimeOk || extOk ? file : null;
  }

  uploadThumbnail(event: Event) {
    if (this.busy() || this.uploadingThumbnail() || this.readOnly()) return;
    const file = this.extractValidImage(event);
    if (!file) {
      this.error.set('adminShadowing.thumbnailHint');
      return;
    }
    const revision = this.auth.authRevision();
    this.uploadingThumbnail.set(true);
    this.error.set(null);
    this.errorDetail.set(null);
    this.write = this.api
      .uploadThumbnail(file)
      .pipe(timeout(20000), takeUntilDestroyed(this.destroy))
      .subscribe({
        next: (value) => {
          if (!this.active(revision)) return;
          this.draft.thumbnailUrl = value.url;
          this.thumbnailBroken.set(false);
          this.uploadingThumbnail.set(false);
          this.toast.success(this.i18n.translate('adminShadowing.thumbnailUploaded'));
        },
        error: (e) => {
          if (this.active(revision)) {
            this.uploadingThumbnail.set(false);
            this.errorDetail.set(e?.error?.message || null);
            this.error.set('adminShadowing.thumbnailUploadError');
          }
        },
      });
  }

  clearThumbnail() {
    if (this.busy() || this.uploadingThumbnail() || this.readOnly()) return;
    this.draft.thumbnailUrl = null;
    this.thumbnailBroken.set(false);
  }

  onThumbnailUrlChange(value: string) {
    this.draft.thumbnailUrl = value;
    this.thumbnailBroken.set(false);
  }

  private extractValidImage(event: Event): File | null {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file || !file.size || file.size > MAX_IMAGE_BYTES) return null;
    const type = (file.type || '').split(';')[0].trim().toLowerCase();
    const mimeOk = type !== '' && ALLOWED_IMAGE_MIMES.has(type);
    const extOk =
      (type === '' || type === 'application/octet-stream') && ALLOWED_IMAGE_EXT.test(file.name);
    return mimeOk || extOk ? file : null;
  }

  rowActions(lesson: AdminShadowingLesson): MenuItem[] {
    const actions: MenuItem[] = [];
    if (lesson.status === 'DRAFT') {
      actions.push({
        label: this.i18n.translate('adminShadowing.publish'),
        command: () => this.askStatus(lesson, 'PUBLISHED'),
      });
    } else if (lesson.status === 'PUBLISHED') {
      actions.push({
        label: this.i18n.translate('admin.dictation.unpublish'),
        command: () => this.askStatus(lesson, 'DRAFT'),
      });
    }
    if (lesson.status === 'ARCHIVED') {
      actions.push({
        label: this.i18n.translate('adminShadowing.restore'),
        command: () => this.askStatus(lesson, 'DRAFT'),
      });
    } else if (lesson.status !== 'PROCESSING') {
      actions.push(
        { separator: true },
        {
          label: this.i18n.translate('adminShadowing.archive'),
          command: () => this.askStatus(lesson, 'ARCHIVED'),
        },
      );
    }
    return actions;
  }

  askStatus(lesson: AdminShadowingLesson, next: 'DRAFT' | 'PUBLISHED' | 'ARCHIVED') {
    if (!this.busy()) {
      this.opener = this.document.activeElement as HTMLElement | null;
      this.error.set(null);
      this.errorDetail.set(null);
      this.statusReloadRequired.set(false);
      this.statusTarget.set({ lesson, next });
    }
  }

  confirmStatus() {
    const target = this.statusTarget();
    if (!target || this.busy() || this.statusReloadRequired()) return;
    const revision = this.auth.authRevision();
    this.busy.set(true);
    this.error.set(null);
    this.errorDetail.set(null);
    this.write = this.api
      .status(target.lesson, target.next)
      .pipe(timeout(15000), takeUntilDestroyed(this.destroy))
      .subscribe({
        next: () => {
          if (!this.active(revision)) return;
          this.busy.set(false);
          this.statusTarget.set(null);
          this.toast.success(this.i18n.translate('adminShadowing.statusUpdated'));
          this.load();
        },
        error: (e) => {
          if (this.active(revision)) {
            this.busy.set(false);
            const uncertain =
              e.status === 409 || e.name === 'TimeoutError' || !e.status || e.status >= 500;
            this.statusReloadRequired.set(uncertain);
            // A 409 can also be an audio-review policy rejection, not a stale version.
            const versionConflict =
              e.status === 409 &&
              e?.error?.message === 'Nội dung đã thay đổi; tải lại trước khi sửa';
            const audioMessage = versionConflict
              ? null
              : audioPublishMessage(e?.error?.message, (key, params) =>
                  this.i18n.translate(key, params),
                );
            this.errorDetail.set(audioMessage);
            this.error.set(
              audioMessage
                ? 'adminShadowing.publishError'
                : e.status === 409
                  ? 'adminShadowing.conflict'
                  : uncertain
                    ? 'adminModules.saveUncertain'
                    : 'adminShadowing.publishError',
            );
            if (uncertain) this.load();
          }
        },
      });
  }

  statusKey(status: string) {
    return `adminShadowing.status.${status}`;
  }

  statusBadgeClass(status: string) {
    switch (status) {
      case 'PUBLISHED':
        return 'bg-[var(--color-success-50)] text-[var(--color-success-700)]';
      case 'PROCESSING':
        return 'bg-[var(--color-info-50)] text-[var(--color-info-700)]';
      case 'FAILED':
        return 'bg-[var(--color-danger-50)] text-[var(--color-danger-600)]';
      default:
        return 'bg-[var(--color-surface-muted)] text-[var(--color-on-surface-muted)]';
    }
  }

  topicName(id: number | null) {
    return (
      this.topics().find((t) => t.id === id)?.name ?? this.i18n.translate('adminTopics.unassigned')
    );
  }

  asset(value: string | null) {
    if (!value) return '';
    return value.startsWith('/shadowing/catalog-media/') ? `${API_CONFIG.baseUrl}${value}` : value;
  }
}
