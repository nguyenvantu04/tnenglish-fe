import { ChangeDetectionStrategy, Component, HostListener, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DatePipe } from '@angular/common';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { TranslocoDirective } from '@jsverse/transloco';
import { NgSelectComponent, NgOptionComponent } from '@ng-select/ng-select';
import { DialogModule } from 'primeng/dialog';
import { DropdownDefaultsDirective } from '../../../../shared/directives/dropdown-defaults';
import {
  ReadingApi,
  readingError,
  readingWriteNeedsReplay,
} from '../../../reading/api/reading.api';
import {
  AnswerKey,
  DraftDocument,
  FieldError,
  QuestionGroup,
  QuestionType,
  ReadingAnswer,
  SKILLS,
  Slot,
  SlotResult,
  Workspace,
  emptyDocument,
  QUESTION_TYPES,
} from '../../../reading/api/reading.models';
import { registerReadingTranslations } from '../../../reading/reading.i18n';
import { AdminTopic, AdminTopicsApi } from '../../services/admin-topics.api';
import { ReadingExerciseLayout } from '../../../reading/components/reading-exercise-layout';
import { ToastService } from '../../../../shared/services/toast.service';
import { StrokeIcon } from '../../../../shared/components/stroke-icon/stroke-icon';

@Component({
  selector: 'app-admin-reading-editor',
  standalone: true,
  imports: [
    FormsModule,
    DatePipe,
    RouterLink,
    TranslocoDirective,
    NgSelectComponent,
    NgOptionComponent,
    DropdownDefaultsDirective,
    DialogModule,
    ReadingExerciseLayout,
    StrokeIcon,
  ],
  templateUrl: './admin-reading-editor.html',
  styleUrl: '../../../reading/pages/reading-workspace.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AdminReadingEditor {
  readonly i18n = registerReadingTranslations();
  private readonly toast = inject(ToastService);
  private readonly api = inject(ReadingApi);
  private readonly topics = inject(AdminTopicsApi);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  document: DraftDocument = emptyDocument();
  readonly workspace = signal<Workspace | null>(null);
  readonly categories = signal<AdminTopic[]>([]);
  readonly loading = signal(false);
  readonly busy = signal(false);
  readonly error = signal('');
  readonly fields = signal<FieldError[]>([]);
  readonly dirty = signal(false);
  readonly saved = signal(false);
  readonly tab = signal('metadata');
  readonly previewAnswers = signal<ReadingAnswer[]>([]);
  readonly previewResults = signal<SlotResult[]>([]);
  readonly valid = signal(false);
  readonly types = QUESTION_TYPES;
  readonly skills = SKILLS;
  newType: QuestionType = 'SINGLE_CHOICE';
  confirmAction = '';
  confirmVisible = false;
  reason = '';
  leaveVisible = false;
  private leaveResolver: ((value: boolean) => void) | null = null;
  private bypass = false;
  private saveKey: string = crypto.randomUUID();
  private saveSnapshot: DraftDocument | null = null;
  readonly id = this.route.snapshot.paramMap.get('lessonId');
  readonly loadFailed = signal(false);
  readonly uncertain = signal(false);
  readonly categoryError = signal(false);
  readonly versions = signal<
    {
      id: string;
      versionNumber: number;
      state: string;
      title: string;
      revision: number;
      publishedAt: string | null;
    }[]
  >([]);
  readonly versionsLoading = signal(false);
  readonly versionsError = signal(false);
  private operation: {
    action: string;
    key: string;
    revision: number;
    reason: string | null;
  } | null = null;
  private saveRevision: number | null = null;
  editorLocked() {
    return (
      this.busy() ||
      this.uncertain() ||
      this.operationPending() ||
      (!!this.workspace() && !this.workspace()!.hasDraft && this.tab() !== 'preview')
    );
  }
  readonly operationPending = signal(false);
  retryOperation() {
    if (this.operation?.action === 'draft') void this.createDraft();
    else if (this.operation) {
      this.confirmAction = this.operation.action;
      void this.confirm();
    }
  }
  selectTab(value: string) {
    this.tab.set(value);
    if (value === 'versions') void this.loadVersions();
  }
  async loadVersions() {
    const id = this.workspace()?.lesson.id;
    if (!id || this.versionsLoading()) return;
    this.versionsLoading.set(true);
    this.versionsError.set(false);
    try {
      this.versions.set(await firstValueFrom(this.api.versions(id)));
    } catch {
      this.versionsError.set(true);
    } finally {
      this.versionsLoading.set(false);
    }
  }
  async reload() {
    if (this.busy()) return;
    if (await this.canLeave()) await this.load();
  }
  resetPreview() {
    this.previewAnswers.set([]);
    this.previewResults.set([]);
  }
  retryCategories() {
    this.categoryError.set(false);
    this.topics.all('reading').subscribe({
      next: (c) => this.categories.set(c),
      error: () => this.categoryError.set(true),
    });
  }
  errorKey() {
    const key = `reading.errors.${this.error()}`;
    return this.i18n.translate(key) === key ? 'reading.unknownError' : key;
  }
  fieldMessage(field: FieldError) {
    const key = `reading.validationErrors.${field.code}`;
    return this.i18n.translate(key) === key ? 'reading.validationUnknown' : key;
  }
  fieldLocation(field: FieldError) {
    const path = field.path;
    const group = path.match(/groups\[(\d+)\]/);
    const slot = path.match(/slots\[(\d+)\]/);
    const paragraph = path.match(/paragraphs\[(\d+)\]/);
    const key = path.startsWith('key.')
      ? this.document.content.groups
          .flatMap((g) => g.slots)
          .find((s) => path.startsWith(`key.${s.id}.`))
      : null;
    const label = path.includes('provenance')
      ? 'sourceRights'
      : path.startsWith('metadata.')
        ? ((
            {
              title: 'titleLabel',
              summaryVi: 'summaryVi',
              summaryEn: 'summaryEn',
              level: 'level',
              categoryId: 'category',
              format: 'format',
              suggestedMinutes: 'suggestedMinutes',
            } as Record<string, string>
          )[path.split('.')[1]] ?? 'metadata')
        : paragraph
          ? 'paragraph'
          : key
            ? 'questionSection'
            : group
              ? 'questionEditor'
              : 'fieldError';
    return [
      this.i18n.translate(`reading.${label}`),
      paragraph ? this.label(Number(paragraph[1])) : '',
      group ? this.i18n.translate('reading.groupLabel', { number: Number(group[1]) + 1 }) : '',
      slot ? this.i18n.translate('reading.questionLabel', { number: Number(slot[1]) + 1 }) : '',
    ]
      .filter(Boolean)
      .join(' · ');
  }
  jumpField(field: FieldError) {
    const path = field.path;
    const groupMatch = path.match(/groups\[(\d+)\]/);
    const paragraphMatch = path.match(/paragraphs\[(\d+)\]/);
    let target = '';
    if (path.startsWith('metadata.')) {
      this.tab.set('metadata');
      const name = path.replace('metadata.provenance.', '').replace('metadata.', '');
      target =
        (
          {
            title: 'reading-edit-title',
            summaryVi: 'reading-edit-summary-vi',
            summaryEn: 'reading-edit-summary-en',
            level: 'reading-edit-level',
            categoryId: 'reading-edit-category',
            format: 'reading-edit-format',
            suggestedMinutes: 'reading-edit-minutes',
            sourceName: 'reading-edit-source',
            author: 'reading-edit-author',
            sourceUrl: 'reading-edit-source-url',
            rightsUrl: 'reading-edit-rights-url',
            license: 'reading-edit-license',
            attribution: 'reading-edit-attribution',
            levelBasis: 'reading-edit-basis',
            questionAuthor: 'reading-edit-question-author',
            provenance: 'reading-rights-confirmed',
          } as Record<string, string>
        )[name] ?? 'reading-edit-title';
    } else if (paragraphMatch) {
      this.tab.set('content');
      target = 'edit-paragraph-' + this.document.content.paragraphs[Number(paragraphMatch[1])]?.id;
    } else {
      this.tab.set('questionEditor');
      const group = groupMatch
        ? this.document.content.groups[Number(groupMatch[1])]
        : this.document.content.groups.find((g) =>
            g.slots.some((s) => path.startsWith(`key.${s.id}.`)),
          );
      const slotMatch = path.match(/slots\[(\d+)\]/);
      const slot = slotMatch
        ? group?.slots[Number(slotMatch[1])]
        : group?.slots.find((s) => path.startsWith(`key.${s.id}.`));
      const field = path.split('.').at(-1) ?? '';
      const slotFields: Record<string, string> = {
        prompt: 'prompt-',
        skill: 'skill-',
        paragraphId: 'paragraph-',
        maxWords: 'max-',
        optionId: 'key-',
        value: 'tf-',
        acceptedAnswers: 'aliases-',
        explanationVi: 'explanation-vi-',
        explanationEn: 'explanation-en-',
        evidence: 'evidence-',
        noEvidenceReason: 'no-evidence-',
        key: 'key-',
      };
      const groupFields: Record<string, string> = {
        instructionVi: 'instruction-vi-',
        instructionEn: 'instruction-en-',
        prompt: 'group-prompt-',
        wordBank: 'bank-',
      };
      target =
        slot && slotFields[field]
          ? slotFields[field] + slot.id
          : group && groupFields[field]
            ? groupFields[field] + group.id
            : group
              ? 'edit-group-' + group.id
              : 'reading-new-type';
    }
    setTimeout(() => {
      const element = document.getElementById(target);
      element?.scrollIntoView({ block: 'center' });
      element?.focus({ preventScroll: true });
    }, 0);
  }
  private showFields(fields: FieldError[]) {
    this.fields.set(fields);
    if (fields.length)
      setTimeout(() => document.getElementById('reading-validation-summary')?.focus(), 0);
  }
  constructor() {
    this.retryCategories();
    if (this.id) void this.load();
  }
  async load() {
    if (!this.id) return;
    this.loading.set(true);
    this.error.set('');
    this.loadFailed.set(false);
    try {
      const workspace = await firstValueFrom(this.api.workspace(this.id));
      this.apply(workspace);
    } catch (e) {
      this.error.set(readingError(e));
      this.loadFailed.set(true);
    } finally {
      this.loading.set(false);
    }
  }
  private apply(workspace: Workspace) {
    this.workspace.set(workspace);
    this.document = structuredClone(workspace.document);
    this.dirty.set(false);
    this.saved.set(false);
    this.fields.set([]);
    this.valid.set(false);
    this.saveSnapshot = null;
    this.saveRevision = null;
    this.uncertain.set(false);
    this.operation = null;
    this.operationPending.set(false);
    this.saveKey = crypto.randomUUID();
    this.previewResults.set([]);
    this.previewAnswers.set([]);
  }
  changed() {
    if (this.editorLocked()) return;
    this.dirty.set(true);
    this.saved.set(false);
    this.valid.set(false);
    this.previewResults.set([]);
    this.saveSnapshot = null;
    this.saveRevision = null;
    this.saveKey = crypto.randomUUID();
  }
  async save(notify = true) {
    if (
      this.busy() ||
      this.loadFailed() ||
      this.operationPending() ||
      (this.workspace() && !this.workspace()!.hasDraft)
    )
      return;
    this.busy.set(true);
    this.error.set('');
    this.fields.set([]);
    this.saveSnapshot ??= structuredClone(this.document);
    this.saveRevision ??= this.workspace()?.lesson.draftRevision ?? 0;
    try {
      const current = this.workspace();
      const result = await firstValueFrom(
        current
          ? this.api.saveDraft(
              current.lesson.id,
              this.saveRevision,
              this.saveSnapshot,
              this.saveKey,
            )
          : this.api.create(this.saveSnapshot, this.saveKey),
      );
      this.apply(result);
      this.saved.set(true);
      if (notify) this.toast.success(this.i18n.translate('actionFeedback.readingSaved'));
      if (!this.id) {
        this.bypass = true;
        await this.router.navigate(['/admin/reading/lessons', result.lesson.id, 'edit'], {
          replaceUrl: true,
        });
      }
    } catch (e) {
      const replay = readingWriteNeedsReplay(e);
      this.uncertain.set(replay);
      if (!replay) {
        this.saveSnapshot = null;
        this.saveRevision = null;
        this.saveKey = crypto.randomUUID();
      }
      this.failure(e);
    } finally {
      this.busy.set(false);
    }
  }
  async createDraft() {
    const current = this.workspace();
    if (!current || this.busy()) return;
    this.operation ??= {
      action: 'draft',
      key: crypto.randomUUID(),
      revision: current.lesson.lessonRevision,
      reason: null,
    };
    this.operationPending.set(true);
    this.busy.set(true);
    this.error.set('');
    try {
      this.apply(
        await firstValueFrom(
          this.api.draft(current.lesson.id, this.operation.revision, this.operation.key),
        ),
      );
      this.toast.success(this.i18n.translate('actionFeedback.draftCreated'));
    } catch (e) {
      this.failure(e);
    } finally {
      this.busy.set(false);
    }
  }
  async validate() {
    if (this.busy() || this.operationPending() || this.uncertain() || this.loadFailed()) return;
    if (!this.workspace() || this.dirty()) await this.save(false);
    const current = this.workspace();
    if (!current || this.dirty() || this.uncertain() || this.error()) return;
    this.busy.set(true);
    this.error.set('');
    try {
      const result = await firstValueFrom(this.api.validate(current.lesson.id));
      this.showFields(result.fieldErrors);
      this.valid.set(result.valid);
      if (result.valid) this.toast.success(this.i18n.translate('actionFeedback.validationValid'));
      else this.toast.warning(this.i18n.translate('actionFeedback.validationInvalid'));
    } catch (e) {
      this.failure(e);
    } finally {
      this.busy.set(false);
    }
  }
  action(name: string) {
    if (this.operation && this.operation.action !== name) return;
    this.confirmAction = name;
    this.reason = this.operation?.reason ?? '';
    this.confirmVisible = true;
  }
  async confirm() {
    const current = this.workspace();
    if (!current || this.busy()) return;
    if (this.confirmAction === 'publish' && this.dirty()) {
      this.confirmVisible = false;
      await this.save();
      return;
    }
    this.busy.set(true);
    this.error.set('');
    this.operation ??= {
      action: this.confirmAction,
      key: crypto.randomUUID(),
      revision: current.lesson.lessonRevision,
      reason: this.reason || null,
    };
    this.operationPending.set(true);
    const completedAction = this.operation.action;
    try {
      this.apply(
        await firstValueFrom(
          this.api.mutate(
            current.lesson.id,
            this.operation.action,
            this.operation.revision,
            this.operation.reason,
            this.operation.key,
          ),
        ),
      );
      this.confirmVisible = false;
      this.toast.success(this.i18n.translate(`actionFeedback.${completedAction}`));
    } catch (e) {
      this.failure(e);
    } finally {
      this.busy.set(false);
    }
  }
  actionLabel() {
    return (
      (
        {
          publish: 'publish',
          archive: 'archive',
          restore: 'restore',
          'block-access': 'block',
          'unblock-access': 'unblock',
        } as Record<string, string>
      )[this.confirmAction] ?? 'publish'
    );
  }
  confirmLabel() {
    return this.confirmAction === 'block-access' ? 'blockReason' : `${this.actionLabel()}Confirm`;
  }
  private failure(e: unknown) {
    this.error.set(readingError(e));
    this.toast.error(this.i18n.translate(this.errorKey()));
    const body = e as { error?: { data?: { fieldErrors?: FieldError[] } } };
    this.showFields(body.error?.data?.fieldErrors ?? []);
    if (!readingWriteNeedsReplay(e)) {
      this.operation = null;
      this.operationPending.set(false);
    }
  }
  addParagraph() {
    this.document.content.paragraphs.push({ id: crypto.randomUUID(), text: '' });
    this.changed();
  }
  moveParagraph(index: number, direction: number) {
    const list = this.document.content.paragraphs;
    const target = index + direction;
    if (target < 0 || target >= list.length) return;
    [list[index], list[target]] = [list[target], list[index]];
    this.changed();
  }
  removeParagraph(index: number) {
    const id = this.document.content.paragraphs[index].id;
    if (
      this.document.content.groups.some((g) => g.slots.some((s) => s.paragraphId === id)) ||
      this.document.key.some((k) => k.evidenceParagraphIds.includes(id))
    ) {
      this.error.set('READING_PARAGRAPH_REFERENCED');
      return;
    }
    this.document.content.paragraphs.splice(index, 1);
    this.changed();
  }
  addGroup() {
    const group: QuestionGroup = {
      id: crypto.randomUUID(),
      type: this.newType,
      instructionVi: '',
      instructionEn: '',
      prompt: '',
      options: [],
      slots: [],
      allowReuse: false,
      wordBank: [],
    };
    this.document.content.groups.push(group);
    if (group.type === 'SINGLE_CHOICE') for (let i = 0; i < 3; i++) this.addOption(group);
    if (group.type === 'MATCHING_HEADINGS') for (let i = 0; i < 3; i++) this.addOption(group);
    this.addSlot(group);
    this.changed();
  }
  removeGroup(index: number) {
    const group = this.document.content.groups[index];
    this.document.key = this.document.key.filter(
      (k) => !group.slots.some((s) => s.id === k.slotId),
    );
    this.document.content.groups.splice(index, 1);
    this.changed();
  }
  addOption(group: QuestionGroup) {
    group.options.push({ id: crypto.randomUUID(), text: '' });
    this.changed();
  }
  removeOption(group: QuestionGroup, index: number) {
    const id = group.options[index].id;
    if (this.document.key.some((k) => k.optionId === id)) {
      this.error.set('READING_OPTION_REFERENCED');
      return;
    }
    group.options.splice(index, 1);
    this.changed();
  }
  addSlot(group: QuestionGroup) {
    const slot: Slot = {
      id: crypto.randomUUID(),
      prompt: '',
      paragraphId: null,
      maxWords: group.type === 'GAP_FILL' || group.type === 'SHORT_ANSWER' ? 3 : null,
      skill: 'DETAIL',
    };
    group.slots.push(slot);
    this.document.key.push({
      slotId: slot.id,
      optionId: null,
      value: null,
      acceptedAnswers: [],
      explanationVi: '',
      explanationEn: '',
      evidenceParagraphIds: [],
      noEvidenceReason: '',
    });
    if (group.type === 'GAP_FILL') group.prompt += `${group.prompt ? ' ' : ''}{{blank:${slot.id}}}`;
    this.changed();
  }
  removeSlot(group: QuestionGroup, index: number) {
    const id = group.slots[index].id;
    this.document.key = this.document.key.filter((k) => k.slotId !== id);
    group.slots.splice(index, 1);
    group.prompt = group.prompt.replace(`{{blank:${id}}}`, '');
    this.changed();
  }
  key(slot: Slot): AnswerKey {
    return this.document.key.find((k) => k.slotId === slot.id)!;
  }
  lines(text: string) {
    return text
      .split('\n')
      .map((t) => t.trim())
      .filter(Boolean);
  }
  setAliases(slot: Slot, text: string) {
    this.key(slot).acceptedAnswers = this.lines(text);
    this.changed();
  }
  setBank(group: QuestionGroup, text: string) {
    group.wordBank = this.lines(text);
    this.changed();
  }
  label(index: number) {
    return String.fromCharCode(65 + index);
  }
  previewChange(value: { answer: ReadingAnswer; immediate: boolean }) {
    this.previewAnswers.update((list) => [
      ...list.filter((a) => a.slotId !== value.answer.slotId),
      value.answer,
    ]);
    this.previewResults.set([]);
  }
  async gradePreview() {
    if (this.busy() || this.operationPending() || this.uncertain()) return;
    this.busy.set(true);
    this.error.set('');
    try {
      this.previewResults.set(
        await firstValueFrom(this.api.preview(this.document, this.previewAnswers())),
      );
    } catch (e) {
      this.failure(e);
    } finally {
      this.busy.set(false);
    }
  }
  canLeave(): boolean | Promise<boolean> {
    if (
      this.bypass ||
      (!this.dirty() && !this.busy() && !this.uncertain() && !this.operationPending())
    )
      return true;
    this.leaveVisible = true;
    return new Promise((resolve) => (this.leaveResolver = resolve));
  }
  finishLeave(value: boolean) {
    this.leaveVisible = false;
    this.leaveResolver?.(value);
    this.leaveResolver = null;
  }
  @HostListener('window:beforeunload', ['$event']) unload(event: BeforeUnloadEvent) {
    if (this.dirty() || this.busy() || this.uncertain() || this.operationPending()) {
      event.preventDefault();
      event.returnValue = '';
    }
  }
}
