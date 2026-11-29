import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  HostListener,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { NgSelectComponent, NgOptionComponent } from '@ng-select/ng-select';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { firstValueFrom, timeout } from 'rxjs';
import { HttpErrorResponse } from '@angular/common/http';
import { WritingApi, writingError } from '../../../writing/api/writing.api';
import { WritingTaskTypesStore } from '../../../writing/api/writing-task-types.store';
import { AdminWritingTask, WritingDocument } from '../../../writing/api/writing.models';
import { DropdownDefaultsDirective } from '../../../../shared/directives/dropdown-defaults';
import { AdminTopic, AdminTopicsApi } from '../../services/admin-topics.api';
import { StrokeIcon } from '../../../../shared/components/stroke-icon/stroke-icon';
import { AdminWritingTypes } from '../../components/admin-writing-types/admin-writing-types';
import { ToastService } from '../../../../shared/services/toast.service';
import { WritingAdminPreview } from '../../../writing/components/writing-admin-preview';
import {
  ConfirmDialog,
  ConfirmationService,
} from '../../../../shared/components/confirm-dialog/confirm-dialog';
type WritingEditorTab = 'general' | 'requirements' | 'preview' | 'publication';
const control = (value = '', required = false) =>
  new FormControl(value, { nonNullable: true, validators: required ? Validators.required : [] });
