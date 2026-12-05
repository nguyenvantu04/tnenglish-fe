import {
  ConfirmDialog,
  ConfirmationService,
} from '../../../shared/components/confirm-dialog/confirm-dialog';
import { LearnerHeader } from '../../../shared/components/learner-header/learner-header';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  HostListener,
  computed,
  effect,
  inject,
  signal,
} from '@angular/core';
import { ReactiveFormsModule, FormControl } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NgSelectComponent } from '@ng-select/ng-select';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { StrokeIcon } from '../../../shared/components/stroke-icon/stroke-icon';
import { DropdownDefaultsDirective } from '../../../shared/directives/dropdown-defaults';
import { ActiveStudyTracker } from '../../home/services/active-study-tracker';
import { Copy } from '../api/writing.models';
import { WritingExerciseLayout } from '../components/writing-exercise-layout';
import { WritingDraftEditor } from '../components/writing-draft-editor';
import { WritingApi, writingError } from '../api/writing.api';
import { firstValueFrom, timeout } from 'rxjs';
import { WritingWorkspaceStore } from '../state/writing-workspace.store';
import { WritingTaskTypesStore } from '../api/writing-task-types.store';
import { FeatureAllowance } from '../../premium/components/feature-allowance';
@Component({
  selector: 'app-writing-workspace',
  standalone: true,
  imports: [
    LearnerHeader,
    FeatureAllowance,
    ConfirmDialog,
    WritingExerciseLayout,
    WritingDraftEditor,
    ReactiveFormsModule,
    RouterLink,
    TranslocoDirective,
    NgSelectComponent,
    DropdownDefaultsDirective,
    StrokeIcon,
  ],
  providers: [WritingWorkspaceStore, ActiveStudyTracker, ConfirmationService],
  templateUrl: './writing-workspace.html',
  styleUrl: '../writing.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WritingWorkspacePage {
  readonly taskTypes = inject(WritingTaskTypesStore);
  private readonly confirmation = inject(ConfirmationService);
  readonly store = inject(WritingWorkspaceStore);
  readonly i18n = inject(TranslocoService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroy = inject(DestroyRef);
  private readonly tracker = inject(ActiveStudyTracker);
  private readonly api = inject(WritingApi);
  readonly exporting = signal(false);
  readonly editor = new FormControl('', { nonNullable: true });
  readonly history = new FormControl<string | null>(null);
  readonly selected = signal<string | null>(null);
  readonly selectedSuggestion = signal(-1);
  readonly panel = signal<'writing' | 'feedback'>('feedback');
  readonly plain = signal(false);
  readonly privacy = new FormControl(false, { nonNullable: true });
  readonly showReview = signal(false);
  readonly copyFeedback = signal('');
  readonly dialog = signal<'leave' | null>(null);
  private copyTimer?: ReturnType<typeof setTimeout>;
  private dialogResolve: ((value: boolean) => void) | null = null;
  private opener: HTMLElement | null = null;
  private copyGeneration = 0;
  readonly document = computed(
    () => this.store.work()?.document ?? this.store.task()?.document ?? null,
  );
  readonly submission = computed(
    () =>
      this.store.work()?.submissions.find((s) => s.id === this.selected()) ??
      this.store.work()?.submissions.at(-1) ??
      null,
  );
  readonly reviewing = computed(
    () =>
      this.store.work()?.mode === 'REVIEW' ||
      (this.store.work()?.lifecycle !== 'OPEN' && !!this.store.work()?.submissions.length) ||
      this.showReview(),
  );
  readonly report = computed(() => this.submission()?.evaluation?.report ?? null);
  readonly historyOptions = computed(
    () =>
      this.store.work()?.submissions.map((s) => ({
        value: s.id,
        label: `${this.i18n.translate('writing.submission')} ${s.sequence}`,
      })) ?? [],
  );
  readonly canRetry = computed(() => {
    const latest = this.store.work()?.submissions.at(-1);
    return (
      this.store.work()?.lifecycle === 'OPEN' &&
      !this.store.work()?.blocked &&
      !!latest &&
      latest.id === this.submission()?.id &&
      latest.evaluation?.state === 'FAILED' &&
      !this.store.dirty() &&
      !this.store.pending() &&
      !this.store.busy()
    );
  });
  readonly parts = computed(() => {
    const text = this.submission()?.text ?? '',
      suggestion = this.report()?.suggestions[this.selectedSuggestion()];
    if (
      !suggestion ||
      this.plain() ||
      text.slice(suggestion.start, suggestion.end) !== suggestion.quote
    )
      return [{ text, marked: false }];
    return [
      { text: text.slice(0, suggestion.start), marked: false },
      { text: suggestion.quote, marked: true },
      { text: text.slice(suggestion.end), marked: false },
    ];
  });
  constructor() {
    void this.taskTypes.load();
    this.route.paramMap.pipe(takeUntilDestroyed()).subscribe((params) => {
      this.selected.set(null);
      this.selectedSuggestion.set(-1);
      this.showReview.set(false);
      void this.store.load(params.get('lessonId'), params.get('workId'));
    });
    this.route.queryParamMap.pipe(takeUntilDestroyed()).subscribe((params) => {
      this.selectedSuggestion.set(-1);
      this.selected.set(params.get('submission'));
      this.showReview.set(!!params.get('submission'));
    });
    this.editor.valueChanges
      .pipe(takeUntilDestroyed())
      .subscribe((value) => this.store.input(value));
    this.history.valueChanges.pipe(takeUntilDestroyed()).subscribe((value) => {
      this.selected.set(value);
      this.selectedSuggestion.set(-1);
      void this.router.navigate([], {
        relativeTo: this.route,
        queryParams: { submission: value },
        replaceUrl: true,
      });
    });
    effect(() => {
      const value = this.store.draft();
      if (value !== this.editor.value) this.editor.setValue(value, { emitEvent: false });
    });
    effect(() => {
      const work = this.store.work();
      if (
        work &&
        !this.store.pending() &&
        !this.store.busy() &&
        this.route.snapshot.paramMap.get('workId') &&
        work.id !== this.route.snapshot.paramMap.get('workId')
      )
        void this.router.navigate(['/home/writing/work', work.id], { replaceUrl: true });
    });
    effect(() => {
      const id = this.submission()?.id ?? null;
      if (this.history.value !== id) this.history.setValue(id, { emitEvent: false });
    });
    effect(() => {
      const ref = this.store.work()?.activeEditRef;
      this.tracker.bind('WRITING', ref ?? '', !!ref && this.store.editing() && !this.reviewing());
    });
    effect(() => {
      const conflict = this.store.conflict(),
        recovery = this.store.recoveryText();
      if (conflict || recovery !== null)
        queueMicrotask(() => this.openNativeDialog('writing-conflict'));
      else this.closeNativeDialog('writing-conflict');
    });
    this.destroy.onDestroy(() => {
      clearTimeout(this.copyTimer);
      this.copyGeneration++;
      this.dialogResolve?.(false);
    });
  }
  copy(value: Copy) {
    return value[this.i18n.getActiveLang() === 'en' ? 'en' : 'vi'];
  }
  reload() {
    void this.store.load(
      this.route.snapshot.paramMap.get('lessonId'),
      this.route.snapshot.paramMap.get('workId'),
    );
  }
  async start() {
    const id = await this.store.start();
    if (id) {
      await this.router.navigate(['/home/writing/work', id]);
      this.focusEditor();
    }
  }
  async submit() {
    if (!this.privacy.value) return;
    await this.store.submit();
    this.selectedSuggestion.set(-1);
    this.selected.set(null);
    this.showReview.set(this.store.work()?.mode === 'REVIEW');
    this.panel.set('feedback');
    if (this.store.work()?.mode === 'REVIEW') {
      await this.router.navigate([], { relativeTo: this.route, queryParams: {}, replaceUrl: true });
      requestAnimationFrame(() =>
        (
          document.getElementById('writing-result-status') ??
          document.getElementById('writing-result-summary')
        )?.focus({ preventScroll: true }),
      );
    }
  }
  async revise() {
    await this.store.revise();
    if (this.store.editing()) {
      this.showReview.set(false);
      await this.router.navigate([], { relativeTo: this.route, queryParams: {} });
      this.focusEditor();
    }
  }
  async restart() {
    if (
      !this.store.busy() &&
      !this.store.pending() &&
      !this.dialog() &&
      !this.store.conflict() &&
      this.store.recoveryText() === null &&
      (await this.confirmation.ask({
        title: this.i18n.translate('writing.restartTitle'),
        message: this.i18n.translate('writing.restartHint'),
        confirmLabel: this.i18n.translate('writing.restart'),
        cancelLabel: this.i18n.translate('writing.confirmCancel'),
      })) &&
      !this.destroy.destroyed &&
      !this.store.busy() &&
      !this.store.pending()
    )
      await this.store.restart();
  }
  resumeDraft() {
    this.showReview.set(false);
    void this.router.navigate([], { relativeTo: this.route, queryParams: {} });
    this.focusEditor();
  }
  viewFeedback() {
    this.showReview.set(true);
    this.panel.set('feedback');
  }
  private focusEditor() {
    requestAnimationFrame(() =>
      document.getElementById('writing-editor')?.focus({ preventScroll: true }),
    );
  }
  async exportWriting() {
    const id = this.store.work()?.id;
    if (!id || this.exporting()) return;
    this.exporting.set(true);
    try {
      const blob = await firstValueFrom(this.api.export(id).pipe(timeout(15000)));
      const url = URL.createObjectURL(blob),
        link = window.document.createElement('a');
      link.href = url;
      link.download = 'writing.txt';
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) {
      this.store.error.set(writingError(error));
    } finally {
      this.exporting.set(false);
    }
  }
  async copyWriting() {
    const request = ++this.copyGeneration;
    clearTimeout(this.copyTimer);
    this.copyFeedback.set('');
    try {
      await navigator.clipboard.writeText(this.store.recoveryText() ?? this.store.draft());
      if (request === this.copyGeneration) this.copyFeedback.set('copied');
    } catch {
      if (request === this.copyGeneration) this.copyFeedback.set('copyFailed');
    }
    if (request === this.copyGeneration)
      this.copyTimer = setTimeout(
        () => this.copyFeedback.set(''),
        this.copyFeedback() === 'copied' ? 4000 : 8000,
      );
  }
  highlight(index: number) {
    this.selectedSuggestion.set(index);
    this.plain.set(false);
    this.panel.set('writing');
    requestAnimationFrame(() => {
      const mark = document.getElementById('writing-quote');
      mark?.focus({ preventScroll: true });
      mark?.scrollIntoView({ block: 'center', behavior: 'instant' });
    });
  }
  returnToSuggestion() {
    this.panel.set('feedback');
    requestAnimationFrame(() =>
      document.getElementById(`writing-suggestion-${this.selectedSuggestion()}`)?.focus(),
    );
  }
  tabs(event: KeyboardEvent) {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    this.panel.set(
      event.key === 'Home'
        ? 'writing'
        : event.key === 'End'
          ? 'feedback'
          : this.panel() === 'writing'
            ? 'feedback'
            : 'writing',
    );
    document.getElementById(`writing-tab-${this.panel()}`)?.focus();
  }
  @HostListener('window:beforeunload', ['$event']) beforeUnload(event: BeforeUnloadEvent) {
    if (this.store.dirty() || this.store.pending() || this.store.recoveryText() !== null) {
      event.preventDefault();
      event.returnValue = '';
    }
  }
  async canLeave(): Promise<boolean> {
    if (this.confirmation.pending) return false;
    if (await this.store.canLeave()) return true;
    this.dialog.set('leave');
    this.openNativeDialog('writing-leave');
    return new Promise((resolve) => (this.dialogResolve = resolve));
  }
  leave(value: boolean) {
    this.closeNativeDialog('writing-leave');
    this.dialog.set(null);
    this.dialogResolve?.(value);
    this.dialogResolve = null;
  }
  private openNativeDialog(id: string) {
    const dialog = document.getElementById(id) as HTMLDialogElement | null;
    if (dialog && !dialog.open) {
      this.opener = document.activeElement as HTMLElement;
      dialog.showModal();
    }
  }
  private closeNativeDialog(id: string) {
    const dialog = document.getElementById(id) as HTMLDialogElement | null;
    if (dialog?.open) {
      dialog.close();
      if (this.opener?.isConnected) this.opener.focus({ preventScroll: true });
    }
  }
  dialogKeys(event: KeyboardEvent) {
    if (event.key !== 'Tab') return;
    const dialog = event.currentTarget as HTMLDialogElement,
      controls = Array.from(
        dialog.querySelectorAll<HTMLElement>('button:not([disabled]), textarea, input, a[href]'),
      ).filter((e) => e.getClientRects().length);
    const first = controls[0],
      last = controls.at(-1);
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last?.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first?.focus();
    }
  }
}
