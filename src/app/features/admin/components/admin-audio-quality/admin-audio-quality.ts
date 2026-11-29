import { DatePipe, DecimalPipe, NgTemplateOutlet } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { catchError, map, throwError, timeout } from 'rxjs';
import { TranslocoDirective } from '@jsverse/transloco';
import { API_CONFIG } from '../../../../core/config/api.config';
import { ApiResponse } from '../../../../core/dto/api-response.dto';
import { AuthService } from '../../../../core/services/auth.service';
import { TokenStorageService } from '../../../../core/services/token-storage.service';
import { UserService } from '../../../user/services/user-service';

import { describeAudioIssue, isListeningReviewIssue } from './audio-quality-presentation';

interface QualityIssue {
  sentence: number;
  code: string;
  detail: string;
}
interface QualityReport {
  status: string;
  issues?: QualityIssue[];
}
interface ReviewState {
  report: QualityReport | null;
  reviewable: boolean;
  reportToken: string | null;
  approval: { reviewer: string; reviewedAt: string; note: string } | null;
  contentRevision: string | null;
}
interface ReviewSentence {
  id?: number | null;
  audioUrl?: string | null;
  orderIndex?: number;
  startTime: number;
  endTime: number;
  transcript: string | null;
}
interface PredictedSentence extends ReviewSentence {
  orderIndex: number;
  transcript: string;
}
interface Preview {
  sentences: PredictedSentence[];
  quality: QualityReport;
}
export interface SentenceTimingProposal {
  sentence: number;
  original: PredictedSentence;
  proposed: PredictedSentence;
  issues: QualityIssue[];
  applicable: boolean;
  contentHash: string;
  mediaSha256: string;
  evidence?: {
    algorithm: string;
    decision: 'ABSTAIN' | 'KEEP_CURRENT' | 'PROPOSE';
    maximumWordDriftSeconds: number | null;
    startBoundary: string;
    endBoundary: string;
  };
}
interface ReviewIssue {
  index: number;
  requiresFix: boolean;
  raw: QualityIssue;
  sentence: number | null;
  range: { start: number; end: number } | null;
  expression: string;
  messageKey: string;
  row: ReviewSentence | null;
}
interface ReviewGroup {
  key: string;
  sentence: number | null;
  range: { start: number; end: number } | null;
  row: ReviewSentence | null;
  issues: ReviewIssue[];
  requiresFix: boolean;
  parts: { text: string; flagged: boolean }[];
}
interface PlaybackState {
  row: ReviewSentence;
  context: boolean;
  start: number;
  end: number;
}

