import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  HostListener,
  computed,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { HttpClient, HttpErrorResponse, HttpHeaders } from '@angular/common/http';
import { Router } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { ToastService } from '../../../../shared/services/toast.service';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { NgSelectComponent, NgOptionComponent } from '@ng-select/ng-select';
import { MenuItem } from 'primeng/api';
import { DropdownDefaultsDirective } from '../../../../shared/directives/dropdown-defaults';
import { AdminPaginationComponent } from '../../components/admin-pagination/admin-pagination';
import { VocabularyRowActions } from '../admin-vocabulary-page/vocabulary-row-actions';
import { StrokeIcon } from '../../../../shared/components/stroke-icon/stroke-icon';
import { API_CONFIG } from '../../../../core/config/api.config';
import { AdminTopic, AdminTopicsApi } from '../../services/admin-topics.api';
import { AdminClassification } from '../../components/admin-classification/admin-classification';
import { AdminConfirmDialogComponent } from '../../components/admin-confirm-dialog/admin-confirm-dialog';

interface Objective {
  id: string;
  title: string;
  criteria: string;
  required: boolean;
}
interface Content {
  learnerBrief: string;
  estimatedMinutes: number;
  objectives: Objective[];
  vocabulary: string[];
  samplePhrases: string[];
  constraints: string[];
  assessmentNotes: string;
  questions: Array<{ id: string; prompt: string; followUps: string[]; targetSeconds: number }>;
}
interface Draft {
  title: string;
  summary: string;
  level: string;
  lessonMode: string;
  learnerRole: string;
  partnerRole: string;
  background: string;
  opening: string;
  topicIds: number[];
  content: Content;
}
interface Scenario extends Draft {
  id: string;
  status: string;
  publishedVersion: number | null;
  goals: string[];
  draftRevision: number;
  hasUnpublishedChanges: boolean;
}
interface PublishedVersion {
  versionNo: number;
  level: string;
  title: string;
  summary: string;
  promptVersion: string;
  publishedAt: string;
}

type EditorTab = 'general' | 'content' | 'goals' | 'assessment' | 'publish';

