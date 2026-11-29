import { LearnerHeader } from '../../../shared/components/learner-header/learner-header';
import { DOCUMENT } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { TranslocoDirective } from '@jsverse/transloco';
import { DialogModule } from 'primeng/dialog';
import { ReadingApi, readingError, readingWriteNeedsReplay } from '../api/reading.api';
import { Lesson, isAnswered } from '../api/reading.models';
import { readingDetailEditorial } from './reading-detail-editorial';
import { registerReadingTranslations } from '../reading.i18n';
import { StrokeIcon } from '../../../shared/components/stroke-icon/stroke-icon';

@Component({
  selector: 'app-reading-detail-page',
  standalone: true,
  imports: [LearnerHeader, RouterLink, TranslocoDirective, DialogModule, StrokeIcon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './reading-detail-page.html',
  styleUrl: './reading-detail-page.css',
})
export class ReadingDetailPage {
  readonly i18n = registerReadingTranslations();
  private readonly api = inject(ReadingApi);
  private readonly router = inject(Router);
  private readonly document = inject(DOCUMENT);
  private readonly restartTrigger = viewChild<ElementRef<HTMLButtonElement>>('restartTrigger');
  private readonly id = inject(ActivatedRoute).snapshot.paramMap.get('lessonId')!;
  readonly lesson = signal<Lesson | null>(null);
  readonly loading = signal(true);
  readonly busy = signal(false);
  readonly error = signal('');
  readonly editorial = computed(() => readingDetailEditorial(this.lesson()));
  readonly imageFailed = signal(false);
  readonly activeProgress = signal<{
    answered: number;
    total: number;
    versionNumber: number;
  } | null>(null);
  readonly progressLoading = signal(false);
  readonly progressError = signal(false);
  private progressGeneration = 0;
  confirmRestart = false;
  private startKey: string = crypto.randomUUID();
  private restartKey: string = crypto.randomUUID();
  private startRequest: Lesson | null = null;
  private restartRequest: {
    lesson: Lesson;
    attempt: import('../api/reading.models').Attempt;
  } | null = null;
  constructor() {
    inject(DestroyRef).onDestroy(() => this.progressGeneration++);
    void this.load();
  }
  async load() {
    this.loading.set(true);
    this.error.set('');
    this.lesson.set(null);
    this.activeProgress.set(null);
    this.progressError.set(false);
    this.imageFailed.set(false);
    this.progressGeneration++;
    try {
      this.lesson.set(await firstValueFrom(this.api.lesson(this.id)));
      void this.loadProgress();
    } catch (e) {
      this.error.set(readingError(e));
    } finally {
      this.loading.set(false);
    }
  }
  async loadProgress() {
    const lesson = this.lesson();
    const generation = ++this.progressGeneration;
    this.activeProgress.set(null);
    this.progressError.set(false);
    this.progressLoading.set(!!lesson?.activeAttemptId);
    if (!lesson?.activeAttemptId) return;
    try {
      const attempt = await firstValueFrom(this.api.attempt(lesson.activeAttemptId));
      if (generation !== this.progressGeneration) return;
      if (
        attempt.status !== 'IN_PROGRESS' ||
        attempt.lessonId !== lesson.id ||
        attempt.id !== lesson.activeAttemptId
      )
        throw new Error('Active Reading attempt changed');
      const slots = new Set(
        attempt.content.groups.flatMap((group) => group.slots.map((slot) => slot.id)),
      );
      const answered = new Set(
        attempt.answers
          .filter((answer) => slots.has(answer.slotId) && isAnswered(answer))
          .map((answer) => answer.slotId),
      );
      this.activeProgress.set({
        answered: answered.size,
        total: slots.size,
        versionNumber: attempt.versionNumber,
      });
    } catch {
      if (generation === this.progressGeneration) this.progressError.set(true);
    } finally {
      if (generation === this.progressGeneration) this.progressLoading.set(false);
    }
  }
  category() {
    const lesson = this.lesson();
    return this.i18n.getActiveLang() === 'en'
      ? lesson?.categoryNameEn || lesson?.categoryName
      : lesson?.categoryName;
  }
  formatNumber(value: number) {
    return new Intl.NumberFormat(this.i18n.getActiveLang()).format(value);
  }
  summary() {
    const m = this.lesson()?.metadata;
    return this.i18n.getActiveLang() === 'en' ? m?.summaryEn || m?.summaryVi : m?.summaryVi;
  }
  safeSource() {
    const url = this.lesson()?.metadata.provenance.sourceUrl ?? '';
    return /^https?:\/\//i.test(url) ? url : null;
  }
  errorKey() {
    const key = `reading.errors.${this.error()}`;
    return this.i18n.translate(key) === key ? 'reading.unknownError' : key;
  }
  async start() {
    const lesson = this.lesson();
    if (!lesson || this.busy()) return;
    if (lesson.activeAttemptId) {
      await this.router.navigate(['/home/reading/attempts', lesson.activeAttemptId]);
      return;
    }
    this.busy.set(true);
    this.error.set('');
    try {
      const attempt = await firstValueFrom(
        this.api.start((this.startRequest ??= structuredClone(lesson)), this.startKey),
      );
      await this.router.navigate(['/home/reading/attempts', attempt.id]);
    } catch (e) {
      const code = readingError(e);
      this.error.set(code);
      if (!readingWriteNeedsReplay(e)) {
        this.startRequest = null;
        this.startKey = crypto.randomUUID();
      }
    } finally {
      this.busy.set(false);
    }
  }
  restoreRestartFocus() {
    this.document.defaultView?.requestAnimationFrame(() =>
      this.restartTrigger()?.nativeElement.focus({ preventScroll: true }),
    );
  }
  async restart() {
    const lesson = this.lesson();
    if (!lesson?.activeAttemptId || this.busy()) return;
    this.busy.set(true);
    try {
      if (!this.restartRequest)
        this.restartRequest = {
          lesson: structuredClone(lesson),
          attempt: await firstValueFrom(this.api.attempt(lesson.activeAttemptId)),
        };
      const attempt = await firstValueFrom(
        this.api.restart(this.restartRequest.lesson, this.restartRequest.attempt, this.restartKey),
      );
      this.confirmRestart = false;
      await this.router.navigate(['/home/reading/attempts', attempt.id]);
    } catch (e) {
      const code = readingError(e);
      this.error.set(code);
      if (!readingWriteNeedsReplay(e)) {
        this.restartRequest = null;
        this.restartKey = crypto.randomUUID();
      }
    } finally {
      this.busy.set(false);
    }
  }
}
