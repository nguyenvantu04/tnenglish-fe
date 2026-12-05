import { DOCUMENT } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  HostListener,
  Injector,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { TranslocoDirective, TranslocoService, provideTranslocoScope } from '@jsverse/transloco';
import { Subscription, exhaustMap, take, timer } from 'rxjs';
import { MascotComponent } from '../../../../shared/components/mascot/mascot';
import { StrokeIcon } from '../../../../shared/components/stroke-icon/stroke-icon';
import { WordSetDto, VocabularyApiError } from '../../api/vocabulary-next.models';
import {
  ContextReadingApi,
  ContextReadingExercise,
  ContextReadingJob,
  ContextAction,
  ContextOperation,
} from '../../api/context-reading.api';
import { StudyIdentity } from '../../auth/study-identity';
import { CONTEXT_READING_EN, CONTEXT_READING_VI } from './context-reading.i18n';
import { FeatureAllowance } from '../../../premium/components/feature-allowance';
import { PlanAccessStore } from '../../../premium/services/plan-access.store';

type Segment = { kind: 'text'; text: string } | { kind: 'gap'; id: string; index: number };
type Phase = 'setup' | 'loading' | 'generating' | 'error' | 'practice';

@Component({
  selector: 'app-context-reading-dialog',
  standalone: true,
  imports: [TranslocoDirective, MascotComponent, StrokeIcon, FeatureAllowance],
  providers: [
    provideTranslocoScope({
      scope: 'context-reading',
      alias: 'contextReading',
      loader: {
        vi: () => Promise.resolve(CONTEXT_READING_VI),
        en: () => Promise.resolve(CONTEXT_READING_EN),
      },
    }),
  ],
  templateUrl: './context-reading-dialog.html',
  styleUrl: './context-reading-dialog.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ContextReadingDialog {
  readonly unit = input.required<WordSetDto>();
  private readonly api = inject(ContextReadingApi);
  private readonly access = inject(PlanAccessStore);
  private readonly identity = inject(StudyIdentity);
  private readonly document = inject(DOCUMENT);
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);
  private readonly transloco = inject(TranslocoService);
  private readonly dialog = viewChild<ElementRef<HTMLDialogElement>>('dialog');
  private readonly content = viewChild<ElementRef<HTMLElement>>('content');
  private opener: HTMLElement | null = null;
  private overflow: string | null = null;
  private scroll = 0;
  private initialized = false;
  private generationKey: string | null = null;
  private generationSelection: string | null = null;
  private poll?: Subscription;
  private request?: Subscription;
  private saveTimer: ReturnType<typeof setTimeout> | null = null;
  private pending: { operation: ContextOperation; body: ContextAction } | null = null;
  readonly interactionLocked = signal(false);
  readonly opened = signal(false);
  readonly phase = signal<Phase>('setup');
  readonly level = signal<'A2' | 'B1'>('B1');
  readonly count = signal<4 | 6>(4);
  readonly exercise = signal<ContextReadingExercise | null>(null);
  readonly job = signal<ContextReadingJob | null>(null);
  readonly answers = signal<Partial<Record<string, string>>>({});
  readonly active = signal('gap_1');
  readonly bankOpen = signal(false);
  readonly hintsOpen = signal(false);
  readonly confirmingNew = signal(false);
  readonly cancelled = signal(false);
  readonly busy = signal(false);
  readonly error = signal<VocabularyApiError | null>(null);
  readonly language = toSignal(this.transloco.langChanges$, {
    initialValue: this.transloco.getActiveLang(),
  });
  readonly gaps = computed(() => this.exercise()?.gaps ?? []);
  readonly countHelp = computed(() =>
    this.unit().wordCount < 4 ? 'needFourWords' : this.unit().wordCount < 6 ? 'needSixWords' : null,
  );
  readonly activeIndex = computed(
    () => this.gaps().find((gap) => gap.id === this.active())?.index ?? 1,
  );
  readonly activeHint = computed(
    () => this.gaps().find((gap) => gap.id === this.active())?.hint ?? '',
  );
  readonly answered = computed(
    () => this.gaps().filter((gap) => this.answers()[gap.id]?.trim()).length,
  );
  readonly dirty = computed(() =>
    this.gaps().some(
      (gap) => (this.answers()[gap.id] ?? '') !== (this.exercise()?.answers[gap.id] ?? ''),
    ),
  );
  readonly perfect = computed(() => this.exercise()?.latestScore === this.gaps().length);
  readonly hasChanges = computed(
    () => !this.exercise()?.results.length || this.gaps().some((gap) => this.edited(gap.id)),
  );
  readonly paragraphs = computed<Segment[][]>(() =>
    (this.exercise()?.passage ?? '').split(/\n\s*\n/).map((paragraph) => {
      const segments: Segment[] = [];
      let end = 0;
      for (const match of paragraph.matchAll(/\[___(\d+)___\]/g)) {
        segments.push({ kind: 'text', text: paragraph.slice(end, match.index) });
        const index = Number(match[1]);
        const gap = this.gaps().find((item) => item.index === index);
        if (gap) segments.push({ kind: 'gap', id: gap.id, index });
        end = match.index + match[0].length;
      }
      segments.push({ kind: 'text', text: paragraph.slice(end) });
      return segments;
    }),
  );
  readonly revealedParagraphs = computed(() => {
    const exercise = this.exercise();
    const words = (exercise?.explanations ?? [])
      .map((item) => item.word)
      .filter(Boolean)
      .sort((a, b) => b.length - a.length)
      .map((word) => word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    // Plain text segments preserve the complete passage's spelling/case; never render model HTML.
    return (exercise?.completePassage ?? '').split(/\n\s*\n/).map((paragraph) => {
      const segments: { text: string; target: boolean }[] = [];
      if (!words.length) return [{ text: paragraph, target: false }];
      const pattern = new RegExp(
        `(?<![\\p{L}\\p{N}])(?:${words.join('|')})(?![\\p{L}\\p{N}])`,
        'giu',
      );
      let end = 0;
      for (const match of paragraph.matchAll(pattern)) {
        segments.push({ text: paragraph.slice(end, match.index), target: false });
        segments.push({ text: match[0], target: true });
        end = match.index + match[0].length;
      }
      segments.push({ text: paragraph.slice(end), target: false });
      return segments;
    });
  });
  readonly daysRemaining = computed(() =>
    Math.max(1, Math.ceil((Date.parse(this.exercise()?.expiresAt ?? '') - Date.now()) / 86400000)),
  );
  readonly errorKey = computed(() => {
    switch (this.error()?.domainCode) {
      case 'CONTEXT_READING_DISABLED':
      case 'WRITES_DISABLED':
        return 'unavailable';
      case 'CONTEXT_READING_LIMIT':
        return 'limit';
      case 'CONTEXT_READING_BUSY':
        return 'busy';
      case 'INSUFFICIENT_ELIGIBLE_WORDS':
        return 'insufficient';
      case 'CONTEXT_READING_INVALID_OUTPUT':
        return 'invalidOutput';
      case 'CONTEXT_READING_PROVIDER_UNAVAILABLE':
        return 'provider';
      case 'REVISION_CONFLICT':
        return 'conflict';
      case 'SESSION_EXPIRED':
        return 'expired';
      case 'AUTH_REQUIRED':
        return 'login';
      case 'PREMIUM_REQUIRED':
      case 'RESOURCE_NOT_FOUND':
      case 'ACCOUNT_DEACTIVATED':
        return 'forbidden';
      default:
        return 'generic';
    }
  });

  constructor() {
    effect(() => {
      const user = this.identity.userId();
      const setId = this.unit().id;
      untracked(() => {
        void user;
        void setId;
        this.reset();
      });
    });
    this.destroyRef.onDestroy(() => {
      this.clearSave();
      this.poll?.unsubscribe();
      this.request?.unsubscribe();
      this.dialog()?.nativeElement.close();
      this.restoreScroll();
    });
  }

  open(event: Event): void {
    const dialog = this.dialog()?.nativeElement;
    if (!dialog || dialog.open || !this.identity.userId()) return;
    this.opener = event.currentTarget instanceof HTMLElement ? event.currentTarget : null;
    if (this.overflow === null) this.overflow = this.document.body.style.overflow;
    this.document.body.style.overflow = 'hidden';
    dialog.showModal();
    this.opened.set(true);
    this.focusAfterRender('[data-close]', false);
    afterNextRender(
      () => {
        const content = this.content()?.nativeElement;
        if (content) content.scrollTop = this.scroll;
      },
      { injector: this.injector },
    );
    if (!this.initialized) this.loadLatest();
    else if (this.phase() === 'generating' && this.job()) this.pollJob(this.job()!.id);
    else if (this.dirty() && !this.busy() && !this.error() && !this.pending) this.scheduleSave();
  }

  close(): void {
    this.clearSave();
    if (this.dirty() && !this.busy() && !this.error()) this.mutate('draft');
    this.scroll = this.content()?.nativeElement.scrollTop ?? 0;
    this.confirmingNew.set(false);
    this.opened.set(false);
    this.poll?.unsubscribe();
    this.dialog()?.nativeElement.close();
    this.restoreScroll();
  }
  onClosed(): void {
    if (this.dialog()?.nativeElement.open) return;
    this.opened.set(false);
    this.restoreScroll();
    this.opener?.focus({ preventScroll: true });
  }
  onCancel(event: Event): void {
    event.preventDefault();
    if (this.confirmingNew()) this.keep();
    else this.close();
  }
  onKeydown(event: KeyboardEvent): void {
    if (event.key !== 'Tab') return;
    const controls = Array.from(
      this.dialog()?.nativeElement.querySelectorAll<HTMLElement>(
        'button:not(:disabled),input:not(:disabled),a[href],[tabindex="0"]',
      ) ?? [],
    ).filter((control) => control.getClientRects().length > 0);
    const first = controls[0],
      last = controls.at(-1),
      active = this.document.activeElement;
    if (!first || !last) {
      event.preventDefault();
      return;
    }
    if (event.shiftKey && (active === first || !controls.includes(active as HTMLElement))) {
      event.preventDefault();
      last.focus({ preventScroll: true });
      this.scrollTo(last);
    } else if (!event.shiftKey && active === last) {
      event.preventDefault();
      first.focus({ preventScroll: true });
      this.scrollTo(first);
    }
  }

  loadLatest(): void {
    if (this.busy()) return;
    this.error.set(null);
    this.phase.set('loading');
    this.busy.set(true);
    this.request = this.api
      .latest(this.unit().id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (job) => {
          this.busy.set(false);
          this.initialized = true;
          if (job) this.acceptJob(job);
          else this.phase.set('setup');
        },
        error: (error: VocabularyApiError) => {
          this.busy.set(false);
          this.error.set(error);
          this.phase.set('error');
        },
      });
  }
  generate(): void {
    if (this.busy() || !this.identity.userId()) return;
    this.job.set(null);
    this.cancelled.set(false);
    this.clearSave();
    const selection = `${this.unit().id}:${this.count()}:${this.level()}`;
    if (selection !== this.generationSelection || !this.generationKey) {
      this.generationSelection = selection;
      this.generationKey = crypto.randomUUID();
    }
    this.error.set(null);
    this.busy.set(true);
    this.phase.set('generating');
    this.focusAfterRender('[data-phase-heading]');
    this.request = this.api
      .create(this.unit().id, this.count(), this.level(), this.generationKey)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (job) => {
          this.busy.set(false);
          this.initialized = true;
          this.access.refreshUsage();
          this.acceptJob(job);
        },
        error: (error: VocabularyApiError) => {
          this.busy.set(false);
          this.error.set(error);
          this.phase.set('error');
          this.access.refreshUsage();
          if (error.status !== 0 && error.status < 500) this.generationKey = null;
        },
      });
  }
  private acceptJob(job: ContextReadingJob): void {
    this.job.set(job);
    if (['READY', 'FAILED', 'CANCELLED'].includes(job.status)) this.access.refreshUsage();
    if (job.status === 'READY') {
      this.loadExercise(job.id);
      return;
    }
    if (job.status === 'QUEUED' || job.status === 'RUNNING') {
      this.phase.set('generating');
      if (this.opened()) this.pollJob(job.id);
    } else {
      this.generationKey = null;
      if (job.status === 'CANCELLED') {
        this.phase.set('setup');
        this.error.set(null);
        this.cancelled.set(true);
        this.focusAfterRender('[data-phase-heading]', 'start');
      } else {
        this.phase.set('error');
        this.error.set({
          status: 502,
          domainCode: job.failureCode ?? 'CONTEXT_READING_INVALID_OUTPUT',
          message: '',
        });
      }
    }
  }
  private pollJob(id: string): void {
    this.poll?.unsubscribe();
    this.poll = timer(0, 1500)
      .pipe(
        exhaustMap(() => this.api.job(id)),
        take(120),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (job) => {
          this.job.set(job);
          if (job.status !== 'QUEUED' && job.status !== 'RUNNING') {
            this.poll?.unsubscribe();
            this.acceptJob(job);
          }
        },
        error: (error: VocabularyApiError) => {
          this.error.set(error);
          this.phase.set('error');
        },
        complete: () => {
          if (this.phase() === 'generating') {
            this.error.set({ status: 0, domainCode: 'DEPENDENCY_UNAVAILABLE', message: '' });
            this.phase.set('error');
          }
        },
      });
  }
  cancelGeneration(): void {
    const job = this.job();
    if (!job || this.busy()) return;
    this.busy.set(true);
    this.request = this.api
      .cancel(job.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (value) => {
          this.busy.set(false);
          this.poll?.unsubscribe();
          this.generationKey = null;
          this.acceptJob(value);
        },
        error: (error: VocabularyApiError) => {
          this.busy.set(false);
          this.error.set(error);
        },
      });
  }
  loadExercise(id = this.exercise()?.id ?? this.job()?.id): void {
    if (!id || this.busy()) return;
    this.clearSave();
    this.pending = null;
    this.error.set(null);
    this.busy.set(true);
    this.interactionLocked.set(true);
    this.request = this.api
      .exercise(id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (exercise) => {
          this.exercise.set(exercise);
          this.answers.set({ ...exercise.answers });
          this.selectEditableGap();
          this.level.set(exercise.level);
          this.count.set(exercise.gaps.length === 6 ? 6 : 4);
          this.busy.set(false);
          this.interactionLocked.set(false);
          this.phase.set('practice');
          this.focusAfterRender('[data-phase-heading]');
        },
        error: (error: VocabularyApiError) => {
          this.busy.set(false);
          this.interactionLocked.set(false);
          this.error.set(error);
          if (!this.exercise()) this.phase.set('error');
        },
      });
  }

  setAnswer(id: string, event: Event): void {
    if (this.locked(id) || this.exercise()?.revealed || this.interactionLocked()) return;
    const target = event.target;
    if (target instanceof HTMLInputElement)
      this.answers.update((answers) => ({ ...answers, [id]: target.value }));
    this.scheduleSave();
  }
  private scheduleSave(): void {
    this.clearSave();
    this.saveTimer = setTimeout(() => {
      this.saveTimer = null;
      if (!this.busy() && !this.error() && this.dirty()) this.mutate('draft');
    }, 800);
  }
  mutate(operation: ContextOperation, assistance?: 'BANK' | 'HINTS'): void {
    const exercise = this.exercise();
    if (!exercise || this.busy() || this.pending || this.error()) return;
    this.clearSave();
    this.pending = {
      operation,
      body: {
        revision: exercise.revision,
        requestId: crypto.randomUUID(),
        answers: this.answerSnapshot(),
        ...(assistance ? { assistance } : {}),
      },
    };
    this.sendPending();
  }
  retry(): void {
    if (this.pending) {
      this.error.set(null);
      this.sendPending();
    } else if (this.job() && ['QUEUED', 'RUNNING'].includes(this.job()!.status)) {
      this.error.set(null);
      this.phase.set('generating');
      this.pollJob(this.job()!.id);
    } else if (this.job()?.status === 'READY') this.loadExercise(this.job()!.id);
    else if (this.exercise()) this.loadExercise();
    else if (!this.initialized || this.error()?.domainCode === 'CONTEXT_READING_BUSY')
      this.loadLatest();
    else this.generate();
  }
  private sendPending(): void {
    const pending = this.pending,
      exercise = this.exercise();
    if (!pending || !exercise || this.busy()) return;
    this.busy.set(true);
    this.interactionLocked.set(pending.operation !== 'draft');
    this.request = this.api
      .action(exercise.id, pending.operation, pending.body)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (response) => {
          this.pending = null;
          this.busy.set(false);
          this.error.set(null);
          this.interactionLocked.set(false);
          // Typing during an autosave must not be overwritten by its older response.
          const local = this.answers();
          this.exercise.set(response);
          this.answers.set(
            Object.fromEntries(
              response.gaps.map((gap) => [
                gap.id,
                (local[gap.id] ?? '') !== (pending.body.answers[gap.id] ?? '') &&
                pending.operation === 'draft'
                  ? (local[gap.id] ?? '')
                  : (response.answers[gap.id] ?? ''),
              ]),
            ),
          );
          if (pending.body.assistance === 'BANK') this.bankOpen.set(true);
          if (pending.body.assistance === 'HINTS') this.hintsOpen.set(true);
          if (pending.operation === 'check') {
            this.selectEditableGap();
            this.focusAfterRender('[data-result-heading]', 'start');
          }
          if (pending.operation === 'reveal')
            this.focusAfterRender('[data-answer-heading]', 'start');
          if (this.dirty()) this.scheduleSave();
        },
        error: (error: VocabularyApiError) => {
          this.busy.set(false);
          this.error.set(error);
        },
      });
  }
  toggleBank(): void {
    if (this.bankOpen()) this.bankOpen.set(false);
    else if (this.exercise()?.wordBank.length) this.bankOpen.set(true);
    else this.mutate('assistance', 'BANK');
  }
  toggleHints(): void {
    if (this.hintsOpen()) this.hintsOpen.set(false);
    else if (this.gaps().some((gap) => gap.hint)) this.hintsOpen.set(true);
    else this.mutate('assistance', 'HINTS');
  }
  fill(word: string): void {
    if (
      this.busy() ||
      this.error() ||
      this.interactionLocked() ||
      this.locked(this.active()) ||
      this.exercise()?.revealed
    )
      return;
    this.answers.update((answers) => ({ ...answers, [this.active()]: word }));
    this.scheduleSave();
    this.focusAfterRender(`#context-${this.active()}`);
  }
  gapIndex(id: string): number {
    return this.gaps().find((gap) => gap.id === id)?.index ?? 1;
  }
  private selectEditableGap(): void {
    const gaps = this.gaps();
    const gap = gaps.find((item) => !this.locked(item.id)) ?? gaps[0];
    if (gap) this.active.set(gap.id);
  }
  status(id: string): 'correct' | 'incorrect' | 'unanswered' | null {
    return this.exercise()?.results.find((result) => result.gapId === id)?.status ?? null;
  }
  edited(id: string): boolean {
    const result = this.exercise()?.results.find((item) => item.gapId === id);
    return !!result && (this.answers()[id] ?? '').trim() !== result.userAnswer;
  }
  locked(id: string): boolean {
    return this.status(id) === 'correct';
  }
  next(event: Event, id: string): void {
    if (event instanceof KeyboardEvent && (event.isComposing || event.keyCode === 229)) return;
    event.preventDefault();
    const next = this.gaps().find(
      (gap) =>
        gap.index > (this.gaps().find((gap) => gap.id === id)?.index ?? 0) && !this.locked(gap.id),
    );
    this.focusAfterRender(next ? `#context-${next.id}` : '[data-check]');
  }
  editIncorrect(): void {
    const gap = this.gaps().find((item) => !this.locked(item.id));
    if (gap) this.focusAfterRender(`#context-${gap.id}`);
  }
  newPassage(): void {
    if (!this.busy()) {
      this.confirmingNew.set(true);
      this.focusAfterRender('[data-keep]');
    }
  }
  keep(): void {
    this.confirmingNew.set(false);
    this.focusAfterRender('[data-new]');
  }
  setup(): void {
    if (this.busy()) return;
    // This is the explicit confirmation action; closing alone never discards the local draft.
    this.interactionLocked.set(false);
    this.clearSave();
    this.poll?.unsubscribe();
    this.exercise.set(null);
    this.job.set(null);
    this.answers.set({});
    this.error.set(null);
    this.pending = null;
    this.confirmingNew.set(false);
    this.cancelled.set(false);
    this.generationKey = null;
    this.bankOpen.set(false);
    this.hintsOpen.set(false);
    this.phase.set('setup');
    this.focusAfterRender('[data-phase-heading]');
  }
  private reset(): void {
    this.clearSave();
    this.poll?.unsubscribe();
    this.request?.unsubscribe();
    this.dialog()?.nativeElement.close();
    this.restoreScroll();
    this.opened.set(false);
    this.initialized = false;
    this.pending = null;
    this.interactionLocked.set(false);
    this.generationKey = null;
    this.generationSelection = null;
    this.exercise.set(null);
    this.job.set(null);
    this.answers.set({});
    this.error.set(null);
    this.busy.set(false);
    this.bankOpen.set(false);
    this.hintsOpen.set(false);
    this.confirmingNew.set(false);
    this.cancelled.set(false);
    this.phase.set('setup');
    this.scroll = 0;
  }
  private answerSnapshot(): Record<string, string> {
    return Object.fromEntries(this.gaps().map((gap) => [gap.id, this.answers()[gap.id] ?? '']));
  }
  @HostListener('document:focusin', ['$event'])
  ensureFocusVisible(event: FocusEvent): void {
    if (this.opened() && event.target instanceof HTMLElement) this.scrollTo(event.target);
  }
  @HostListener('window:beforeunload', ['$event'])
  warnUnsaved(event: BeforeUnloadEvent): void {
    if (this.dirty() || this.busy() || this.pending) {
      event.preventDefault();
      event.returnValue = '';
    }
  }
  private clearSave(): void {
    if (this.saveTimer !== null) clearTimeout(this.saveTimer);
    this.saveTimer = null;
  }
  private restoreScroll(): void {
    if (this.overflow !== null) this.document.body.style.overflow = this.overflow;
    this.overflow = null;
  }
  private focusAfterRender(selector: string, scroll: boolean | 'start' = true): void {
    afterNextRender(
      () => {
        if (!this.opened()) return;
        const target = this.dialog()?.nativeElement.querySelector<HTMLElement>(selector);
        target?.focus({ preventScroll: true });
        if (scroll && target)
          this.scrollTo(
            scroll === 'start' ? (target.closest('section') ?? target) : target,
            scroll === 'start',
          );
      },
      { injector: this.injector },
    );
  }
  private scrollTo(target: HTMLElement, alignStart = false): void {
    const content = this.content()?.nativeElement;
    if (!content || !content.contains(target)) return;
    const bounds = target.getBoundingClientRect(),
      area = content.getBoundingClientRect();
    if (alignStart || bounds.top < area.top + 16) content.scrollTop += bounds.top - area.top - 16;
    else if (bounds.bottom > area.bottom - 16)
      content.scrollTop += bounds.bottom - area.bottom + 16;
  }
}