@Component({
  selector: 'app-admin-speaking-page',
  standalone: true,
  imports: [
    FormsModule,
    TranslocoDirective,
    NgSelectComponent,
    NgOptionComponent,
    DropdownDefaultsDirective,
    AdminPaginationComponent,
    AdminClassification,
    AdminConfirmDialogComponent,
    VocabularyRowActions,
    StrokeIcon,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './admin-speaking-page.html',
})
export class AdminSpeakingPage {
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly destroy = inject(DestroyRef);
  private readonly topicsApi = inject(AdminTopicsApi);
  private readonly i18n = inject(TranslocoService);
  private readonly toast = inject(ToastService);
  private readonly root = `${API_CONFIG.baseUrl}/admin/speaking`;

  readonly viewMode = signal<'list' | 'editor'>('list');
  readonly editorTab = signal<EditorTab>('general');
  readonly editorTabs: readonly EditorTab[] = [
    'general',
    'content',
    'goals',
    'assessment',
    'publish',
  ];
  readonly assessmentKeys = ['task', 'grammar', 'vocabulary', 'coherence'] as const;

  readonly items = signal<Scenario[]>([]);
  readonly versions = signal<PublishedVersion[]>([]);
  readonly topics = signal<AdminTopic[]>([]);
  readonly error = signal('');
  readonly savedMessage = signal(false);
  readonly saving = signal(false);
  readonly loading = signal(true);
  readonly keyword = signal('');
  readonly levels = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];
  readonly levelFilter = signal<string | null>(null);
  readonly statusFilter = signal<string | null>(null);
  readonly categoryFilter = signal<number | null>(null);
  readonly lessonModeFilter = signal<string | null>(null);
  lessonModeLocked = false;
  editingPublishedVersion: number | null = null;
  readonly statuses = ['DRAFT', 'PUBLISHED', 'ARCHIVED'];
  readonly page = signal(0);
  readonly pageSize = signal(10);
  readonly total = signal(0);
  readonly totalPages = computed(() => Math.max(1, Math.ceil(this.total() / this.pageSize())));
  readonly currentPage = this.page;
  readonly pageItems = this.items;
  readonly activeLang = toSignal(this.i18n.langChanges$, {
    initialValue: this.i18n.getActiveLang(),
  });
  readonly catalogCounts = signal<{ total: number; published: number; draft: number } | null>(null);
  readonly hasActiveFilters = computed(
    () =>
      Boolean(this.keyword().trim()) ||
      this.levelFilter() !== null ||
      this.statusFilter() !== null ||
      this.categoryFilter() !== null ||
      this.lessonModeFilter() !== null,
  );
  private loadGeneration = 0;

  previewOpen = false;
  draft: Draft = this.empty();
  editing: string | null = null;
  revision: number | null = null;
  vocabularyText = '';
  phrasesText = '';
  constraintsText = '';
  pendingAction: { item: Scenario; action: 'publish' | 'unpublish' | 'archive' } | null = null;
  readonly discardPromptTarget = signal<'list' | 'new' | null>(null);
  readonly routeLeaveOpen = signal(false);
  private routeLeaveResolver: ((allow: boolean) => void) | null = null;
  private savedFingerprint = this.fingerprint();

  isDirty() {
    return this.fingerprint() !== this.savedFingerprint;
  }

  canLeave(): boolean | Promise<boolean> {
    if (this.saving()) return false;
    if (!this.isDirty()) return true;
    if (this.routeLeaveOpen()) return false;
    this.routeLeaveOpen.set(true);
    return new Promise<boolean>((resolve) => {
      this.routeLeaveResolver = resolve;
    });
  }

  finishRouteLeave(allow: boolean) {
    this.routeLeaveOpen.set(false);
    const resolve = this.routeLeaveResolver;
    this.routeLeaveResolver = null;
    resolve?.(allow);
  }

  @HostListener('window:beforeunload', ['$event'])
  beforeUnload(event: BeforeUnloadEvent) {
    if (this.isDirty() || this.saving()) {
      event.preventDefault();
      event.returnValue = '';
    }
  }

  private fingerprint() {
    return JSON.stringify({
      draft: this.draft,
      vocabulary: this.vocabularyText,
      phrases: this.phrasesText,
      constraints: this.constraintsText,
    });
  }

  constructor() {
    this.destroy.onDestroy(() => this.finishRouteLeave(false));
    this.reload();
    this.topicsApi
      .all('speaking')
      .pipe(takeUntilDestroyed(this.destroy))
      .subscribe({
        next: (value) => this.topics.set(value),
        error: () => this.error.set('topics'),
      });
  }

  topicDisplayName(topic: AdminTopic): string {
    if (this.activeLang() === 'en' && topic.nameEn?.trim()) return topic.nameEn;
    return topic.name;
  }

  topicChipsFor(topicIds: number[] | undefined): string[] {
    if (!topicIds?.length) return [];
    const byId = new Map(this.topics().map((t) => [t.id, this.topicDisplayName(t)]));
    return topicIds.map((id) => byId.get(id)).filter((name): name is string => Boolean(name));
  }

  goalCountFor(item: Scenario): number {
    return item.content?.objectives?.length || item.goals?.length || 0;
  }

  minutesFor(item: Scenario): number {
    return item.content?.estimatedMinutes || 5;
  }

  clearListFilters() {
    this.keyword.set('');
    this.levelFilter.set(null);
    this.statusFilter.set(null);
    this.categoryFilter.set(null);
    this.lessonModeFilter.set(null);
    this.page.set(0);
    this.reload();
  }

  changePageSize(size: number) {
    this.pageSize.set(size);
    this.page.set(0);
    this.reload();
  }

  rowActions(item: Scenario): MenuItem[] {
    this.activeLang();
    if (item.status === 'ARCHIVED') return [];
    const actions: MenuItem[] = [
      {
        label: this.i18n.translate('adminSpeaking.editLessonAction'),
        command: () => this.edit(item),
      },
      {
        label: this.i18n.translate('adminSpeaking.runSandbox'),
        command: () => this.startSandbox(item.id),
      },
    ];
    if (item.status !== 'PUBLISHED' || item.hasUnpublishedChanges) {
      actions.push({
        label: this.i18n.translate(
          item.publishedVersion !== null
            ? 'adminSpeaking.publishUpdateAction'
            : 'adminSpeaking.publish',
        ),
        command: () => this.requestAction(item, 'publish'),
      });
    }
    if (item.status === 'PUBLISHED') {
      actions.push(
        {
          label: this.i18n.translate('adminSpeaking.unpublish'),
          command: () => this.requestAction(item, 'unpublish'),
        },
        {
          label: this.i18n.translate('adminSpeaking.cloneLessonAction'),
          command: () => this.clone(item),
        },
      );
    }
    actions.push({
      separator: true,
    });
    actions.push({
      label: this.i18n.translate('adminSpeaking.archiveLessonAction'),
      command: () => this.requestAction(item, 'archive'),
    });
    return actions;
  }

  parsedVocabulary(): string[] {
    return this.lines(this.vocabularyText);
  }

  parsedPhrases(): string[] {
    return this.lines(this.phrasesText);
  }

  followUpsText(question: { followUps: string[] }): string {
    return (question.followUps ?? []).join('\n');
  }

  setFollowUps(question: { followUps: string[] }, value: string) {
    question.followUps = this.lines(value)
      .slice(0, 4)
      .map((line) => line.slice(0, 240));
  }

  publishChecks(): Array<{ key: string; tab: EditorTab; ok: boolean }> {
    const d = this.draft;
    const c = d.content;
    const activeTopicIds = new Set(
      this.topics()
        .filter((t) => t.active)
        .map((t) => t.id),
    );
    const hasValidTopics =
      d.topicIds.length >= 1 &&
      (activeTopicIds.size === 0 || d.topicIds.every((id) => activeTopicIds.has(id)));
    const checks: Array<{ key: string; tab: EditorTab; ok: boolean }> = [
      {
        key: 'titleSummary',
        tab: 'general',
        ok:
          Boolean(d.title.trim()) &&
          d.title.trim().length <= 120 &&
          Boolean(d.summary.trim()) &&
          Number.isInteger(Number(c.estimatedMinutes)) &&
          c.estimatedMinutes >= 1 &&
          c.estimatedMinutes <= 30,
      },
      {
        key: 'topics',
        tab: 'general',
        ok: hasValidTopics,
      },
      {
        key: 'contextBrief',
        tab: 'content',
        ok: Boolean(d.background.trim()) && Boolean(c.learnerBrief.trim()),
      },
      {
        key: 'rolesOpening',
        tab: 'content',
        ok:
          Boolean(d.learnerRole.trim()) &&
          Boolean(d.partnerRole.trim()) &&
          Boolean(d.opening.trim()),
      },
      {
        key: 'objectivesCriteria',
        tab: 'goals',
        ok:
          c.objectives.length >= 1 &&
          c.objectives.every((obj) => Boolean(obj.title.trim()) && Boolean(obj.criteria.trim())),
      },
    ];
    if (d.lessonMode === 'TOPIC') {
      checks.push({
        key: 'topicQuestions',
        tab: 'content',
        ok: c.questions.length >= 1 && c.questions.every((q) => Boolean(q.prompt.trim())),
      });
    }
    return checks;
  }

  isPublishReady(): boolean {
    return this.publishChecks().every((item) => item.ok);
  }

  nextEditorTab() {
    const idx = this.editorTabs.indexOf(this.editorTab());
    if (idx >= 0 && idx < this.editorTabs.length - 1) {
      this.editorTab.set(this.editorTabs[idx + 1]);
    }
  }

  openCreate() {
    if (this.saving()) return;
    if (this.viewMode() === 'editor' && this.isDirty()) {
      this.discardPromptTarget.set('new');
      return;
    }
    this.clearDraft();
    this.editorTab.set('general');
    this.viewMode.set('editor');
  }

  backToList() {
    if (this.saving()) return;
    if (this.isDirty()) {
      this.discardPromptTarget.set('list');
      return;
    }
    this.clearDraft();
    this.viewMode.set('list');
  }

  confirmDiscard() {
    const target = this.discardPromptTarget();
    this.discardPromptTarget.set(null);
    this.clearDraft();
    if (target === 'new') {
      this.editorTab.set('general');
      this.viewMode.set('editor');
    } else {
      this.viewMode.set('list');
    }
  }

  reload() {
    this.loading.set(true);
    const generation = ++this.loadGeneration;
    this.loadCatalogCounts();
    const query = new URLSearchParams({
      page: String(this.page()),
      size: String(this.pageSize()),
      q: this.keyword(),
    });
    if (this.levelFilter()) query.set('level', this.levelFilter()!);
    if (this.statusFilter()) query.set('status', this.statusFilter()!);
    if (this.categoryFilter() !== null) query.set('topicId', String(this.categoryFilter()));
    if (this.lessonModeFilter()) query.set('lessonMode', this.lessonModeFilter()!);
    this.http
      .get<{ data: { items: Scenario[]; total: number } }>(`${this.root}/scenarios?${query}`)
      .pipe(takeUntilDestroyed(this.destroy))
      .subscribe({
        next: (value) => {
          if (generation !== this.loadGeneration) return;
          this.items.set(value.data.items);
          this.total.set(value.data.total);
          this.loading.set(false);
        },
        error: () => {
          if (generation !== this.loadGeneration) return;
          this.loading.set(false);
          this.error.set('load');
        },
      });
  }

  private loadCatalogCounts() {
    this.http
      .get<{ data: { catalog?: Array<{ status: string; total: number }> } }>(
        `${this.root}/statistics`,
      )
      .pipe(takeUntilDestroyed(this.destroy))
      .subscribe({
        next: (res) => {
          const rows = res.data?.catalog ?? [];
          let published = 0;
          let draft = 0;
          let archived = 0;
          for (const row of rows) {
            const n = Number(row.total) || 0;
            if (row.status === 'PUBLISHED') published += n;
            else if (row.status === 'DRAFT') draft += n;
            else archived += n;
          }
          this.catalogCounts.set({
            total: published + draft + archived,
            published,
            draft,
          });
        },
        error: () => {},
      });
  }

  save(afterSave?: () => void) {
    if (this.saving()) return;
    const content = this.draft.content;
    const ids = new Set(content.objectives.map((item) => item.id));
    if (
      !this.draft.title.trim() ||
      this.draft.title.length > 120 ||
      content.objectives.length > 10 ||
      ids.size !== content.objectives.length ||
      content.objectives.some((item) => !/^[a-zA-Z0-9_-]{1,64}$/.test(item.id))
    ) {
      this.error.set('invalid');
      return;
    }
    content.vocabulary = this.lines(this.vocabularyText);
    content.samplePhrases = this.lines(this.phrasesText);
    content.constraints = this.lines(this.constraintsText);
    this.saving.set(true);
    this.error.set('');
    this.savedMessage.set(false);
    const url = this.editing ? `${this.root}/scenarios/${this.editing}` : `${this.root}/scenarios`;
    const body = {
      ...this.draft,
      expectedRevision: this.revision,
      goals: content.objectives.map((item) => item.title),
    };
    this.http
      .post<{ data: Scenario }>(url, body)
      .pipe(takeUntilDestroyed(this.destroy))
      .subscribe({
        next: (value) => {
          this.saving.set(false);
          this.applyDraft(value.data, false);
          this.savedMessage.set(true);
          if (!afterSave) this.toast.success(this.i18n.translate('actionFeedback.speakingSaved'));
          this.reload();
          afterSave?.();
        },
        error: (error) => {
          this.saving.set(false);
          this.showError(error, 'save');
        },
      });
  }

  publishFromEditor() {
    if (this.saving() || !this.isPublishReady()) return;
    if (!this.editing || this.isDirty()) {
      this.save(() => this.executePublishCurrent());
      return;
    }
    this.executePublishCurrent();
  }

  private executePublishCurrent() {
    if (!this.editing || this.revision === null || this.saving()) return;
    this.saving.set(true);
    this.error.set('');
    this.http
      .post<{ data: Scenario }>(`${this.root}/scenarios/${this.editing}/publish`, {
        expectedRevision: this.revision,
      })
      .pipe(takeUntilDestroyed(this.destroy))
      .subscribe({
        next: (value) => {
          this.saving.set(false);
          this.applyDraft(value.data, false);
          this.toast.success(this.i18n.translate('actionFeedback.publish'));
          this.reload();
          this.viewMode.set('list');
        },
        error: (error) => {
          this.saving.set(false);
          this.showError(error, 'publish');
        },
      });
  }

  edit(item: Scenario) {
    if (this.saving() || item.status === 'ARCHIVED') return;
    if (this.viewMode() === 'editor' && !this.canLeave()) return;
    this.applyDraft(item, true);
    this.viewMode.set('editor');
  }

  private applyDraft(item: Scenario, resetTab: boolean) {
    this.previewOpen = false;
    this.discardPromptTarget.set(null);
    if (resetTab) this.editorTab.set('general');
    this.editing = item.id;
    this.revision = item.draftRevision;
    this.editingPublishedVersion = item.publishedVersion;
    this.lessonModeLocked = item.publishedVersion !== null;
    this.draft = structuredClone({
      title: item.title,
      summary: item.summary,
      level: item.level,
      lessonMode: item.lessonMode ?? 'ROLEPLAY',
      learnerRole: item.learnerRole,
      partnerRole: item.partnerRole,
      background: item.background,
      opening: item.opening,
      topicIds: item.topicIds ?? [],
      content: item.content ?? this.empty().content,
    });
    if (!this.draft.content.objectives.length && item.goals.length) {
      this.draft.content.objectives = item.goals.map((title, index) => ({
        id: `goal-${index + 1}`,
        title,
        criteria: '',
        required: true,
      }));
    }
    this.draft.content.questions ??= [];
    this.vocabularyText = this.draft.content.vocabulary.join('\n');
    this.phrasesText = this.draft.content.samplePhrases.join('\n');
    this.constraintsText = this.draft.content.constraints.join('\n');
    this.error.set('');
    this.savedFingerprint = this.fingerprint();
    if (item.publishedVersion !== null) this.loadVersions(item.id);
    else this.versions.set([]);
  }

  loadVersions(id: string) {
    this.http
      .get<{ data: PublishedVersion[] }>(`${this.root}/scenarios/${id}/versions`)
      .pipe(takeUntilDestroyed(this.destroy))
      .subscribe({
        next: (value) => {
          if (this.editing === id) this.versions.set(value.data);
        },
        error: () => this.versions.set([]),
      });
  }

  restoreVersion(versionNo: number) {
    if (!this.editing || this.revision === null || this.saving() || !this.canLeave()) return;
    this.saving.set(true);
    this.error.set('');
    this.http
      .post<{ data: Scenario }>(
        `${this.root}/scenarios/${this.editing}/versions/${versionNo}/restore`,
        {
          expectedRevision: this.revision,
        },
      )
      .pipe(takeUntilDestroyed(this.destroy))
      .subscribe({
        next: (value) => {
          this.saving.set(false);
          this.applyDraft(value.data, false);
          this.reload();
        },
        error: (error) => {
          this.saving.set(false);
          this.showError(error, 'restore');
        },
      });
  }

  startSandbox(id: string) {
    if (this.saving()) return;
    if (this.editing === id && this.isDirty()) {
      this.error.set('sandboxSaveFirst');
      return;
    }
    this.saving.set(true);
    this.error.set('');
    const headers = new HttpHeaders({ 'Idempotency-Key': crypto.randomUUID() });
    this.http
      .post<{ data: { id: string } }>(
        `${this.root}/scenarios/${id}/sandbox`,
        { supportMode: 'HINTS', durationSeconds: 300 },
        { headers },
      )
      .pipe(takeUntilDestroyed(this.destroy))
      .subscribe({
        next: (value) => {
          this.saving.set(false);
          void this.router.navigate(['/home/speaking/sessions', value.data.id]);
        },
        error: (error) => {
          this.saving.set(false);
          this.showError(error, 'sandbox');
        },
      });
  }

  reset() {
    this.backToList();
  }

  private clearDraft() {
    this.previewOpen = false;
    this.savedMessage.set(false);
    this.discardPromptTarget.set(null);
    this.versions.set([]);
    this.draft = this.empty();
    this.editing = null;
    this.revision = null;
    this.editingPublishedVersion = null;
    this.lessonModeLocked = false;
    this.vocabularyText = '';
    this.phrasesText = '';
    this.constraintsText = '';
    this.error.set('');
    this.savedFingerprint = this.fingerprint();
  }

  addObjective() {
    if (this.draft.content.objectives.length >= 10 || this.saving()) return;
    this.draft.content.objectives.push({
      id: crypto.randomUUID(),
      title: '',
      criteria: '',
      required: true,
    });
  }

  addQuestion() {
    if (this.saving() || this.draft.content.questions.length >= 10) return;
    this.draft.content.questions.push({
      id: crypto.randomUUID(),
      prompt: '',
      followUps: [],
      targetSeconds: 60,
    });
  }

  removeQuestion(index: number) {
    if (!this.saving()) this.draft.content.questions.splice(index, 1);
  }

  moveQuestion(index: number, delta: number) {
    const questions = this.draft.content.questions;
    const next = index + delta;
    if (this.saving() || next < 0 || next >= questions.length) return;
    [questions[index], questions[next]] = [questions[next], questions[index]];
  }

  removeObjective(index: number) {
    if (!this.saving()) this.draft.content.objectives.splice(index, 1);
  }

  requestAction(item: Scenario, action: 'publish' | 'unpublish' | 'archive') {
    if (!this.saving()) this.pendingAction = { item, action };
  }

  confirmAction() {
    const pending = this.pendingAction;
    if (!pending || this.saving()) return;
    if (this.editing === pending.item.id && !this.canLeave()) return;
    this.saving.set(true);
    this.error.set('');
    this.http
      .post<{ data: Scenario }>(`${this.root}/scenarios/${pending.item.id}/${pending.action}`, {
        expectedRevision: pending.item.draftRevision,
      })
      .pipe(takeUntilDestroyed(this.destroy))
      .subscribe({
        next: (value) => {
          this.saving.set(false);
          this.pendingAction = null;
          this.toast.success(this.i18n.translate(`actionFeedback.${pending.action}`));
          if (this.editing === value.data.id) {
            this.clearDraft();
            this.viewMode.set('list');
          }
          this.reload();
        },
        error: (error) => {
          this.saving.set(false);
          this.pendingAction = null;
          this.showError(error, pending.action);
        },
      });
  }

  clone(item: Scenario) {
    if (!this.canLeave()) return;
    this.saving.set(true);
    this.http
      .post<{ data: Scenario }>(`${this.root}/scenarios/${item.id}/clone`, {})
      .pipe(takeUntilDestroyed(this.destroy))
      .subscribe({
        next: (value) => {
          this.saving.set(false);
          this.applyDraft(value.data, true);
          this.viewMode.set('editor');
          this.toast.success(this.i18n.translate('actionFeedback.cloned'));
          this.reload();
        },
        error: (error) => {
          this.saving.set(false);
          this.showError(error, 'clone');
        },
      });
  }

  private showError(error: unknown, fallback: string) {
    this.error.set(
      error instanceof HttpErrorResponse && error.status === 409 ? 'revision' : fallback,
    );
  }

  private lines(value: string) {
    return value
      .split('\n')
      .map((item) => item.trim())
      .filter(Boolean);
  }

  private empty(): Draft {
    return {
      title: '',
      summary: '',
      level: 'A2',
      lessonMode: 'ROLEPLAY',
      learnerRole: '',
      partnerRole: '',
      background: '',
      opening: '',
      topicIds: [],
      content: {
        learnerBrief: '',
        estimatedMinutes: 5,
        objectives: [],
        vocabulary: [],
        samplePhrases: [],
        constraints: [],
        assessmentNotes: '',
        questions: [],
      },
    };
  }
}