@Component({
  selector: 'app-admin-writing-editor',
  standalone: true,
  imports: [
    ReactiveFormsModule,
    WritingAdminPreview,
    ConfirmDialog,
    StrokeIcon,
    AdminWritingTypes,
    RouterLink,
    TranslocoDirective,
    NgSelectComponent,
    NgOptionComponent,
    DropdownDefaultsDirective,
  ],
  providers: [ConfirmationService],
  templateUrl: './admin-writing-editor.html',
  styleUrl: '../../styles/admin-shells.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AdminWritingEditor {
  private readonly toast = inject(ToastService);
  private readonly confirmation = inject(ConfirmationService);
  private readonly api = inject(WritingApi);
  private readonly topicsApi = inject(AdminTopicsApi);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  readonly i18n = inject(TranslocoService);
  readonly task = signal<AdminWritingTask | null>(null);
  readonly topics = signal<AdminTopic[]>([]);
  readonly busy = signal(false);
  readonly loading = signal(true);
  readonly error = signal('');
  readonly preview = signal(false);
  readonly tab = signal<WritingEditorTab>('general');
  readonly tabs: readonly WritingEditorTab[] = [
    'general',
    'requirements',
    'preview',
    'publication',
  ];
  selectTab(tab: WritingEditorTab) {
    this.tab.set(tab);
    if (tab === 'preview') this.preview.set(true);
  }
  tabKey(event: KeyboardEvent, current: WritingEditorTab) {
    let index = this.tabs.indexOf(current);
    switch (event.key) {
      case 'ArrowRight':
        index = (index + 1) % this.tabs.length;
        break;
      case 'ArrowLeft':
        index = (index + this.tabs.length - 1) % this.tabs.length;
        break;
      case 'Home':
        index = 0;
        break;
      case 'End':
        index = this.tabs.length - 1;
        break;
      default:
        return;
    }
    event.preventDefault();
    const next = this.tabs[index];
    this.selectTab(next);
    window.document.getElementById(`writing-tab-${next}`)?.focus();
    window.document
      .getElementById(`writing-tab-${next}`)
      ?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
  readonly versions = signal<
    { id: string; version_number: number; state: string; published_at: string | null }[]
  >([]);
  readonly levels = ['A1', 'A2', 'B1', 'B2'];
  readonly taskTypes = inject(WritingTaskTypesStore);
  readonly reason = control();
  private dead = false;
  private pendingAction: {
    task: AdminWritingTask;
    action: string;
    reason: string;
    key: string;
  } | null = null;
  private pending: {
    key: string;
    document: WritingDocument;
    id: string | null;
    revision: number;
    draftRevision: number;
  } | null = null;
  readonly form = new FormGroup({
    title: control('', true),
    level: control('A1', true),
    type: control('', true),
    categoryId: new FormControl<number | null>(null),
    summaryVi: control('', true),
    summaryEn: control('', true),
    prompt: control('', true),
    recipient: control('', true),
    purpose: control('', true),
    points: control('', true),
    min: new FormControl(30, {
      nonNullable: true,
      validators: [Validators.required, Validators.min(20), Validators.max(1000)],
    }),
    max: new FormControl(60, {
      nonNullable: true,
      validators: [Validators.required, Validators.min(20), Validators.max(1000)],
    }),
    minutes: new FormControl(10, {
      nonNullable: true,
      validators: [Validators.required, Validators.min(1), Validators.max(120)],
    }),
    rights: control('', true),
    editorialNotes: control(),
  });
  constructor() {
    void this.taskTypes.load(true);
    inject(DestroyRef).onDestroy(() => (this.dead = true));
    void this.load();
  }
  async load() {
    try {
      this.topics.set(await firstValueFrom(this.topicsApi.all('writing')));
      const id = this.route.snapshot.paramMap.get('lessonId');
      if (id) this.accept(await firstValueFrom(this.api.adminLesson(id)));
    } catch (e) {
      if (!this.dead) this.error.set(writingError(e));
    } finally {
      if (!this.dead) this.loading.set(false);
    }
  }
  private accept(task: AdminWritingTask) {
    if (this.dead) return;
    this.task.set(task);
    void this.loadVersions(task.id);
    const d = task.document;
    this.form.reset({
      title: d.title,
      level: d.level,
      type: d.type,
      categoryId: d.categoryId,
      summaryVi: d.summary.vi,
      summaryEn: d.summary.en,
      prompt: d.prompt,
      recipient: d.recipient,
      purpose: d.purpose,
      points: d.points.map((p) => p.text).join('\n'),
      min: d.min,
      max: d.max,
      minutes: d.minutes,
      rights: d.rights,
      editorialNotes: d.editorialNotes ?? '',
    });
  }
  document(): WritingDocument {
    const f = this.form.getRawValue(),
      original = this.task()?.document;
    return {
      title: f.title,
      level: f.level,
      type: f.type as WritingDocument['type'],
      categoryId: f.categoryId,
      summary: { vi: f.summaryVi, en: f.summaryEn },
      prompt: f.prompt,
      recipient: f.recipient,
      purpose: f.purpose,
      points: f.points
        .split('\n')
        .filter((p) => p.trim())
        .map((text, i) => ({ id: original?.points[i]?.id ?? `point-${i + 1}`, text: text.trim() })),
      min: f.min,
      max: f.max,
      minutes: f.minutes,
      rights: f.rights,
      editorialNotes: f.editorialNotes,
      checklist: original?.checklist ?? [
        {
          vi: 'Tôi đã đề cập đủ các ý trong đề.',
          en: 'I have covered the required content points.',
        },
        {
          vi: 'Tôi đã kiểm tra câu, chính tả và dấu câu.',
          en: 'I have checked sentences, spelling and punctuation.',
        },
      ],
      rubricVersion: 'TN_GENERAL_WRITING_V1',
    };
  }
  private async loadVersions(id: string) {
    try {
      const rows = await firstValueFrom(this.api.adminVersions(id));
      if (!this.dead && this.task()?.id === id) this.versions.set(rows);
    } catch {
      /* Editorial save is already acknowledged. */
    }
  }
  async save() {
    if (this.busy() || this.pendingAction || this.confirmation.pending) return;
    this.form.markAllAsTouched();
    if (
      this.form.invalid ||
      this.document().points.length < 2 ||
      this.document().points.length > 4 ||
      this.form.controls.max.value < this.form.controls.min.value
    ) {
      const general = ['title', 'level', 'type', 'summaryVi', 'summaryEn'] as const;
      this.selectTab(
        general.some((key) => this.form.controls[key].invalid)
          ? 'general'
          : this.form.controls.rights.invalid
            ? 'publication'
            : 'requirements',
      );
      this.error.set('WRITING_CONTENT_INVALID');
      // Wait for the error summary and newly selected panel to render.
      setTimeout(() => {
        if (!this.dead) window.document.getElementById('writing-admin-error')?.focus();
      }, 0);
      return;
    }
    const document = this.document(),
      task = this.task();
    if (this.pending && JSON.stringify(this.pending.document) !== JSON.stringify(document)) {
      this.error.set('WRITING_SYNC_UNKNOWN');
      return;
    }
    this.pending ??= {
      key: crypto.randomUUID(),
      document,
      id: task?.id ?? null,
      revision: task?.revision ?? 0,
      draftRevision: task?.draftRevision ?? 0,
    };
    const operation = this.pending;
    this.busy.set(true);
    this.error.set('');
    try {
      const task = await firstValueFrom(
        this.api
          .saveDocument(
            operation.id,
            operation.revision,
            operation.draftRevision,
            operation.document,
            operation.key,
          )
          .pipe(timeout(15000)),
      );
      if (this.dead) return;
      this.pending = null;
      this.accept(task);
      this.toast.success(this.i18n.translate('actionFeedback.writingSaved'));
      if (!operation.id)
        await this.router.navigate(['/admin/writing/lessons', task.id, 'edit'], {
          replaceUrl: true,
        });
    } catch (e) {
      if (!this.dead) {
        if (e instanceof HttpErrorResponse && e.status >= 400 && e.status < 500 && e.status !== 408)
          this.pending = null;
        this.error.set(writingError(e));
        this.toast.error(this.i18n.translate(`writing.errors.${this.error()}`));
      }
    } finally {
      if (!this.dead) this.busy.set(false);
    }
  }
  async action(action: string) {
    const task = this.task();
    if (!task || this.busy() || this.form.dirty || this.pending || this.confirmation.pending)
      return;
    if (this.pendingAction && this.pendingAction.action !== action) {
      this.error.set('WRITING_SYNC_UNKNOWN');
      return;
    }
    if (
      ['block-access', 'unblock-access'].includes(action) &&
      this.reason.value.trim().length < 5
    ) {
      this.error.set('WRITING_CONTENT_INVALID');
      return;
    }
    if (
      ['archive', 'block-access'].includes(action) &&
      !(await this.confirmation.ask({
        title: this.i18n.translate(
          `writing.${action === 'archive' ? 'archiveTitle' : 'blockTitle'}`,
        ),
        message: this.i18n.translate(
          `writing.${action === 'archive' ? 'archiveConfirm' : 'blockConfirm'}`,
          { title: task.document.title },
        ),
        confirmLabel: this.i18n.translate(`writing.${action === 'archive' ? 'archive' : 'block'}`),
        cancelLabel: this.i18n.translate('writing.confirmCancel'),
        danger: action === 'block-access',
      }))
    )
      return;
    if (this.dead || this.busy() || this.form.dirty || this.pending || this.task() !== task) return;
    this.pendingAction ??= { task, action, reason: this.reason.value, key: crypto.randomUUID() };
    const operation = this.pendingAction;
    this.busy.set(true);
    this.error.set('');
    try {
      const result = await firstValueFrom(
        this.api
          .adminAction(operation.task, operation.action, operation.reason, operation.key)
          .pipe(timeout(15000)),
      );
      if (!this.dead) {
        this.pendingAction = null;
        this.accept(result);
        this.toast.success(this.i18n.translate(`actionFeedback.${operation.action}`));
      }
    } catch (e) {
      if (!this.dead) {
        if (e instanceof HttpErrorResponse && e.status >= 400 && e.status < 500 && e.status !== 408)
          this.pendingAction = null;
        this.error.set(writingError(e));
        this.toast.error(this.i18n.translate(`writing.errors.${this.error()}`));
      }
    } finally {
      if (!this.dead) this.busy.set(false);
    }
  }
  @HostListener('window:beforeunload', ['$event']) beforeUnload(event: BeforeUnloadEvent) {
    if (this.form.dirty || this.pending || this.pendingAction) {
      event.preventDefault();
      event.returnValue = '';
    }
  }
  private readonly typeManager = viewChild(AdminWritingTypes);
  canLeave(): boolean | Promise<boolean> {
    if (this.typeManager()?.canLeave() === false) return false;
    if (this.busy() || this.confirmation.pending) return false;
    if (!(this.form.dirty || this.pending || this.pendingAction)) return true;
    return this.confirmation.ask({
      title: this.i18n.translate('writing.leaveTitle'),
      message: this.i18n.translate(
        this.pending || this.pendingAction
          ? 'writing.adminPendingLeaveHint'
          : 'writing.adminLeaveHint',
      ),
      confirmLabel: this.i18n.translate('writing.leave'),
      cancelLabel: this.i18n.translate('writing.stay'),
      danger: true,
    });
  }
}