@Component({
  selector: 'app-admin-audio-quality',
  standalone: true,
  imports: [TranslocoDirective, NgTemplateOutlet, DatePipe, DecimalPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section
      *transloco="let t"
      class="space-y-3 rounded-xl border border-[var(--hairline)] bg-[var(--color-surface)] p-4"
      [attr.aria-busy]="busy() || loading()"
    >
      <h3 class="text-sm font-semibold" tabindex="-1" data-quality-heading>
        {{ t('audioQuality.title') }}
      </h3>
      <p class="text-xs leading-5 text-[var(--color-on-surface-muted)]">
        {{ t('audioQuality.scope') }}
      </p>
      <p class="text-sm font-medium" role="status">
        {{
          t(
            blocked()
              ? 'audioQuality.saveFirst'
              : loading()
                ? 'audioQuality.loading'
                : state()?.approval
                  ? 'audioQuality.approved'
                  : 'audioQuality.' +
                    (report()?.status === 'PASS' ? 'pass' : report() ? 'review' : 'unverified')
          )
        }}
      </p>
      @if (blocked() && report()) {
        <p class="banner-info" role="status">{{ t('audioQuality.savedReportContext') }}</p>
      }
      @if (!blocked() && state()?.approval; as approval) {
        <div
          class="banner-success space-y-2 break-words [overflow-wrap:anywhere]"
          role="status"
          tabindex="-1"
          data-review-success
        >
          <p class="font-semibold">{{ t('audioQuality.approvedHint') }}</p>
          <p class="text-xs">
            {{ t('audioQuality.approvalBy', { name: reviewerDisplayName(approval.reviewer) }) }} ·
            <time [attr.datetime]="approval.reviewedAt">{{
              approval.reviewedAt | date: 'short'
            }}</time>
          </p>
          <p class="text-sm leading-6">{{ approval.note }}</p>
        </div>
      }
      @if (error()) {
        <div class="space-y-3" role="alert">
          <p class="text-sm text-[var(--color-danger-600)]">{{ t(errorKey()) }}</p>
          @if (errorKey() !== 'audioQuality.playbackError') {
            <button
              type="button"
              class="btn-secondary btn-secondary-compact"
              [disabled]="busy() || loading() || blocked()"
              (click)="refresh()"
            >
              {{ t('audioQuality.reloadReport') }}
            </button>
          }
        </div>
      }
      @if (
        !blocked() &&
        !loading() &&
        report()?.status === 'NEEDS_REVIEW' &&
        !state()?.approval &&
        state() &&
        !state()?.reviewable
      ) {
        <p class="banner-error" role="alert">{{ t('audioQuality.hardBlock') }}</p>
      }
      @if (savedIssues().length) {
        <div class="space-y-3">
          <p class="text-sm font-semibold tabular-nums">
            {{
              t('audioQuality.groupSummary', {
                sentences: savedSentenceCount(),
                count: savedIssues().length,
              })
            }}
          </p>
          <p class="text-xs leading-5 text-[var(--color-on-surface-muted)]">
            {{ t('audioQuality.automaticHint') }}
          </p>
          <div
            class="flex flex-wrap gap-3"
            role="group"
            [attr.aria-label]="t('audioQuality.filterLabel')"
          >
            @for (value of filters; track value) {
              <button
                type="button"
                class="btn-secondary btn-secondary-compact"
                [attr.aria-pressed]="filter() === value"
                [disabled]="busy() || loading()"
                [class.bg-[var(--color-brand-50)]]="filter() === value"
                [class.text-[var(--color-brand-700)]]="filter() === value"
                (click)="selectFilter(value)"
              >
                {{ t('audioQuality.filter.' + value) }}
                <span class="tabular-nums">({{ groupCount(value) }})</span>
              </button>
            }
          </div>
          @if (!visibleGroups().length) {
            <p class="text-sm text-[var(--color-on-surface-muted)]" role="status">
              {{ t('audioQuality.noFilterResults') }}
            </p>
          }
        </div>
      }
      <ng-container
        *ngTemplateOutlet="issueList; context: { $implicit: visibleGroups(), proposed: false }"
      />
      @if (!blocked() && !loading() && report()?.status === 'NEEDS_REVIEW' && !state()?.approval) {
        @if (state()?.reviewable && editable()) {
          <div
            class="space-y-3 rounded-xl border border-[var(--hairline-strong)] bg-[var(--color-surface-bright)] p-4"
          >
            <h4 class="text-sm font-semibold">{{ t('audioQuality.approveTitle') }}</h4>
            <p class="text-xs leading-5 text-[var(--color-on-surface-muted)]">
              {{ t('audioQuality.approveHelp') }}
            </p>
            <label
              [for]="'audio-review-note-' + module() + id()"
              class="block text-sm font-medium"
              >{{ t('audioQuality.noteLabel') }}</label
            >
            <textarea
              [id]="'audio-review-note-' + module() + id()"
              class="field-control w-full text-sm"
              rows="3"
              maxlength="1000"
              [value]="note()"
              (input)="note.set($any($event.target).value)"
              (blur)="noteTouched.set(true)"
              [disabled]="busy()"
              [attr.aria-invalid]="noteTouched() && note().trim().length < 10"
              [attr.aria-describedby]="'audio-review-help-' + module() + id()"
              [placeholder]="t('audioQuality.notePlaceholder')"
            ></textarea>
            <p
              [id]="'audio-review-help-' + module() + id()"
              class="text-xs leading-5 text-[var(--color-on-surface-muted)]"
              [class.text-[var(--color-danger-600)]]="noteTouched() && note().trim().length < 10"
            >
              {{ t('audioQuality.noteHelp') }}
            </p>
            <p class="text-xs tabular-nums" role="status">
              {{
                t('audioQuality.confirmProgress', {
                  count: checked().length,
                  total: savedIssues().length,
                })
              }}
            </p>
            <button
              type="button"
              class="btn-primary w-full sm:w-auto"
              [disabled]="!canApprove()"
              (click)="approve()"
            >
              {{ t(busy() ? 'audioQuality.savingApproval' : 'audioQuality.approveAction') }}
            </button>
            <p class="text-xs leading-5 text-[var(--color-on-surface-muted)]">
              {{ t('audioQuality.invalidationHint') }}
            </p>
          </div>
        }
      }
      @if (legacyServer()) {
        <p class="banner-info">{{ t('audioQuality.approvalUnavailable') }}</p>
      }
      <div class="flex flex-wrap gap-3">
        <button
          type="button"
          class="btn-secondary btn-secondary-compact"
          [disabled]="busy() || loading() || blocked()"
          (click)="preview()"
        >
          {{ t(busy() ? 'audioQuality.running' : 'audioQuality.preview') }}
        </button>
        <button
          type="button"
          class="btn-secondary btn-secondary-compact"
          [disabled]="busy() || loading() || blocked() || !editable()"
          (click)="recheck()"
        >
          {{ t('audioQuality.recheck') }}
        </button>
      </div>
      @if (proposal(); as value) {
        <details open class="space-y-2">
          <summary class="cursor-pointer text-sm font-medium">
            {{ t('audioQuality.proposal') }}
          </summary>
          <p class="text-xs leading-5 text-[var(--color-on-surface-muted)]">
            {{ t('audioQuality.notApplied') }}
          </p>
          <ng-container
            *ngTemplateOutlet="issueList; context: { $implicit: proposedGroups(), proposed: true }"
          />
          <ol class="max-h-72 space-y-3 overflow-auto text-xs leading-5">
            @for (row of value.sentences; track row.orderIndex) {
              <li class="space-y-1">
                <p>
                  <span class="tabular-nums"
                    >{{ row.orderIndex + 1 }}. [{{ row.startTime }}–{{ row.endTime }}s]</span
                  >
                  {{ row.transcript }}
                </p>
                @if (mediaUrl()) {
                  <button
                    type="button"
                    class="btn-secondary btn-secondary-compact"
                    [disabled]="blocked()"
                    (click)="play(row)"
                  >
                    {{ t('audioQuality.listen') }}
                  </button>
                }
              </li>
            }
          </ol>
          <button type="button" class="btn-secondary btn-secondary-compact" (click)="stop()">
            {{ t('audioQuality.stop') }}
          </button>
          <p class="text-xs" role="status">
            {{
              t(
                value.quality.status === 'PASS'
                  ? 'audioQuality.proposalPass'
                  : 'audioQuality.proposalReview'
              )
            }}
          </p>
        </details>
      }
      <ng-template #issueList let-groups let-proposed="proposed">
        @if (groups.length) {
          <div class="space-y-3">
            @if (!proposed && state()?.approval) {
              <p class="text-sm font-medium">
                {{ t('audioQuality.retainedWarnings', { count: savedIssues().length }) }}
              </p>
            }
            <ul class="space-y-3">
              @for (group of groups; track group.key; let first = $first) {
                <li class="min-w-0">
                  <details
                    [open]="first"
                    [attr.data-quality-group]="proposed ? null : group.key"
                    (toggle)="onGroupToggle($event, group)"
                    class="scroll-mt-4 break-words rounded-xl border border-[var(--hairline-strong)] bg-[var(--color-surface-bright)]"
                  >
                    <summary class="cursor-pointer rounded-xl p-4 text-sm font-semibold">
                      {{
                        group.sentence
                          ? t('audioQuality.sentence', { number: group.sentence })
                          : group.range
                            ? t('audioQuality.sentenceRange', group.range)
                            : t('audioQuality.wholeLesson')
                      }}
                      <span
                        class="ml-2 text-xs font-medium tabular-nums text-[var(--color-on-surface-muted)]"
                      >
                        {{ t('audioQuality.itemCount', { count: group.issues.length }) }}
                      </span>
                      <span
                        class="ml-2 text-xs font-medium"
                        [class.text-[var(--color-danger-600)]]="group.requiresFix"
                        [class.text-[var(--color-warning-700)]]="!group.requiresFix"
                      >
                        {{
                          t(
                            group.requiresFix
                              ? 'audioQuality.needsFix'
                              : 'audioQuality.needsListening'
                          )
                        }}
                      </span>
                    </summary>
                    <div class="space-y-4 border-t border-[var(--hairline)] p-4">
                      @if (group.row; as row) {
                        <p
                          class="break-words text-base leading-7 text-[var(--color-on-surface)] [overflow-wrap:anywhere]"
                        >
                          @for (part of group.parts; track $index) {
                            @if (part.flagged) {
                              <mark
                                class="rounded-sm bg-[var(--color-warning-100)] text-[var(--color-on-surface)] underline decoration-[var(--color-warning-700)] underline-offset-4"
                                >{{ part.text }}</mark
                              >
                            } @else {
                              <span>{{ part.text }}</span>
                            }
                          }
                        </p>
                        <p class="text-xs tabular-nums text-[var(--color-on-surface-muted)]">
                          {{
                            t(
                              proposed ? 'audioQuality.proposedTiming' : 'audioQuality.savedTiming'
                            )
                          }}: {{ row.startTime | number: '1.2-3' }}–{{
                            row.endTime | number: '1.2-3'
                          }}
                          {{ t('audioQuality.seconds') }} ·
                          {{
                            t(
                              hasSeparateAudio(row)
                                ? 'audioQuality.sentenceSource'
                                : 'audioQuality.lessonSource'
                            )
                          }}
                        </p>
                        <div class="flex flex-wrap gap-3">
                          @if ((row.audioUrl || mediaUrl()) && validTiming(row)) {
                            <button
                              type="button"
                              class="btn-secondary btn-secondary-compact"
                              [disabled]="sentenceActionsBlocked() || busy() || loading()"
                              (click)="play(row)"
                              [attr.aria-label]="
                                t('audioQuality.listenExactSentence', { number: group.sentence })
                              "
                            >
                              {{ t(proposed ? 'audioQuality.listen' : 'audioQuality.listenExact') }}
                            </button>
                            @if (!hasSeparateAudio(row)) {
                              <button
                                type="button"
                                class="btn-secondary btn-secondary-compact"
                                [disabled]="sentenceActionsBlocked() || busy() || loading()"
                                (click)="play(row, true)"
                                [attr.aria-label]="
                                  t('audioQuality.listenContextSentence', {
                                    number: group.sentence,
                                  })
                                "
                              >
                                {{ t('audioQuality.listenContext') }}
                              </button>
                            }
                          }
                          @if (!proposed && group.sentence && supportsSentencePreview()) {
                            <button
                              type="button"
                              class="btn-secondary btn-secondary-compact"
                              [disabled]="!canPreviewSentence(group.sentence)"
                              [attr.aria-label]="
                                t('audioQuality.sentencePreviewLabel', { number: group.sentence })
                              "
                              (click)="previewSentence(group.sentence)"
                            >
                              {{ t('audioQuality.sentencePreview') }}
                            </button>
                          }
                          @if (!proposed && editable() && group.sentence) {
                            <button
                              type="button"
                              class="btn-secondary btn-secondary-compact"
                              [disabled]="sentenceActionsBlocked() || busy() || loading()"
                              [attr.aria-label]="
                                t('audioQuality.editSentence', { number: group.sentence })
                              "
                              (click)="openEditor(group.sentence)"
                            >
                              {{ t('audioQuality.editTiming') }}
                            </button>
                          }
                        </div>
                        @if (!proposed && proposingSentence() === group.sentence) {
                          <p class="text-sm" role="status">
                            {{ t('audioQuality.sentencePreviewRunning') }}
                          </p>
                        }
                        @if (!proposed && sentenceError() === group.sentence) {
                          <p class="text-sm text-[var(--color-danger-600)]" role="alert">
                            {{ t(sentenceErrorKey()) }}
                          </p>
                        }
                        @if (!proposed && sentenceProposal(); as candidate) {
                          @if (candidate.sentence === group.sentence) {
                            <div
                              class="space-y-3 rounded-lg border border-[var(--color-info-200)] bg-[var(--color-info-50)] p-3"
                            >
                              <h4 class="text-sm font-semibold">
                                {{ t('audioQuality.sentenceProposalTitle') }}
                              </h4>
                              <p class="text-xs leading-5">
                                {{ t('audioQuality.sentenceProposalHelp') }}
                              </p>
                              @if (candidate.evidence; as evidence) {
                                <p class="text-sm font-medium" role="status">
                                  {{
                                    t(
                                      evidence.decision === 'ABSTAIN'
                                        ? 'audioQuality.proposalAbstained'
                                        : evidence.decision === 'KEEP_CURRENT'
                                          ? 'audioQuality.proposalKeepCurrent'
                                          : 'audioQuality.proposalEvidenceReady'
                                    )
                                  }}
                                </p>
                                <details class="text-xs leading-5">
                                  <summary class="w-fit cursor-pointer">
                                    {{ t('audioQuality.technicalDetails') }}
                                  </summary>
                                  <p class="break-words font-mono [overflow-wrap:anywhere]">
                                    {{ evidence.algorithm }} · {{ evidence.decision }} ·
                                    {{ evidence.startBoundary }} / {{ evidence.endBoundary }}
                                  </p>
                                  @if (evidence.maximumWordDriftSeconds !== null) {
                                    <p class="tabular-nums">
                                      {{
                                        t('audioQuality.proposalDrift', {
                                          seconds:
                                            evidence.maximumWordDriftSeconds | number: '1.2-3',
                                        })
                                      }}
                                    </p>
                                  }
                                </details>
                              }
                              <dl class="grid gap-2 text-sm tabular-nums sm:grid-cols-2">
                                <div>
                                  <dt>{{ t('audioQuality.savedTiming') }}</dt>
                                  <dd>
                                    {{ candidate.original.startTime | number: '1.2-3' }}–{{
                                      candidate.original.endTime | number: '1.2-3'
                                    }}
                                    {{ t('audioQuality.seconds') }}
                                  </dd>
                                </div>
                                <div>
                                  <dt>{{ t('audioQuality.proposedTiming') }}</dt>
                                  <dd>
                                    {{ candidate.proposed.startTime | number: '1.2-3' }}–{{
                                      candidate.proposed.endTime | number: '1.2-3'
                                    }}
                                    {{ t('audioQuality.seconds') }}
                                  </dd>
                                </div>
                              </dl>
                              <div class="flex flex-wrap gap-3">
                                <button
                                  type="button"
                                  class="btn-secondary btn-secondary-compact"
                                  [disabled]="busy() || loading() || sentenceActionsBlocked()"
                                  (click)="play(row)"
                                >
                                  {{ t('audioQuality.listenSaved') }}
                                </button>
                                <button
                                  type="button"
                                  class="btn-secondary btn-secondary-compact"
                                  [disabled]="busy() || loading() || sentenceActionsBlocked()"
                                  (click)="play(candidate.proposed)"
                                >
                                  {{ t('audioQuality.listenProposed') }}
                                </button>
                                @if (editable()) {
                                  <button
                                    type="button"
                                    class="btn-secondary btn-secondary-compact"
                                    [disabled]="
                                      !candidate.applicable ||
                                      candidate.evidence?.decision === 'KEEP_CURRENT' ||
                                      !canPreviewSentence(candidate.sentence) ||
                                      !fitsDraft(candidate)
                                    "
                                    (click)="useSentenceProposal(candidate)"
                                  >
                                    {{ t('audioQuality.useSentenceProposal') }}
                                  </button>
                                }
                                <button
                                  type="button"
                                  class="btn-secondary btn-secondary-compact"
                                  (click)="dismissSentenceProposal()"
                                >
                                  {{ t('audioQuality.dismissSentenceProposal') }}
                                </button>
                              </div>
                              @if (!candidate.applicable || !fitsDraft(candidate)) {
                                <p class="text-sm text-[var(--color-danger-600)]">
                                  {{ t('audioQuality.sentenceProposalUnsafe') }}
                                </p>
                              }
                              @if (
                                error() &&
                                errorKey() === 'audioQuality.playbackError' &&
                                playbackTarget() === candidate.proposed
                              ) {
                                <p class="text-sm text-[var(--color-danger-600)]" role="alert">
                                  {{ t('audioQuality.playbackError') }}
                                </p>
                              }
                              @if (playback(); as active) {
                                @if (active.row === candidate.proposed) {
                                  <p class="text-xs tabular-nums" role="status">
                                    {{
                                      t(
                                        playing()
                                          ? 'audioQuality.playing'
                                          : 'audioQuality.preparingPlayback'
                                      )
                                    }}
                                    · {{ active.start | number: '1.2-3' }}–{{
                                      active.end | number: '1.2-3'
                                    }}
                                    {{ t('audioQuality.seconds') }}
                                  </p>
                                  <button
                                    type="button"
                                    class="btn-secondary btn-secondary-compact"
                                    (click)="stop()"
                                  >
                                    {{ t('audioQuality.stop') }}
                                  </button>
                                }
                              }
                              <ul class="space-y-2 text-sm leading-6">
                                @for (issue of candidate.issues; track $index) {
                                  <li>
                                    {{ t(sentenceIssueMessage(issue)) }}
                                    <details class="text-xs">
                                      <summary class="cursor-pointer">
                                        {{ t('audioQuality.technicalDetails') }}
                                      </summary>
                                      <p class="break-words [overflow-wrap:anywhere]">
                                        {{ issue.code }} · {{ issue.detail }}
                                      </p>
                                    </details>
                                  </li>
                                }
                              </ul>
                            </div>
                          }
                        }
                        @if (
                          error() &&
                          errorKey() === 'audioQuality.playbackError' &&
                          playbackTarget() === row
                        ) {
                          <p class="text-sm text-[var(--color-danger-600)]" role="alert">
                            {{ t('audioQuality.playbackError') }}
                          </p>
                        }
                        @if (playback(); as current) {
                          @if (current.row === row) {
                            <div
                              class="space-y-2 rounded-lg bg-[var(--color-surface-muted)] p-3"
                              role="status"
                            >
                              <p class="text-xs tabular-nums">
                                {{
                                  t(
                                    playing()
                                      ? 'audioQuality.playing'
                                      : 'audioQuality.preparingPlayback'
                                  )
                                }}
                                ·
                                {{
                                  t(
                                    current.context
                                      ? 'audioQuality.contextMode'
                                      : 'audioQuality.exactMode'
                                  )
                                }}
                                · {{ current.start | number: '1.2-3' }}–{{
                                  current.end | number: '1.2-3'
                                }}
                                {{ t('audioQuality.seconds') }}
                              </p>
                              <button
                                type="button"
                                class="btn-secondary btn-secondary-compact"
                                (click)="stop()"
                              >
                                {{ t('audioQuality.stop') }}
                              </button>
                            </div>
                          }
                        }
                      }
                      <ul class="space-y-3">
                        @for (issue of group.issues; track issue.index) {
                          <li
                            class="space-y-2 border-l-2 pl-3"
                            [class.border-[var(--color-danger-200)]]="issue.requiresFix"
                            [class.border-[var(--color-warning-200)]]="!issue.requiresFix"
                          >
                            @if (issue.expression) {
                              <p class="break-words text-sm font-semibold">
                                {{ t('audioQuality.expression', { text: issue.expression }) }}
                              </p>
                            }
                            <p class="text-sm leading-6">{{ t(issue.messageKey) }}</p>
                            @if (
                              !proposed && state()?.reviewable && editable() && !state()?.approval
                            ) {
                              <label
                                class="flex cursor-pointer items-start gap-3 py-2 text-sm leading-6"
                              >
                                <input
                                  type="checkbox"
                                  class="mt-1 h-4 w-4 shrink-0 accent-[var(--color-brand-600)]"
                                  [checked]="checked().includes(issue.index)"
                                  [disabled]="busy() || loading() || blocked()"
                                  (change)="checkIssue(issue.index, $any($event.target).checked)"
                                />
                                <span>{{ t('audioQuality.confirmIssue') }}</span>
                              </label>
                            }
                            <details class="text-xs leading-5 text-[var(--color-on-surface-muted)]">
                              <summary class="w-fit cursor-pointer rounded-sm">
                                {{ t('audioQuality.technicalDetails') }}
                              </summary>
                              <p class="mt-2 break-words font-mono [overflow-wrap:anywhere]">
                                {{ issue.raw.code }} · {{ issue.raw.detail }}
                              </p>
                            </details>
                          </li>
                        }
                      </ul>
                    </div>
                  </details>
                </li>
              }
            </ul>
          </div>
        }
      </ng-template>
    </section>
  `,
})
export class AdminAudioQuality {
  readonly module = input.required<'dictation' | 'shadowing'>();
  readonly id = input.required<number>();
  readonly editable = input(false);
  readonly blocked = input(false);
  readonly sentenceActionsBlocked = input(true);
  readonly draftSentences = input<readonly ReviewSentence[]>([]);
  readonly version = input<number | null>(null);
  readonly mediaUrl = input<string | null>(null);
  readonly contentRevision = input<string | null>(null);
  readonly sentences = input<readonly ReviewSentence[]>([]);
  readonly editSentence = output<number>();
  readonly applySentenceTiming = output<SentenceTimingProposal>();
  readonly sentenceProposal = signal<SentenceTimingProposal | null>(null);
  readonly proposingSentence = signal<number | null>(null);
  readonly sentenceError = signal<number | null>(null);
  readonly sentenceErrorKey = signal('audioQuality.sentencePreviewError');
  readonly supportsSentencePreview = computed(
    () => !this.sentences().some((row) => this.hasSeparateAudio(row)),
  );
  readonly playbackStarted = output<void>();
  readonly playing = signal(false);
  readonly playback = signal<PlaybackState | null>(null);
  readonly playbackTarget = signal<ReviewSentence | null>(null);
  readonly editingSentence = signal<number | null>(null);
  readonly filters = ['all', 'fix', 'listen'] as const;
  readonly filter = signal<'all' | 'fix' | 'listen'>('all');
  readonly state = signal<ReviewState | null>(null);
  readonly checked = signal<number[]>([]);
  readonly note = signal('');
  readonly noteTouched = signal(false);
  readonly legacyServer = signal(false);
  private readonly reload = signal(0);
  readonly canApprove = computed(
    () =>
      !!this.state()?.reviewable &&
      !this.state()?.approval &&
      !this.approvalConflict() &&
      this.editable() &&
      !this.blocked() &&
      !this.busy() &&
      !this.loading() &&
      this.checked().length === this.savedIssues().length &&
      this.note().trim().length >= 10 &&
      this.note().trim().length <= 1000,
  );
  private readonly reportSentences = signal<readonly ReviewSentence[]>([]);
  readonly savedIssues = computed(() =>
    this.presentIssues(this.report()?.issues ?? [], this.reportSentences()),
  );
  readonly proposedIssues = computed(() =>
    this.presentIssues(this.proposal()?.quality.issues ?? [], this.proposal()?.sentences ?? []),
  );
  readonly savedGroups = computed(() => this.groupIssues(this.savedIssues()));
  readonly proposedGroups = computed(() => this.groupIssues(this.proposedIssues()));
  readonly savedSentenceCount = computed(
    () => this.savedGroups().filter((group) => group.sentence !== null).length,
  );
  readonly visibleGroups = computed(() =>
    this.savedGroups().filter(
      (group) =>
        this.filter() === 'all' ||
        (this.filter() === 'fix' ? group.requiresFix : !group.requiresFix),
    ),
  );
  private readonly http = inject(HttpClient);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  readonly approvalConflict = signal(false);
  private readonly destroy = inject(DestroyRef);
  private readonly auth = inject(AuthService);
  private readonly tokenStorage = inject(TokenStorageService, { optional: true });
  private readonly userService = inject(UserService, { optional: true });
  readonly report = signal<QualityReport | null>(null);
  readonly proposal = signal<Preview | null>(null);
  readonly busy = signal(false);
  readonly error = signal(false);
  readonly errorKey = signal('audioQuality.error');
  readonly loading = signal(false);
  private audio: HTMLAudioElement | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  private revision = 0;
  constructor() {
    effect(() => {
      this.module();
      this.id();
      this.version();
      this.mediaUrl();
      this.contentRevision();
      this.auth.authRevision();
      // Never carry a retained report across a different saved identity or auth session.
      this.report.set(null);
      this.state.set(null);
      this.reportSentences.set([]);
      this.editingSentence.set(null);
    });
    effect((onCleanup) => {
      const base = this.endpoint();
      this.auth.authRevision();
      this.version();
      this.mediaUrl();
      this.contentRevision();
      this.reload();
      const blocked = this.blocked();
      const revision = ++this.revision;
      // Preserve the last saved report, but invalidate in-flight operations while editing.
      if (blocked) {
        this.loading.set(false);
        this.busy.set(false);
        this.stop();
        return;
      }
      const savedSentences = untracked(() => this.sentences().map((row) => ({ ...row })));
      this.reportSentences.set(savedSentences);
      this.report.set(null);
      this.state.set(null);
      this.checked.set([]);
      this.note.set('');
      this.noteTouched.set(false);
      this.legacyServer.set(false);
      this.proposal.set(null);
      this.sentenceProposal.set(null);
      this.proposingSentence.set(null);
      this.sentenceError.set(null);
      this.playbackTarget.set(null);
      this.filter.set('all');
      this.error.set(false);
      this.busy.set(false);
      this.stop();
      this.loading.set(true);
      const request = this.fetchState(base)
        .pipe(takeUntilDestroyed(this.destroy))
        .subscribe({
          next: (state) => {
            if (revision === this.revision) {
              this.applyState(state);
              this.loading.set(false);
            }
          },
          error: (error) => {
            if (revision === this.revision) {
              this.showError(error);
              this.loading.set(false);
            }
          },
        });
      onCleanup(() => {
        request.unsubscribe();
        ++this.revision;
        this.stop();
      });
    });
    effect(() => {
      if (this.blocked()) {
        this.stop();
        this.proposal.set(null);
        this.sentenceProposal.set(null);
        this.checked.set([]);
        this.note.set('');
      }
    });
    effect(() => {
      if (this.sentenceActionsBlocked()) {
        this.stop();
        this.sentenceProposal.set(null);
      }
    });
    this.destroy.onDestroy(() => this.stop());
  }
  private endpoint(): string {
    return (
      API_CONFIG.baseUrl +
      (this.module() === 'dictation' ? '/admin/dictation-lessons/' : '/shadowing/admin/lessons/') +
      this.id() +
      '/audio-quality'
    );
  }
  preview(): void {
    if (this.busy() || this.loading() || this.blocked()) return;
    const revision = this.revision;
    this.busy.set(true);
    this.error.set(false);
    this.stop();
    this.http
      .post<ApiResponse<Preview>>(this.endpoint() + '/preview', {})
      .pipe(timeout(180000), takeUntilDestroyed(this.destroy))
      .subscribe({
        next: (response) => {
          if (revision !== this.revision) return;
          this.proposal.set(response.data ?? null);
          this.busy.set(false);
        },
        error: (error) => {
          if (revision === this.revision) {
            this.showError(error);
            this.busy.set(false);
          }
        },
      });
  }
  previewSentence(number: number): void {
    if (!this.canPreviewSentence(number)) return;
    const row = this.orderedSentences()[number - 1];
    if (!row || !this.validTiming(row)) return;
    const revision = this.revision;
    this.stop();
    this.busy.set(true);
    this.proposingSentence.set(number);
    this.sentenceProposal.set(null);
    this.sentenceError.set(null);
    this.http
      .post<ApiResponse<SentenceTimingProposal>>(
        this.endpoint() + '/sentences/' + number + '/preview',
        {
          expectedVersion: this.version(),
          expectedRevision: this.state()?.contentRevision ?? this.contentRevision(),
        },
      )
      .pipe(timeout(180000), takeUntilDestroyed(this.destroy))
      .subscribe({
        next: (response) => {
          if (revision !== this.revision) return;
          const result = response.data;
          if (
            result?.original &&
            result.proposed &&
            Array.isArray(result.issues) &&
            result.sentence === number &&
            this.sameSentence(row, result.original) &&
            result.proposed.transcript === row.transcript &&
            this.validTiming(result.proposed)
          ) {
            this.sentenceProposal.set(result);
          } else {
            this.sentenceError.set(number);
            this.sentenceErrorKey.set('audioQuality.conflict');
          }
          this.busy.set(false);
          this.proposingSentence.set(null);
        },
        error: (error) => {
          if (revision !== this.revision) return;
          this.sentenceError.set(number);
          this.sentenceErrorKey.set(
            error.status === 409
              ? 'audioQuality.sentencePreviewConflict'
              : 'audioQuality.sentencePreviewError',
          );
          this.busy.set(false);
          this.proposingSentence.set(null);
        },
      });
  }
  useSentenceProposal(value: SentenceTimingProposal): void {
    if (
      !this.canPreviewSentence(value.sentence) ||
      !this.editable() ||
      !value.applicable ||
      value.evidence?.decision === 'KEEP_CURRENT' ||
      this.sentenceProposal() !== value ||
      !this.fitsDraft(value) ||
      !this.sameSentence(this.orderedSentences()[value.sentence - 1], value.original)
    )
      return;
    this.stop();
    this.editingSentence.set(value.sentence);
    this.applySentenceTiming.emit(value);
  }
  dismissSentenceProposal(): void {
    const sentence = this.sentenceProposal()?.sentence;
    this.stop();
    this.sentenceProposal.set(null);
    if (sentence) this.returnToSentence(sentence);
  }
  canPreviewSentence(number: number): boolean {
    if (
      this.sentenceActionsBlocked() ||
      this.busy() ||
      this.loading() ||
      !this.supportsSentencePreview()
    )
      return false;
    const saved = this.orderedSentences();
    const draft = this.draftSentences();
    // Structural edits invalidate positional issue identities and persisted alignment fences.
    return (
      saved.length === draft.length &&
      saved.every(
        (row, i) =>
          row.id === draft[i]?.id &&
          row.transcript === draft[i]?.transcript &&
          (row.audioUrl ?? null) === (draft[i]?.audioUrl ?? null),
      ) &&
      saved[number - 1] !== undefined &&
      this.sameSentence(draft[number - 1], saved[number - 1]) &&
      this.validTiming(saved[number - 1])
    );
  }
  fitsDraft(value: SentenceTimingProposal): boolean {
    const rows = this.draftSentences();
    const index = value.sentence - 1;
    const before = rows[index - 1];
    const after = rows[index + 1];
    return (
      this.validTiming(value.proposed) &&
      (!before || (this.validTiming(before) && before.endTime <= value.proposed.startTime)) &&
      (!after || (this.validTiming(after) && value.proposed.endTime <= after.startTime))
    );
  }
  private orderedSentences(): ReviewSentence[] {
    return [...this.sentences()].sort(
      (a, b) =>
        (a.orderIndex ?? this.sentences().indexOf(a)) -
        (b.orderIndex ?? this.sentences().indexOf(b)),
    );
  }
  private sameSentence(a: ReviewSentence | undefined, b: ReviewSentence | undefined): boolean {
    return (
      a !== undefined &&
      b !== undefined &&
      a.startTime === b.startTime &&
      a.endTime === b.endTime &&
      a.transcript === b.transcript
    );
  }
  sentenceIssueMessage(issue: QualityIssue): string {
    return describeAudioIssue(issue).messageKey;
  }
  recheck(): void {
    if (this.busy() || this.loading() || this.blocked() || !this.editable()) return;
    const revision = this.revision;
    this.busy.set(true);
    this.error.set(false);
    this.stop();
    this.http
      .post<ApiResponse<QualityReport>>(this.endpoint() + '/recheck', {
        expectedVersion: this.version(),
      })
      .pipe(timeout(180000), takeUntilDestroyed(this.destroy))
      .subscribe({
        next: (response) => {
          if (revision !== this.revision) return;
          this.report.set(response.data ?? null);
          this.state.set(null);
          this.checked.set([]);
          this.note.set('');
          this.busy.set(false);
          this.refresh();
        },
        error: (error) => {
          if (revision === this.revision) {
            this.showError(error);
            this.busy.set(false);
          }
        },
      });
  }
  refresh(): void {
    if (!this.busy() && !this.loading() && !this.blocked())
      this.reload.update((value) => value + 1);
  }
  checkIssue(index: number, selected: boolean): void {
    if (this.busy() || this.blocked()) return;
    this.checked.update((values) =>
      selected ? [...new Set([...values, index])] : values.filter((value) => value !== index),
    );
  }
  private fetchState(base: string) {
    return this.http.get<ApiResponse<ReviewState>>(base + '/review').pipe(
      timeout(20000),
      map((response) => response.data ?? null),
      catchError((error) => {
        // Keep diagnostics readable while the review endpoint/schema is being deployed. Never infer approval.
        if (
          error.status !== 404 &&
          error.status !== 501 &&
          error.status !== 500 &&
          error.status !== 503
        )
          return throwError(() => error);
        this.legacyServer.set(true);
        return this.http.get<ApiResponse<QualityReport | null>>(base).pipe(
          timeout(20000),
          map((response) => {
            this.report.set(response.data ?? null);
            return null;
          }),
        );
      }),
    );
  }
  private applyState(state: ReviewState | null): void {
    this.approvalConflict.set(false);
    this.state.set(state);
    if (state) this.report.set(state.report);
  }
  approve(): void {
    if (!this.canApprove()) return;
    const state = this.state();
    const revision = this.revision;
    this.busy.set(true);
    this.error.set(false);
    this.stop();
    this.http
      .post<ApiResponse<ReviewState>>(this.endpoint() + '/approve', {
        reportToken: state?.reportToken,
        checkedIssues: this.checked(),
        note: this.note().trim(),
        expectedVersion: this.version(),
        expectedRevision: state?.contentRevision,
      })
      .pipe(timeout(30000), takeUntilDestroyed(this.destroy))
      .subscribe({
        next: (response) => {
          if (revision !== this.revision) return;
          this.applyState(response.data ?? null);
          this.checked.set([]);
          this.note.set('');
          this.busy.set(false);
          requestAnimationFrame(() => {
            if (revision === this.revision)
              this.host.nativeElement.querySelector<HTMLElement>('[data-review-success]')?.focus();
          });
        },
        error: (error) => {
          if (revision === this.revision) {
            this.errorKey.set(
              error.status === 409 ? 'audioQuality.conflict' : 'audioQuality.approveError',
            );
            this.approvalConflict.set(true);
            this.error.set(true);
            this.busy.set(false);
          }
        },
      });
  }
  private showError(error: { status?: number }): void {
    let key = 'audioQuality.error';
    if (error.status === 409) key = 'audioQuality.conflict';
    else if (error.status === 404 || error.status === 501) key = 'audioQuality.unavailable';
    this.errorKey.set(key);
    this.error.set(true);
  }
  play(row: ReviewSentence, withContext = false): void {
    if (this.sentenceActionsBlocked() || this.busy() || this.loading() || !this.validTiming(row))
      return;
    this.stop();
    this.playbackTarget.set(row);
    const raw = row.audioUrl || this.mediaUrl();
    // A separate sentence recording has no surrounding lesson context to borrow.
    withContext = withContext && !this.hasSeparateAudio(row);
    if (!raw) return;
    // Diagnostics must never send a signed/admin URL to an arbitrary third-party host.
    const path = raw.startsWith('/') ? raw : '/uploads/' + raw;
    if (!path.startsWith('/uploads/dictation/') && !path.startsWith('/shadowing/catalog-media/')) {
      this.errorKey.set('audioQuality.playbackError');
      this.error.set(true);
      return;
    }
    const src = API_CONFIG.baseUrl + path;
    this.error.set(false);
    this.errorKey.set('audioQuality.error');
    const audio = new Audio(src);
    this.audio = audio;
    this.playback.set({
      row,
      context: withContext,
      start: Math.max(0, row.startTime - (withContext ? 0.6 : 0)),
      end: row.endTime + (withContext ? 0.6 : 0),
    });
    this.playbackStarted.emit();
    audio.addEventListener(
      'loadedmetadata',
      () => {
        if (this.audio !== audio) return;
        const duration = Number.isFinite(audio.duration) ? audio.duration : Infinity;
        const start = Math.max(0, row.startTime - (withContext ? 0.6 : 0));
        const end = Math.min(duration, row.endTime + (withContext ? 0.6 : 0));
        if (start >= end) {
          this.errorKey.set('audioQuality.playbackError');
          this.error.set(true);
          this.stop();
          return;
        }
        this.playback.set({ row, context: withContext, start, end });
        try {
          audio.currentTime = start;
        } catch {
          this.errorKey.set('audioQuality.playbackError');
          this.error.set(true);
          this.stop();
          return;
        }
        audio
          .play()
          .then(() => {
            if (this.audio === audio) this.playing.set(true);
          })
          .catch(() => {
            if (this.audio === audio) {
              this.errorKey.set('audioQuality.playbackError');
              this.error.set(true);
              this.stop();
            }
          });
        this.timer = setInterval(() => {
          if (this.audio === audio && audio.currentTime >= end) this.stop();
        }, 20);
      },
      { once: true },
    );
    audio.addEventListener(
      'error',
      () => {
        if (this.audio === audio) {
          this.errorKey.set('audioQuality.playbackError');
          this.error.set(true);
          this.stop();
        }
      },
      { once: true },
    );
    audio.addEventListener(
      'pause',
      () => {
        if (this.audio === audio) this.stop();
      },
      { once: true },
    );
    audio.addEventListener(
      'ended',
      () => {
        if (this.audio === audio) this.stop();
      },
      { once: true },
    );
    audio.load();
  }
  stop(): void {
    if (this.timer !== null) clearInterval(this.timer);
    this.timer = null;
    const audio = this.audio;
    this.audio = null;
    audio?.pause();
    this.playing.set(false);
    this.playback.set(null);
  }
  hasSeparateAudio(row: ReviewSentence): boolean {
    return !!row.audioUrl && row.audioUrl !== this.mediaUrl();
  }
  validTiming(row: ReviewSentence): boolean {
    return (
      Number.isFinite(row.startTime) &&
      Number.isFinite(row.endTime) &&
      row.startTime >= 0 &&
      row.endTime > row.startTime
    );
  }
  openEditor(sentence: number): void {
    if (!this.editable() || this.sentenceActionsBlocked() || this.busy() || this.loading()) return;
    this.stop();
    this.editingSentence.set(sentence);
    this.editSentence.emit(sentence);
  }
  returnToSentence(sentence: number): void {
    this.stop();
    this.filter.set('all');
    const revision = this.revision;
    requestAnimationFrame(() => {
      if (revision !== this.revision || this.destroy.destroyed) return;
      const group = this.host.nativeElement.querySelector<HTMLDetailsElement>(
        '[data-quality-group="sentence-' + sentence + '"]',
      );
      const target =
        group ?? this.host.nativeElement.querySelector<HTMLElement>('[data-quality-heading]');
      if (!target) return;
      if (group) group.open = true;
      target.scrollIntoView({ block: 'start', behavior: 'instant' });
      (group?.querySelector<HTMLElement>('summary') ?? target).focus({ preventScroll: true });
    });
  }
  selectFilter(filter: 'all' | 'fix' | 'listen'): void {
    this.stop();
    this.filter.set(filter);
  }
  onGroupToggle(event: Event, group: ReviewGroup): void {
    const row = this.playback()?.row;
    if (
      !(event.target as HTMLDetailsElement).open &&
      (row === group.row ||
        (this.sentenceProposal()?.sentence === group.sentence &&
          row === this.sentenceProposal()?.proposed))
    )
      this.stop();
  }
  groupCount(filter: 'all' | 'fix' | 'listen'): number {
    return this.savedGroups().filter(
      (group) => filter === 'all' || (filter === 'fix' ? group.requiresFix : !group.requiresFix),
    ).length;
  }
  private groupIssues(issues: ReviewIssue[]): ReviewGroup[] {
    const groups = new Map<string, ReviewGroup>();
    for (const issue of issues) {
      const key = issue.sentence
        ? 'sentence-' + issue.sentence
        : issue.range
          ? 'range-' + issue.range.start + '-' + issue.range.end
          : 'lesson';
      let group = groups.get(key);
      if (!group) {
        group = {
          key,
          sentence: issue.sentence,
          range: issue.range,
          row: issue.row,
          issues: [],
          requiresFix: false,
          parts: [],
        };
        groups.set(key, group);
      }
      group.issues.push(issue);
      group.requiresFix ||= issue.requiresFix;
    }
    for (const group of groups.values()) {
      group.issues.sort(
        (a, b) => Number(b.requiresFix) - Number(a.requiresFix) || a.index - b.index,
      );
      group.parts = this.transcriptParts(group.row?.transcript ?? '', group.issues);
    }
    return [...groups.values()].sort(
      (a, b) =>
        Number(b.requiresFix) - Number(a.requiresFix) ||
        (a.sentence ?? a.range?.start ?? 0) - (b.sentence ?? b.range?.start ?? 0),
    );
  }
  private transcriptParts(text: string, issues: ReviewIssue[]): ReviewGroup['parts'] {
    // Literal matching only: no HTML injection or dynamic regular expressions from transcripts.
    const flagged = new Uint8Array(text.length);
    const lower = text.toLowerCase();
    for (const issue of issues) {
      const expression = issue.expression.trim().toLowerCase();
      if (!expression) continue;
      let from = 0;
      while (from < lower.length) {
        const start = lower.indexOf(expression, from);
        if (start < 0) break;
        const end = start + expression.length;
        const isWord = (character: string) => /[\p{L}\p{N}]/u.test(character);
        if (
          (start === 0 || !isWord(lower[start - 1])) &&
          (end === lower.length || !isWord(lower[end]))
        )
          flagged.fill(1, start, end);
        from = end;
      }
    }
    const parts: ReviewGroup['parts'] = [];
    let start = 0;
    for (let i = 1; i <= text.length; i++) {
      if (i === text.length || flagged[i] !== flagged[start]) {
        parts.push({ text: text.slice(start, i), flagged: !!flagged[start] });
        start = i;
      }
    }
    return parts;
  }
  private presentIssues(issues: QualityIssue[], rows: readonly ReviewSentence[]): ReviewIssue[] {
    const ordered = [...rows].sort(
      (a, b) => (a.orderIndex ?? rows.indexOf(a)) - (b.orderIndex ?? rows.indexOf(b)),
    );
    return issues.map((raw, index) => {
      const presentation = describeAudioIssue(raw);
      return {
        index,
        requiresFix: !isListeningReviewIssue(raw),
        raw,
        ...presentation,
        row: presentation.sentence ? (ordered[presentation.sentence - 1] ?? null) : null,
      };
    });
  }
  issueLabel(code: string, t: (key: string) => string): string {
    let key = 'timingIssue';
    if (code === 'ACTIVE_AUDIO_AT_END' || code === 'ACTIVE_AUDIO_AT_START') key = 'boundaryIssue';
    else if (code === 'UNSUPPORTED_EXPRESSION') key = 'expressionIssue';
    else if (code === 'ALIGNMENT_REVIEW') key = 'alignmentIssue';
    return t('audioQuality.' + key);
  }

  reviewerDisplayName(reviewer: string | null | undefined): string {
    if (!reviewer) return '';
    const cached = this.userService?.getCachedMe();
    if (
      cached &&
      (reviewer === cached.id || reviewer === cached.email || reviewer === cached.userName)
    ) {
      return cached.userName || cached.email || reviewer;
    }
    const payload = this.tokenStorage?.getDecodedPayload();
    if (payload) {
      const currentUserId = payload['userId'] as string | undefined;
      const currentSub = payload['sub'] as string | undefined;
      if (currentUserId && reviewer === currentUserId && currentSub) {
        return currentSub;
      }
    }
    return reviewer;
  }
}
