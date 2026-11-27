import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  HostListener,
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
import { MessageModule } from 'primeng/message';
import { Subscription, timeout } from 'rxjs';
import { AuthService } from '../../../../core/services/auth.service';
import { PageResponse } from '../../../../core/dto/page-response.dto';
import { PageNavigation, pageIndex } from '../../../../shared/navigation/page-navigation';
import { DropdownDefaultsDirective } from '../../../../shared/directives/dropdown-defaults';
import { StrokeIcon } from '../../../../shared/components/stroke-icon/stroke-icon';
import { AdminPaginationComponent } from '../../components/admin-pagination/admin-pagination';
import {
  AdminShadowingApi,
  AdminShadowingLesson,
  ShadowingLessonDraft,
  ShadowingSentenceDraft,
} from '../../services/admin-shadowing.api';
import { AdminTopic, AdminTopicsApi } from '../../services/admin-topics.api';
import { API_CONFIG } from '../../../../core/config/api.config';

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
  readonly page = signal<PageResponse<AdminShadowingLesson> | null>(null);
  readonly loading = signal(false);
  readonly listFailed = signal(false);
  readonly error = signal<string | null>(null);
  readonly topics = signal<AdminTopic[]>([]);
  readonly topicsError = signal(false);
  readonly busy = signal(false);
  readonly showEditor = signal(false);
  readonly editingId = signal<number | null>(null);
  readonly currentStatus = signal<AdminShadowingLesson['status']>('DRAFT');
  readonly statusTarget = signal<{
    lesson: AdminShadowingLesson;
    next: AdminShadowingLesson['status'];
  } | null>(null);
  readonly reloadRequired = signal(false);
  readonly statusReloadRequired = signal(false);
  readonly levels = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];
  keyword = '';
  draft: ShadowingLessonDraft = emptyDraft();
  readonly editorLoading = signal(false);
  readonly readOnly = computed(() => this.currentStatus() !== 'DRAFT');
  readonly topicOptions = computed(() =>
    this.topics().map((topic) => ({ ...topic, disabled: !topic.active })),
  );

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
        this.busy.set(false);
        this.showEditor.set(false);
        this.statusTarget.set(null);
        this.page.set(null);
        this.loading.set(false);
        this.listFailed.set(false);
        this.topicsError.set(false);
        this.statusReloadRequired.set(false);
        this.draft = emptyDraft();
        this.topics.set([]);
        this.error.set(null);
        this.editorLoading.set(false);
        if (this.auth.isAuthenticated()) {
          this.load();
          this.loadTopics();
        }
      });
    });
    this.destroy.onDestroy(() => {
      this.destroyed = true;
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
    const revision = this.auth.authRevision(),
      request = ++this.request;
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
    const revision = this.auth.authRevision(),
      request = ++this.topicRequest;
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
  open(lesson?: AdminShadowingLesson) {
    if (this.busy()) return;
    this.opener = this.document.activeElement as HTMLElement | null;
    this.error.set(null);
    this.reloadRequired.set(false);
    this.draft = emptyDraft();
    this.editorLoading.set(false);
    this.detail?.unsubscribe();
    this.editingId.set(lesson?.id ?? null);
    this.currentStatus.set(lesson?.status ?? 'DRAFT');
    this.showEditor.set(true);
    if (!lesson) {
      this.draft.sentences.push({ id: null, startTime: 0, endTime: 5, transcript: '' });
      this.baseline = JSON.stringify(this.draft);
      return;
    }
    const revision = this.auth.authRevision(),
      id = lesson.id;
    this.editorLoading.set(true);
    this.detail?.unsubscribe();
    this.detail = this.api
      .one(id)
      .pipe(timeout(15000), takeUntilDestroyed(this.destroy))
      .subscribe({
        next: (value) => {
          if (!this.active(revision) || !this.showEditor() || this.editingId() !== id) return;
          this.currentStatus.set(value.status);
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
  canLeave() {
    return (
      !this.busy() &&
      (!this.dirty() ||
        this.document.defaultView?.confirm(this.i18n.translate('adminShadowing.discard')) === true)
    );
  }
  close() {
    if (!this.canLeave()) return;
    this.detail?.unsubscribe();
    this.showEditor.set(false);
    this.editorLoading.set(false);
  }
  restoreFocus() {
    if (this.opener?.isConnected) this.opener.focus();
    else this.document.getElementById('shadowing-create')?.focus();
  }
  @HostListener('window:beforeunload', ['$event']) beforeUnload(event: BeforeUnloadEvent) {
    if (this.busy() || this.dirty()) {
      event.preventDefault();
      event.returnValue = '';
    }
  }
  @HostListener('document:keydown.escape', ['$event']) escape(event: Event) {
    if (event.defaultPrevented || this.busy()) return;
    if (this.statusTarget()) {
      this.statusTarget.set(null);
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
    const revision = this.auth.authRevision();
    this.busy.set(true);
    this.error.set(null);
    this.write = this.api
      .save(this.editingId(), this.draft)
      .pipe(timeout(20000), takeUntilDestroyed(this.destroy))
      .subscribe({
        next: () => {
          if (!this.active(revision)) return;
          this.busy.set(false);
          this.showEditor.set(false);
          this.load();
        },
        error: (e) => {
          if (!this.active(revision)) return;
          this.busy.set(false);
          this.reloadRequired.set(
            e.status === 409 || e.name === 'TimeoutError' || !e.status || e.status >= 500,
          );
          this.error.set(e.status === 409 ? 'adminShadowing.conflict' : 'adminShadowing.saveError');
        },
      });
  }
  upload(event: Event) {
    const input = event.target as HTMLInputElement,
      file = input.files?.[0];
    input.value = '';
    if (!file || this.busy() || this.readOnly()) return;
    if (
      file.size > 10 * 1024 * 1024 ||
      !file.size ||
      ![
        'audio/mpeg',
        'audio/wav',
        'audio/x-wav',
        'audio/mp4',
        'audio/x-m4a',
        'audio/ogg',
        'audio/webm',
      ].includes(file.type)
    ) {
      this.error.set('adminShadowing.audioHint');
      return;
    }
    const revision = this.auth.authRevision();
    this.busy.set(true);
    this.error.set(null);
    this.write = this.api
      .upload(file)
      .pipe(timeout(30000), takeUntilDestroyed(this.destroy))
      .subscribe({
        next: (value) => {
          if (!this.active(revision)) return;
          this.draft.audioUrl = value.url;
          this.busy.set(false);
        },
        error: () => {
          if (this.active(revision)) {
            this.busy.set(false);
            this.error.set('adminShadowing.uploadError');
          }
        },
      });
  }
  askStatus(lesson: AdminShadowingLesson, next: AdminShadowingLesson['status']) {
    if (!this.busy()) {
      this.opener = this.document.activeElement as HTMLElement | null;
      this.error.set(null);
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
    this.write = this.api
      .status(target.lesson, target.next)
      .pipe(timeout(15000), takeUntilDestroyed(this.destroy))
      .subscribe({
        next: () => {
          if (!this.active(revision)) return;
          this.busy.set(false);
          this.statusTarget.set(null);
          this.load();
        },
        error: (e) => {
          if (this.active(revision)) {
            this.busy.set(false);
            const uncertain =
              e.status === 409 || e.name === 'TimeoutError' || !e.status || e.status >= 500;
            this.statusReloadRequired.set(uncertain);
            this.error.set(
              e.status === 409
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
