import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { LearnerHeader } from '../../../shared/components/learner-header/learner-header';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { PageNavigation } from '../../../shared/navigation/page-navigation';
import { StrokeIcon } from '../../../shared/components/stroke-icon/stroke-icon';
import { TranslocoDirective } from '@jsverse/transloco';
import { ButtonModule } from 'primeng/button';
import { CardModule } from 'primeng/card';
import { PanelModule } from 'primeng/panel';
import { InputText } from 'primeng/inputtext';
import { Subscription } from 'rxjs';
import { AuthService } from '../../../core/services/auth.service';
import { StudyIdentity } from '../auth/study-identity';
import { WordCaptureDirective } from '../../wordlist/capture/word-capture.directive';
import { VocabularyNextApi } from '../api/vocabulary-next.api';
import {
  GradeReadingResponseDto,
  ReadingBlankDto,
  ReadingExerciseDto,
  VocabularyApiError,
} from '../api/vocabulary-next.models';

export type ReadingPhase = 'INTRO' | 'GENERATING' | 'READING' | 'GRADED' | 'ERROR';

interface PassageSegment {
  type: 'text' | 'blank';
  text?: string;
  blank?: ReadingBlankDto;
}

@Component({
  selector: 'app-vocab-reading',
  providers: [PageNavigation],
  standalone: true,
  imports: [
    LearnerHeader,
    RouterLink,
    FormsModule,
    StrokeIcon,
    TranslocoDirective,
    ButtonModule,
    InputText,
    WordCaptureDirective,
    CardModule,
    PanelModule,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="vocab-page max-w-4xl" *transloco="let t">
      <app-learner-header class="mb-4" />
      @if (phase() === 'INTRO') {
        <a class="text-sm text-[var(--color-brand-600)]" [routerLink]="backUrl()">{{
          t('vocabNext.common.back')
        }}</a>

        <p-card styleClass="mt-6 max-w-2xl">
          <div
            class="mb-6 flex h-12 w-12 items-center justify-center rounded-lg bg-[var(--color-surface-muted)] text-[var(--color-on-surface-muted)]"
          >
            <app-stroke-icon name="book" iconClass="h-7 w-7" />
          </div>
          <h1 class="font-display text-2xl font-bold">{{ t('vocabNext.reading.introTitle') }}</h1>
          <p class="mt-2 text-sm text-[var(--color-on-surface-muted)]">
            {{ t('vocabNext.reading.introDesc') }}
          </p>

          <ol class="my-6 space-y-3 text-left text-sm text-[var(--color-on-surface)]">
            <li class="flex items-start gap-3">
              <span
                class="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[var(--color-brand-50)] text-xs font-bold text-[var(--color-brand-600)]"
                >1</span
              >
              <span>{{ t('vocabNext.reading.step1') }}</span>
            </li>
            <li class="flex items-start gap-3">
              <span
                class="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[var(--color-brand-50)] text-xs font-bold text-[var(--color-brand-600)]"
                >2</span
              >
              <span>{{ t('vocabNext.reading.step2') }}</span>
            </li>
            <li class="flex items-start gap-3">
              <span
                class="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[var(--color-brand-50)] text-xs font-bold text-[var(--color-brand-600)]"
                >3</span
              >
              <span>{{ t('vocabNext.reading.step3') }}</span>
            </li>
          </ol>

          @if (error(); as apiError) {
            <div class="banner-error mb-4" role="alert">
              <p>{{ t(errorMessageKey(apiError)) }}</p>
              <button pButton type="button" class="mt-3 min-h-11" (click)="generatePassage()">
                {{ t('vocabNext.player.retry') }}
              </button>
            </div>
          }

          <div class="flex flex-wrap justify-center gap-3">
            @if (!signedIn()) {
              <a
                pButton
                class="min-h-11"
                routerLink="/auth"
                [queryParams]="{ next: readingReturnUrl() }"
              >
                {{ t('vocabNext.errors.login') }}
              </a>
            } @else {
              <button pButton type="button" class="min-h-11" (click)="generatePassage()">
                {{ t('vocabNext.reading.start') }}
              </button>
            }
            <a pButton [outlined]="true" class="min-h-11" [routerLink]="backUrl()">
              {{ t('vocabNext.reading.cancel') }}
            </a>
          </div>
        </p-card>
      }

      @if (phase() === 'GENERATING') {
        <div class="py-20 text-center">
          <p role="status" class="font-display text-xl">{{ t('vocabNext.reading.generating') }}</p>
        </div>
      }

      @if (phase() === 'READING' || phase() === 'GRADED') {
        @if (exercise(); as ex) {
          <!-- HEADER TOOLBAR -->
          <header class="mb-6 flex flex-wrap items-center justify-between gap-4">
            <a class="text-sm text-[var(--color-brand-600)]" [routerLink]="backUrl()">{{
              t('vocabNext.common.back')
            }}</a>

            <div class="flex items-center gap-3 text-sm tabular-nums">
              <span
                class="rounded-full bg-[var(--color-brand-50)] px-3 py-1 font-semibold text-[var(--color-brand-600)]"
              >
                {{ answeredCount() }} / {{ ex.blanks.length }} {{ t('vocabNext.reading.answered') }}
              </span>
              @if (ex.cefrLevel) {
                <span class="rounded-full border px-3 py-1 text-xs font-bold uppercase">
                  {{ t('vocabNext.reading.cefr') }} {{ ex.cefrLevel }}
                </span>
              }
            </div>

            <div class="flex flex-wrap gap-2">
              <button
                pButton
                [outlined]="true"
                size="small"
                type="button"
                class="relative h-8 rounded-full before:absolute before:-inset-2 before:content-['']"
                [attr.aria-pressed]="showHints()"
                (click)="showHints.update((v) => !v)"
              >
                <app-stroke-icon name="lightbulb" iconClass="h-4 w-4" />
                {{ showHints() ? t('vocabNext.reading.hideHints') : t('vocabNext.reading.hints') }}
              </button>

              <button
                pButton
                [outlined]="true"
                size="small"
                type="button"
                class="relative h-8 rounded-full before:absolute before:-inset-2 before:content-['']"
                [attr.aria-pressed]="showWordBank()"
                (click)="showWordBank.update((v) => !v)"
              >
                <app-stroke-icon name="book" />
                {{
                  showWordBank()
                    ? t('vocabNext.reading.hideWordBank')
                    : t('vocabNext.reading.wordBank')
                }}
              </button>

              <button
                pButton
                [outlined]="true"
                size="small"
                type="button"
                class="relative h-8 rounded-full before:absolute before:-inset-2 before:content-['']"
                [disabled]="checking()"
                (click)="generatePassage()"
              >
                <app-stroke-icon name="refresh" /> {{ t('vocabNext.reading.regenerate') }}
              </button>
            </div>
          </header>

          @if (error(); as apiError) {
            <div class="banner-error mb-6" role="alert">
              <p>{{ t(errorMessageKey(apiError)) }}</p>
              <button pButton type="button" class="mt-3 min-h-11" (click)="submitGrade()">
                {{ t('vocabNext.reading.retryGrade') }}
              </button>
            </div>
          }

          <!-- WORD BANK DRAWER -->
          @if (showWordBank()) {
            <div
              class="mb-6 rounded-xl border border-[var(--color-outline)] bg-[var(--color-surface-bright)] p-4"
            >
              <p class="mb-2 text-xs font-bold uppercase text-[var(--color-on-surface-muted)]">
                {{ t('vocabNext.reading.wordBank') }}
              </p>
              <div class="flex flex-wrap gap-2">
                @for (w of ex.wordBank; track w) {
                  <span
                    class="rounded-full border border-[var(--color-brand-200)] bg-[var(--color-brand-50)] px-3 py-1 text-sm font-semibold text-[var(--color-brand-600)]"
                  >
                    {{ w }}
                  </span>
                }
              </div>
            </div>
          }

          <!-- GRADED SUMMARY BANNER -->
          @if (phase() === 'GRADED' && gradeResult(); as res) {
            <article
              class="mb-6 rounded-xl border border-[var(--color-success-200)] bg-[var(--color-success-50)] p-5 text-center"
            >
              <h2 class="font-display text-2xl font-bold text-[var(--color-success-700)] ">
                <app-stroke-icon name="party" iconClass="inline h-6 w-6 align-[-3px]" />
                {{ t('vocabNext.reading.completeTitle') }}
              </h2>
              <div class="mt-2 flex justify-center gap-6 text-sm font-medium tabular-nums">
                <span
                  >{{ t('vocabNext.reading.score') }}:
                  <strong>{{ res.score }} / {{ res.total }}</strong></span
                >
                <span
                  >{{ t('vocabNext.reading.accuracy') }}: <strong>{{ res.accuracy }}%</strong></span
                >
              </div>

              <div class="mt-4 flex justify-center gap-3">
                <button pButton type="button" class="min-h-11 text-sm" (click)="resetAttempt()">
                  {{ t('vocabNext.reading.tryAgain') }}
                </button>
                <button
                  type="button"
                  pButton
                  [outlined]="true"
                  class="min-h-11 text-sm"
                  (click)="generatePassage()"
                >
                  {{ t('vocabNext.reading.regenerate') }}
                </button>
              </div>
            </article>
          }

          <!-- PASSAGE CONTENT -->
          <p-card>
            <p class="text-xs font-bold uppercase tracking-wider text-[var(--color-brand-600)]">
              {{ ex.topic }}
            </p>
            <h1 class="mb-6 mt-1 font-display text-2xl font-bold">{{ ex.title }}</h1>

            <div
              class="space-y-4 text-base leading-relaxed text-[var(--color-on-surface)]"
              appWordCapture
              captureSource="READING"
              [captureRef]="ex.id"
            >
              @for (seg of segments(); track $index) {
                @if (seg.type === 'text') {
                  <span>{{ seg.text }}</span>
                } @else if (seg.type === 'blank' && seg.blank; as b) {
                  <span class="inline-flex flex-col items-center align-middle mx-1 my-1">
                    @if (phase() === 'READING') {
                      <input
                        pInputText
                        class="w-28 text-center text-sm font-semibold"
                        [attr.aria-label]="t('vocabNext.reading.blankLabel', { index: b.index })"
                        [placeholder]="'[ ' + b.index + ' ]'"
                        [value]="userAnswers[b.id] || ''"
                        (input)="onBlankInput(b.id, $event)"
                        autocomplete="off"
                        autocapitalize="off"
                        spellcheck="false"
                      />
                      <button
                        pButton
                        [text]="true"
                        size="small"
                        type="button"
                        class="relative h-8 w-8 before:absolute before:-inset-2 before:content-['']"
                        [attr.aria-pressed]="isRevealed(b.id)"
                        [attr.aria-label]="t('vocabNext.reading.reveal')"
                        [title]="t('vocabNext.reading.reveal')"
                        (click)="revealBlank(b.id)"
                      >
                        <app-stroke-icon name="flag" iconClass="h-4 w-4" />
                      </button>
                      @if (showHints()) {
                        <span class="text-xs text-[var(--color-on-surface-muted)] italic"
                          >({{ b.hint }})</span
                        >
                      }
                      @if (isRevealed(b.id)) {
                        <span class="text-xs font-semibold text-[var(--color-warning-700)]"
                          >({{ t('vocabNext.reading.revealed') }})</span
                        >
                      }
                    } @else if (phase() === 'GRADED') {
                      @if (getResultFor(b.id); as r) {
                        @if (r.correct) {
                          <span
                            class="inline-flex items-center rounded-md bg-[var(--color-success-100)] px-2 py-0.5 text-sm font-bold text-[var(--color-success-700)] "
                          >
                            {{ r.expectedWord }}
                            <app-stroke-icon name="check" iconClass="ml-1 h-3.5 w-3.5" />
                          </span>
                        } @else if (r.revealed) {
                          <span
                            class="inline-flex items-center rounded-md bg-[var(--color-warning-100)] px-2 py-0.5 text-sm font-semibold text-[var(--color-warning-700)] "
                          >
                            {{ r.expectedWord }} ({{ t('vocabNext.reading.revealed') }})
                          </span>
                        } @else {
                          <span
                            class="inline-flex flex-col items-center rounded-md bg-[var(--color-danger-50)] px-2 py-0.5 text-xs font-semibold text-[var(--color-danger-600)]"
                          >
                            <span class="inline-flex items-center gap-1"
                              ><app-stroke-icon name="x" iconClass="h-3.5 w-3.5" />{{
                                r.expectedWord
                              }}</span
                            >
                            @if (r.userAnswer) {
                              <span class="line-through text-[var(--color-danger-600)]">{{
                                r.userAnswer
                              }}</span>
                            }
                          </span>
                        }
                      }
                    }
                  </span>
                }
              }
            </div>

            @if (phase() === 'READING') {
              <div class="mt-8 flex justify-end">
                <button
                  type="button"
                  pButton
                  class="min-h-11"
                  [disabled]="answeredCount() === 0 || checking()"
                  (click)="submitGrade()"
                >
                  {{ t('vocabNext.reading.check') }}
                </button>
              </div>
            }
          </p-card>
        }
      }
    </section>
  `,
})
export class ReadingPage {
  private readonly api = inject(VocabularyNextApi);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly identity = inject(StudyIdentity);
  private readonly auth = inject(AuthService);
  readonly signedIn = computed(() => this.auth.isAuthenticated() && !!this.identity.userId());
  private readonly params = toSignal(this.route.paramMap, {
    initialValue: this.route.snapshot.paramMap,
  });
  private activeContext: string | null = null;
  private request?: Subscription;
  private requestVersion = 0;
  private destroyed = false;

  readonly phase = signal<ReadingPhase>('INTRO');
  readonly exercise = signal<ReadingExerciseDto | null>(null);
  readonly segments = signal<PassageSegment[]>([]);
  readonly gradeResult = signal<GradeReadingResponseDto | null>(null);
  readonly error = signal<VocabularyApiError | null>(null);
  readonly checking = signal(false);

  readonly showHints = signal(false);
  readonly showWordBank = signal(false);

  userAnswers: Record<string, string> = {};
  revealedBlankIds: string[] = [];

  constructor() {
    inject(PageNavigation).panel('reading', this.phase, 'INTRO');
    effect(() => {
      this.params();
      const context = this.contextKey();
      untracked(() => {
        if (context !== this.activeContext) {
          this.clearContext();
          this.activeContext = context;
        }
      });
    });
    this.destroyRef.onDestroy(() => {
      this.destroyed = true;
      this.clearContext();
      this.activeContext = null;
    });
  }

  private contextKey(): string | null {
    const revision = this.auth.authRevision();
    const userId = this.identity.userId();
    const status = this.identity.status();
    const params = this.route.snapshot.paramMap;
    const wordSetId = Number(params.get('wordSetId'));
    if (
      !this.auth.isAuthenticated() ||
      !userId ||
      status !== 'ready' ||
      !Number.isSafeInteger(wordSetId) ||
      wordSetId <= 0
    )
      return null;
    return JSON.stringify([revision, userId, params.get('slug'), params.get('wordSetId')]);
  }

  private currentContext(): string | null {
    if (this.destroyed) return null;
    const context = this.contextKey();
    if (context !== this.activeContext) {
      this.clearContext();
      return null;
    }
    return context;
  }

  private accepts(context: string, version: number): boolean {
    return this.currentContext() === context && this.requestVersion === version;
  }

  private clearContext(): void {
    ++this.requestVersion;
    this.request?.unsubscribe();
    this.request = undefined;
    this.exercise.set(null);
    this.segments.set([]);
    this.gradeResult.set(null);
    this.error.set(null);
    this.checking.set(false);
    this.showHints.set(false);
    this.showWordBank.set(false);
    this.userAnswers = {};
    this.revealedBlankIds = [];
    this.phase.set('INTRO');
  }

  readingReturnUrl(): string {
    this.params();
    return this.router.createUrlTree([...this.backUrl(), 'reading']).toString();
  }

  backUrl(): string[] {
    const slug = this.route.snapshot.paramMap.get('slug');
    const wordSetId = this.route.snapshot.paramMap.get('wordSetId');
    if (slug && wordSetId) return ['/vocab', slug, wordSetId];
    if (slug) return ['/vocab', slug];
    return ['/vocab'];
  }

  answeredCount(): number {
    return Object.values(this.userAnswers).filter((v) => v && v.trim().length > 0).length;
  }

  isRevealed(blankId: string): boolean {
    return this.revealedBlankIds.includes(blankId);
  }

  errorMessageKey(error: VocabularyApiError): string {
    if (error.status === 401) return 'vocabNext.errors.login';
    if (error.status === 403) return 'vocabNext.errors.premium';
    if (error.status === 422) return 'vocabNext.reading.notEnoughWords';
    if (error.status === 429) return 'vocabNext.errors.rateLimit';
    if (error.status === 503) return 'vocabNext.errors.dependency';
    return 'vocabNext.errors.generic';
  }

  getResultFor(blankId: string) {
    return this.gradeResult()?.results.find((r) => r.blankId === blankId) ?? null;
  }

  generatePassage(): void {
    const context = this.currentContext();
    if (!context || this.phase() === 'GENERATING' || this.checking()) return;
    const wordSetId = Number(this.route.snapshot.paramMap.get('wordSetId'));
    this.clearContext();
    const version = this.requestVersion;
    this.phase.set('GENERATING');
    this.error.set(null);
    this.userAnswers = {};
    this.revealedBlankIds = [];
    this.gradeResult.set(null);

    this.request = this.api
      .createReadingJob(wordSetId, 8, 'B1')
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (ex) => {
          if (!this.accepts(context, version)) return;
          this.exercise.set(ex);
          this.parseSegments(ex);
          this.phase.set('READING');
        },
        error: (err: VocabularyApiError) => {
          if (!this.accepts(context, version)) return;
          this.error.set(err);
          this.phase.set('INTRO');
        },
      });
  }

  onBlankInput(blankId: string, event: Event): void {
    if (!this.currentContext() || this.phase() !== 'READING' || this.checking()) return;
    const target = event.target as HTMLInputElement | null;
    if (target) {
      this.userAnswers[blankId] = target.value;
    }
  }

  revealBlank(blankId: string): void {
    if (!this.currentContext() || this.phase() !== 'READING' || this.checking()) return;
    if (!this.revealedBlankIds.includes(blankId)) {
      this.revealedBlankIds.push(blankId);
    }
  }

  submitGrade(): void {
    const context = this.currentContext();
    const ex = this.exercise();
    if (!context || !ex || this.phase() !== 'READING' || this.checking()) return;
    this.request?.unsubscribe();
    const version = ++this.requestVersion;
    this.checking.set(true);
    this.error.set(null);
    this.request = this.api
      .gradeReadingExercise(ex.id, { ...this.userAnswers }, [...this.revealedBlankIds])
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (res) => {
          if (!this.accepts(context, version)) return;
          this.gradeResult.set(res);
          this.phase.set('GRADED');
          this.checking.set(false);
        },
        error: (err: VocabularyApiError) => {
          if (!this.accepts(context, version)) return;
          this.error.set(err);
          this.checking.set(false);
        },
      });
  }

  resetAttempt(): void {
    if (!this.currentContext() || !this.exercise() || this.checking()) return;
    this.userAnswers = {};
    this.revealedBlankIds = [];
    this.gradeResult.set(null);
    this.phase.set('READING');
  }

  private parseSegments(ex: ReadingExerciseDto): void {
    const passage = ex.passage;
    const blanks = ex.blanks;
    const blankMap = new Map<number, ReadingBlankDto>();
    blanks.forEach((b) => blankMap.set(b.index, b));

    // Splits passage by pattern e.g. [___1___] or {{blank_1}}
    const parts = passage.split(/(\[___\d+___\]|\{\{blank_\d+\}\})/g);
    const segs: PassageSegment[] = [];

    for (const part of parts) {
      const match = part.match(/^(?:\[___(\d+)___\]|\{\{blank_(\d+)\}\})$/);
      if (match) {
        const index = Number(match[1] ?? match[2]);
        const blank = blankMap.get(index);
        if (blank) {
          segs.push({ type: 'blank', blank });
          continue;
        }
      }
      if (part) {
        segs.push({ type: 'text', text: part });
      }
    }

    this.segments.set(segs);
  }
}
