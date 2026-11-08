import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  OnInit,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { StrokeIcon } from '../../../shared/components/stroke-icon/stroke-icon';
import { TranslocoDirective } from '@jsverse/transloco';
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
  standalone: true,
  imports: [RouterLink, FormsModule, StrokeIcon, TranslocoDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="mx-auto max-w-4xl px-4 py-8" *transloco="let t">
      @if (phase() === 'INTRO') {
        <a class="text-sm text-[var(--color-brand-600)]" [routerLink]="backUrl()">{{
          t('vocabNext.common.back')
        }}</a>

        <article class="app-card mx-auto mt-6 max-w-lg rounded-[12px] p-6 text-center">
          <div
            class="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-[var(--color-brand-50)] text-[var(--color-brand-600)]"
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
              <button type="button" class="btn-primary mt-3 min-h-11" (click)="generatePassage()">
                {{ t('vocabNext.player.retry') }}
              </button>
            </div>
          }

          <div class="flex justify-center gap-3">
            <button type="button" class="btn-primary min-h-11" (click)="generatePassage()">
              {{ t('vocabNext.reading.start') }}
            </button>
            <a
              class="inline-flex h-11 items-center rounded-md border border-[var(--color-outline)] bg-[var(--color-surface-bright)] px-4 text-sm font-medium"
              [routerLink]="backUrl()"
            >
              {{ t('vocabNext.reading.cancel') }}
            </a>
          </div>
        </article>
      }

      @if (phase() === 'GENERATING') {
        <div class="py-20 text-center">
          <p class="font-display text-xl animate-pulse">{{ t('vocabNext.reading.generating') }}</p>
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
              <span class="rounded-full border px-3 py-1 text-xs font-bold uppercase">
                {{ t('vocabNext.reading.cefr') }} {{ ex.cefrLevel }}
              </span>
            </div>

            <div class="flex flex-wrap gap-2">
              <button
                type="button"
                class="relative h-8 rounded-full border px-3 text-xs font-semibold before:absolute before:-inset-2 before:content-['']"
                [class.bg-[var(--color-brand-100)]]="showHints()"
                [class.border-[var(--color-brand-500)]]="showHints()"
                (click)="showHints.update((v) => !v)"
              >
                💡
                {{ showHints() ? t('vocabNext.reading.hideHints') : t('vocabNext.reading.hints') }}
              </button>

              <button
                type="button"
                class="relative h-8 rounded-full border px-3 text-xs font-semibold before:absolute before:-inset-2 before:content-['']"
                [class.bg-[var(--color-brand-100)]]="showWordBank()"
                [class.border-[var(--color-brand-500)]]="showWordBank()"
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
                type="button"
                class="relative h-8 rounded-full border px-3 text-xs font-semibold before:absolute before:-inset-2 before:content-['']"
                (click)="generatePassage()"
              >
                <app-stroke-icon name="refresh" /> {{ t('vocabNext.reading.regenerate') }}
              </button>
            </div>
          </header>

          @if (error(); as apiError) {
            <div class="banner-error mb-6" role="alert">
              <p>{{ t(errorMessageKey(apiError)) }}</p>
              <button type="button" class="btn-primary mt-3 min-h-11" (click)="submitGrade()">
                {{ t('vocabNext.reading.retryGrade') }}
              </button>
            </div>
          }

          <!-- WORD BANK DRAWER -->
          @if (showWordBank()) {
            <div
              class="mb-6 rounded-[12px] border border-[var(--color-outline)] bg-[var(--color-surface-bright)] p-4"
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
              class="mb-6 rounded-[12px] border border-emerald-500/30 bg-emerald-500/10 p-5 text-center"
            >
              <h2 class="font-display text-2xl font-bold text-emerald-700 ">
                🎉 {{ t('vocabNext.reading.completeTitle') }}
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
                <button type="button" class="btn-primary min-h-11 text-sm" (click)="resetAttempt()">
                  {{ t('vocabNext.reading.tryAgain') }}
                </button>
                <button
                  type="button"
                  class="inline-flex min-h-11 items-center rounded-[12px] border border-[var(--color-outline)] bg-[var(--color-surface-bright)] px-4 text-sm font-medium"
                  (click)="generatePassage()"
                >
                  {{ t('vocabNext.reading.regenerate') }}
                </button>
              </div>
            </article>
          }

          <!-- PASSAGE CONTENT -->
          <article class="app-card rounded-[12px] p-6 sm:p-8">
            <p class="text-xs font-bold uppercase tracking-wider text-[var(--color-brand-600)]">
              {{ ex.topic }}
            </p>
            <h1 class="mb-6 mt-1 font-display text-2xl font-bold">{{ ex.title }}</h1>

            <div class="space-y-4 text-base leading-relaxed text-[var(--color-on-surface)]">
              @for (seg of segments(); track $index) {
                @if (seg.type === 'text') {
                  <span>{{ seg.text }}</span>
                } @else if (seg.type === 'blank' && seg.blank; as b) {
                  <span class="inline-flex flex-col items-center align-middle mx-1 my-1">
                    @if (phase() === 'READING') {
                      <span class="field inline-flex min-h-11 items-center px-1.5 py-0.5">
                        <input
                          class="w-28 border-none bg-transparent text-center text-sm font-semibold outline-none"
                          [placeholder]="'[ ' + b.index + ' ]'"
                          [value]="userAnswers[b.id] || ''"
                          (input)="onBlankInput(b.id, $event)"
                          autocomplete="off"
                          autocapitalize="off"
                          spellcheck="false"
                        />
                      </span>
                      <button
                        type="button"
                        class="relative h-8 w-8 text-xs text-[var(--color-on-surface-muted)] before:absolute before:-inset-2 before:content-[''] hover:text-[var(--color-on-surface)]"
                        [attr.aria-label]="t('vocabNext.reading.reveal')"
                        [title]="t('vocabNext.reading.reveal')"
                        (click)="revealBlank(b.id)"
                      >
                        👁
                      </button>
                      @if (showHints()) {
                        <span class="text-xs text-[var(--color-on-surface-muted)] italic"
                          >({{ b.hint }})</span
                        >
                      }
                      @if (isRevealed(b.id)) {
                        <span class="text-xs font-semibold text-amber-600"
                          >({{ t('vocabNext.reading.revealed') }})</span
                        >
                      }
                    } @else if (phase() === 'GRADED') {
                      @if (getResultFor(b.id); as r) {
                        @if (r.correct) {
                          <span
                            class="inline-flex items-center rounded-md bg-emerald-500/15 px-2 py-0.5 text-sm font-bold text-emerald-700 "
                          >
                            {{ r.expectedWord }}
                            <app-stroke-icon name="check" iconClass="ml-1 h-3.5 w-3.5" />
                          </span>
                        } @else if (r.revealed) {
                          <span
                            class="inline-flex items-center rounded-md bg-amber-500/15 px-2 py-0.5 text-sm font-semibold text-amber-700 "
                          >
                            {{ r.expectedWord }} ({{ t('vocabNext.reading.revealed') }})
                          </span>
                        } @else {
                          <span
                            class="inline-flex flex-col items-center rounded-md bg-rose-500/15 px-2 py-0.5 text-xs font-semibold text-rose-700 "
                          >
                            <span>{{ r.expectedWord }}</span>
                            @if (r.userAnswer) {
                              <span class="line-through text-rose-500">{{ r.userAnswer }}</span>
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
                  class="btn-primary min-h-11"
                  [disabled]="answeredCount() === 0 || checking()"
                  (click)="submitGrade()"
                >
                  {{ t('vocabNext.reading.check') }}
                </button>
              </div>
            }
          </article>
        }
      }
    </section>
  `,
})
export class ReadingPage implements OnInit {
  private readonly api = inject(VocabularyNextApi);
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);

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

  ngOnInit(): void {
    // Start with INTRO modal view
    this.phase.set('INTRO');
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
    const wordSetId = Number(this.route.snapshot.paramMap.get('wordSetId'));
    if (!Number.isFinite(wordSetId) || wordSetId <= 0) return;

    this.phase.set('GENERATING');
    this.error.set(null);
    this.userAnswers = {};
    this.revealedBlankIds = [];
    this.gradeResult.set(null);

    this.api
      .createReadingJob(wordSetId, 8, 'B1')
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (ex) => {
          this.exercise.set(ex);
          this.parseSegments(ex);
          this.phase.set('READING');
        },
        error: (err: VocabularyApiError) => {
          this.error.set(err);
          this.phase.set('INTRO');
        },
      });
  }

  onBlankInput(blankId: string, event: Event): void {
    const target = event.target as HTMLInputElement | null;
    if (target) {
      this.userAnswers[blankId] = target.value;
    }
  }

  revealBlank(blankId: string): void {
    if (!this.revealedBlankIds.includes(blankId)) {
      this.revealedBlankIds.push(blankId);
    }
  }

  submitGrade(): void {
    const ex = this.exercise();
    if (!ex || this.checking()) return;

    this.checking.set(true);
    this.error.set(null);
    this.api
      .gradeReadingExercise(ex.id, this.userAnswers, this.revealedBlankIds)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (res) => {
          this.gradeResult.set(res);
          this.phase.set('GRADED');
          this.checking.set(false);
        },
        error: (err: VocabularyApiError) => {
          this.error.set(err);
          this.checking.set(false);
        },
      });
  }

  resetAttempt(): void {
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
      const match = part.match(/\d+/);
      if (match) {
        const index = Number(match[0]);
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
