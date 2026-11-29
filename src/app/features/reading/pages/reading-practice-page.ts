import {
  ChangeDetectionStrategy,
  Component,
  HostListener,
  computed,
  effect,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { LearnerHeader } from '../../../shared/components/learner-header/learner-header';
import { NgTemplateOutlet } from '@angular/common';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { TranslocoDirective } from '@jsverse/transloco';
import { DialogModule } from 'primeng/dialog';
import { ReadingAttemptStore } from '../state/reading-attempt.store';
import { ReadingPracticeClock } from '../state/reading-practice-clock';
import { ReadingExerciseLayout } from '../components/reading-exercise-layout';
import { ReadingWordDialog } from '../components/reading-word-dialog';
import { ActiveStudyTracker } from '../../home/services/active-study-tracker';
import { registerReadingTranslations } from '../reading.i18n';
import { StrokeIcon } from '../../../shared/components/stroke-icon/stroke-icon';

@Component({
  selector: 'app-reading-practice-page',
  standalone: true,
  imports: [
    LearnerHeader,
    NgTemplateOutlet,
    RouterLink,
    TranslocoDirective,
    DialogModule,
    ReadingExerciseLayout,
    ReadingWordDialog,
    StrokeIcon,
  ],
  providers: [ReadingAttemptStore, ActiveStudyTracker, ReadingPracticeClock],
  templateUrl: './reading-practice-page.html',
  styleUrls: ['./reading-workspace.css', './reading-practice-page.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ReadingPracticePage {
  readonly i18n = registerReadingTranslations();
  readonly store = inject(ReadingAttemptStore);
  readonly clock = inject(ReadingPracticeClock);
  private readonly router = inject(Router);
  private readonly tracker = inject(ActiveStudyTracker);
  private readonly id = inject(ActivatedRoute).snapshot.paramMap.get('attemptId')!;
  readonly wordDialog = viewChild(ReadingWordDialog);
  readonly wordVisible = signal(false);
  readonly missing = computed(() => this.store.total() - this.store.answered());
  submitVisible = false;
  leaveVisible = false;
  localVisible = false;
  private leaveResolver: ((value: boolean) => void) | null = null;
  private allowedLeave = false;
  readonly capturePointer =
    typeof window !== 'undefined' &&
    window.matchMedia('(hover: hover) and (pointer: fine)').matches;
  constructor() {
    void this.store.load(this.id);
    effect(() => {
      const attempt = this.store.attempt();
      this.clock.bind(
        attempt?.id ?? '',
        attempt?.status === 'IN_PROGRESS' && !this.store.error() && !this.store.conflict(),
      );
      this.tracker.bind(
        'READING',
        attempt?.id ?? '',
        !!attempt?.activityEligible && !this.store.conflict() && !this.store.error(),
      );
      if (attempt?.status === 'SUBMITTED')
        void this.router.navigate(['/home/reading/attempts', attempt.id, 'result'], {
          replaceUrl: true,
        });
    });
  }
  retryLoad() {
    if (!this.store.attempt()) void this.store.load(this.id);
  }
  errorKey() {
    const key = `reading.errors.${this.store.error()}`;
    return this.i18n.translate(key) === key ? 'reading.unknownError' : key;
  }
  async submit() {
    this.submitVisible = false;
    await this.store.submit();
  }
  openWord() {
    this.wordDialog()?.captureSelection();
    this.wordVisible.set(true);
  }
  canLeave(): boolean | Promise<boolean> {
    if (
      this.allowedLeave ||
      this.store.attempt()?.status === 'SUBMITTED' ||
      (!this.store.dirty() && !this.store.busy() && !this.store.pendingSubmission())
    )
      return true;
    this.leaveVisible = true;
    return new Promise((resolve) => (this.leaveResolver = resolve));
  }
  finishLeave(value: boolean) {
    this.leaveVisible = false;
    this.allowedLeave = value;
    this.leaveResolver?.(value);
    this.leaveResolver = null;
  }
  async saveLeave() {
    if (await this.store.flush()) this.finishLeave(true);
  }
  @HostListener('window:beforeunload', ['$event']) beforeUnload(event: BeforeUnloadEvent) {
    if (this.store.dirty() || this.store.busy() || this.store.pendingSubmission()) {
      event.preventDefault();
      event.returnValue = '';
    }
  }
}
