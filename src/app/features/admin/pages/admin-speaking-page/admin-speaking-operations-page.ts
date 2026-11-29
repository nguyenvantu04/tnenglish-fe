import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  HostListener,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { HttpClient } from '@angular/common/http';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { NgSelectComponent, NgOptionComponent } from '@ng-select/ng-select';
import { DropdownDefaultsDirective } from '../../../../shared/directives/dropdown-defaults';
import { StrokeIcon } from '../../../../shared/components/stroke-icon/stroke-icon';
import { ToastService } from '../../../../shared/services/toast.service';
import { API_CONFIG } from '../../../../core/config/api.config';
import { AdminAiSummary } from '../../components/admin-ai-summary/admin-ai-summary';
import { AdminSettingsDraftGuard } from '../../components/admin-ai-summary/admin-settings-draft-guard';
import { AdminConfirmDialogComponent } from '../../components/admin-confirm-dialog/admin-confirm-dialog';

interface Count {
  status: string;
  total: number;
}
interface Usage {
  purpose: string;
  stage: string;
  provider: string;
  model_name: string;
  unit_type: string;
  calls: number;
  failures: number;
  inputUnits: number;
  outputUnits: number;
}
interface Statistics {
  windowDays: number;
  sessions: Count[];
  sandboxSessions?: Count[];
  reports: Count[];
  catalog: Count[];
  latency?: Array<{ purpose: string; stage: string; p50Ms: number; p95Ms: number }>;
  usage?: Usage[];
  objectiveRates?: Array<{
    scenarioId: string | null;
    scenarioVersion: number;
    scenarioTitle?: string | null;
    objectiveId: string;
    objectiveTitle?: string | null;
    achievedSessions: number;
    evaluatedSessions: number;
  }>;
}

@Component({
  selector: 'app-admin-speaking-operations-page',
  standalone: true,
  imports: [
    TranslocoDirective,
    FormsModule,
    NgSelectComponent,
    NgOptionComponent,
    DropdownDefaultsDirective,
    StrokeIcon,
    AdminAiSummary,
    AdminConfirmDialogComponent,
  ],
  providers: [AdminSettingsDraftGuard],
  styleUrls: ['../../styles/admin-shells.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="w-full min-w-0 space-y-4 text-[var(--color-on-surface)]" *transloco="let t">
      <!-- Page Header -->
      <header class="flex flex-wrap items-center justify-between gap-3">
        <div class="max-w-3xl">
          <h1 class="font-display text-2xl font-bold tracking-tight">
            {{ t('adminSpeaking.' + view) }}
          </h1>
          <p class="mt-1 text-sm leading-5 text-[var(--color-on-surface-muted)]">
            {{
              t(view === 'settings' ? 'adminSpeaking.runtimeHelp' : 'adminSpeaking.statisticsHelp')
            }}
          </p>
        </div>
        <button
          type="button"
          [disabled]="loading()"
          (click)="load()"
          class="inline-flex min-h-10 items-center gap-2 rounded-xl border border-[var(--color-outline)] bg-[var(--color-surface-bright)] px-4 py-2 text-sm font-semibold text-[var(--color-on-surface)] hover:bg-[var(--color-surface-muted)] disabled:opacity-50"
        >
          <app-stroke-icon name="refresh" iconClass="h-4 w-4 text-[var(--color-brand-600)]" />
          <span>{{ t('admin.dictation.refresh') }}</span>
        </button>
      </header>

      @if (error()) {
        <div class="banner-error flex items-center gap-2" role="alert">
          <app-stroke-icon name="alert-circle" iconClass="h-4 w-4 shrink-0" />
          <span>{{ t('adminSpeaking.errors.load') }}</span>
        </div>
      }

      @if (view === 'settings') {
        @if (Object.keys(operations()).length) {
          <app-admin-ai-summary
            [rows]="[
              {
                task: 'speaking.realtime',
                source: source('realtimeProviderSource'),
                configured: operations()['realtimeApiKeyConfigured'] === true,
                model: source('realtimeModel'),
                connectionId: runtimeVersion('realtimeConnectionId'),
              },
              {
                task: 'speaking.text',
                source: source('textProviderSource'),
                configured: operations()['turnBasedConfigured'] === true,
                model: source('textModel'),
                connectionId: runtimeVersion('textConnectionId'),
              },
            ]"
            [refreshKey]="operations()"
          />
        }
        @if (operations()['configurationEditable']) {
          <div class="space-y-4">
            <!-- Unified Operational Toggles & Limits Card -->
            <section
              class="admin-surface-card p-5 shadow-[var(--shadow-admin-surface)]"
              aria-labelledby="ops-general-heading"
            >
              <div
                class="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-[var(--hairline)] pb-3.5"
              >
                <h2 id="ops-general-heading" class="font-display text-base font-bold sm:text-lg">
                  {{ t('adminSpeaking.generalCardTitle') }}
                </h2>
              </div>

              <div class="grid gap-4 sm:grid-cols-2">
                <div class="space-y-2">
                  <p
                    class="text-xs font-semibold uppercase tracking-wider text-[var(--color-on-surface-muted)]"
                  >
                    {{ t('adminSpeaking.coreFlagsTitle') }}
                  </p>
                  @for (field of coreToggles; track field) {
                    <label
                      class="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-[var(--hairline)] bg-[var(--color-surface)] px-3.5 py-2.5 text-sm transition-colors hover:border-[var(--color-brand-300)]"
                    >
                      <span class="font-medium leading-5">{{
                        t('adminSpeaking.operations.' + field)
                      }}</span>
                      <span class="relative inline-flex shrink-0 items-center">
                        <input
                          type="checkbox"
                          role="switch"
                          class="peer sr-only"
                          [name]="field"
                          [disabled]="loading()"
                          [(ngModel)]="draft[field]"
                        />
                        <span
                          class="h-5 w-9 rounded-full bg-[var(--hairline-strong)] transition-colors peer-checked:bg-[var(--color-brand-500)] peer-focus-visible:ring-2 peer-focus-visible:ring-[var(--color-brand-500)] peer-focus-visible:ring-offset-2 peer-disabled:opacity-50"
                        ></span>
                        <span
                          class="pointer-events-none absolute left-0.5 top-0.5 h-4 w-4 rounded-full bg-[var(--color-surface-bright)] shadow-sm transition-transform peer-checked:translate-x-4"
                        ></span>
                      </span>
                    </label>
                  }
                </div>

                <div class="space-y-2">
                  <p
                    class="text-xs font-semibold uppercase tracking-wider text-[var(--color-on-surface-muted)]"
                  >
                    {{ t('adminSpeaking.expansionFlagsTitle') }}
                  </p>
                  @for (field of expansionToggles; track field) {
                    <label
                      class="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-[var(--hairline)] bg-[var(--color-surface)] px-3.5 py-2.5 text-sm transition-colors hover:border-[var(--color-brand-300)]"
                    >
                      <span class="font-medium leading-5">{{
                        t('adminSpeaking.operations.' + field)
                      }}</span>
                      <span class="relative inline-flex shrink-0 items-center">
                        <input
                          type="checkbox"
                          role="switch"
                          class="peer sr-only"
                          [name]="field"
                          [disabled]="loading()"
                          [(ngModel)]="draft[field]"
                        />
                        <span
                          class="h-5 w-9 rounded-full bg-[var(--hairline-strong)] transition-colors peer-checked:bg-[var(--color-brand-500)] peer-focus-visible:ring-2 peer-focus-visible:ring-[var(--color-brand-500)] peer-focus-visible:ring-offset-2 peer-disabled:opacity-50"
                        ></span>
                        <span
                          class="pointer-events-none absolute left-0.5 top-0.5 h-4 w-4 rounded-full bg-[var(--color-surface-bright)] shadow-sm transition-transform peer-checked:translate-x-4"
                        ></span>
                      </span>
                    </label>
                  }
                </div>
              </div>

              <div
                class="mt-4 grid gap-4 border-t border-dashed border-[var(--hairline-strong)] pt-4 sm:grid-cols-3"
              >
                <label class="text-sm" for="ops-quota">
                  <span class="mb-1.5 block font-semibold">{{
                    t('adminSpeaking.operations.dailyQuotaSeconds')
                  }}</span>
                  <input
                    id="ops-quota"
                    [placeholder]="t('inputHints.quotaSeconds')"
                    class="field-control w-full tabular-nums"
                    type="number"
                    name="quota"
                    min="60"
                    max="14400"
                    required
                    [disabled]="loading()"
                    [(ngModel)]="quota"
                  />
                  <span
                    class="mt-1 block text-xs text-[var(--color-on-surface-muted)] tabular-nums"
                  >
                    {{ t('adminSpeaking.quotaMinutesPreview', { minutes: quotaMinutes() }) }}
                  </span>
                </label>

                <label class="text-sm" for="ops-retention">
                  <span class="mb-1.5 block font-semibold">{{
                    t('adminSpeaking.operations.retentionDays')
                  }}</span>
                  <input
                    id="ops-retention"
                    [placeholder]="t('inputHints.retentionDays')"
                    class="field-control w-full tabular-nums"
                    type="number"
                    name="retention"
                    min="1"
                    max="365"
                    required
                    [disabled]="loading()"
                    [(ngModel)]="retention"
                  />
                </label>

                <div class="text-sm">
                  <label for="ops-voice" class="mb-1.5 block font-semibold">{{
                    t('speaking.voice')
                  }}</label>
                  <ng-select
                    labelForId="ops-voice"
                    appDropdownDefaults
                    [clearable]="false"
                    [disabled]="loading() || !!operations()['voicesManaged']"
                    name="voice"
                    [(ngModel)]="voice"
                  >
                    @for (name of voices(); track name) {
                      <ng-option [value]="name">{{ name }}</ng-option>
                    }
                  </ng-select>
                  @if(operations()['voicesManaged']) { <p class="mt-2 text-xs text-[var(--color-on-surface-muted)]">{{ t('adminVoices.managedElsewhere') }}</p> }
                </div>
              </div>
              <div class="tn-save-actions static z-auto flex justify-end">
                <button
                  class="btn-primary text-sm"
                  type="button"
                  (click)="saveGeneral()"
                  [disabled]="loading()"
                >
                  {{ t('adminSpeaking.saveGeneralSettings') }}
                </button>
              </div>
            </section>
          </div>
        }

        <!-- Collapsible Technical Readiness & Version Metadata -->
        <details
          class="admin-surface-card group px-5 py-3.5 shadow-[var(--shadow-admin-surface)]"
          [open]="operations()['configurationEditable'] === false"
        >
          <summary
            class="flex cursor-pointer list-none items-center justify-between gap-3 text-sm font-semibold text-[var(--color-on-surface)]"
          >
            <span>{{ t('adminSpeaking.systemReadinessTitle') }}</span>
            <span
              class="inline-flex items-center gap-1 text-xs font-medium text-[var(--color-on-surface-muted)]"
            >
              <span>{{ t('adminSpeaking.technicalDetailsToggle') }}</span>
              <app-stroke-icon
                name="chevron-down"
                iconClass="h-4 w-4 transition-transform group-open:rotate-180"
              />
            </span>
          </summary>
          <dl
            class="mt-3.5 grid gap-2.5 border-t border-[var(--hairline)] pt-3.5 sm:grid-cols-2 lg:grid-cols-3"
          >
            @for (field of fields; track field) {
              <div
                class="rounded-xl border border-[var(--hairline)] bg-[var(--color-surface)] px-3.5 py-2.5"
              >
                <dt class="text-xs font-medium text-[var(--color-on-surface-muted)]">
                  {{ t('adminSpeaking.operations.' + field) }}
                </dt>
                <dd class="mt-1 break-words text-sm font-semibold tabular-nums">
                  @if (isBoolField(field)) {
                    <span
                      class="inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold"
                      [class.bg-[var(--color-success-50)]]="operations()[field] === true"
                      [class.text-[var(--color-success-700)]]="operations()[field] === true"
                      [class.bg-[var(--color-surface-muted)]]="operations()[field] !== true"
                      [class.text-[var(--color-on-surface-muted)]]="operations()[field] !== true"
                    >
                      {{ display(field, t('adminSpeaking.enabled'), t('adminSpeaking.disabled')) }}
                    </span>
                  } @else {
                    {{ display(field, t('adminSpeaking.enabled'), t('adminSpeaking.disabled')) }}
                  }
                </dd>
              </div>
            }
          </dl>
        </details>
      } @else {
        <!-- ==================== ADMIN STATISTICS VIEW ==================== -->
        <form
          class="admin-surface-card grid items-end gap-4 p-5 shadow-[var(--shadow-admin-surface)] sm:grid-cols-2 lg:grid-cols-4"
          (ngSubmit)="load()"
        >
          <label class="text-sm" for="stats-from">
            <span class="mb-1.5 block text-xs font-semibold">{{ t('speaking.fromDate') }}</span>
            <input
              id="stats-from"
              class="field-control min-h-10 w-full py-2 text-sm tabular-nums"
              type="date"
              name="from"
              [(ngModel)]="from"
            />
          </label>
          <label class="text-sm" for="stats-to">
            <span class="mb-1.5 block text-xs font-semibold">{{ t('speaking.toDate') }}</span>
            <input
              id="stats-to"
              class="field-control min-h-10 w-full py-2 text-sm tabular-nums"
              type="date"
              name="to"
              [(ngModel)]="to"
            />
          </label>
          <div class="text-sm">
            <label for="stats-lesson" class="mb-1.5 block text-xs font-semibold">{{
              t('adminSpeaking.lessons')
            }}</label>
            <ng-select
              labelForId="stats-lesson"
              appDropdownDefaults
              name="lesson"
              [(ngModel)]="scenarioId"
              [placeholder]="t('adminSpeaking.allLessons')"
            >
              @for (lesson of lessons(); track lesson.id) {
                <ng-option [value]="lesson.id">{{ lesson.title }}</ng-option>
              }
            </ng-select>
          </div>
          <div class="text-sm">
            <label for="stats-mode" class="mb-1.5 block text-xs font-semibold">{{
              t('speaking.historyModeFilter')
            }}</label>
            <ng-select
              labelForId="stats-mode"
              appDropdownDefaults
              name="mode"
              [(ngModel)]="mode"
              [placeholder]="t('speaking.allModes')"
            >
              <ng-option value="REALTIME">{{ t('speaking.modeBadgeRealtime') }}</ng-option>
              <ng-option value="TURN_BASED">{{ t('speaking.modeBadgeTurnBased') }}</ng-option>
            </ng-select>
          </div>
          <div class="text-sm">
            <label for="stats-kind" class="mb-1.5 block text-xs font-semibold">{{
              t('adminSpeaking.lessonMode')
            }}</label>
            <ng-select
              labelForId="stats-kind"
              appDropdownDefaults
              name="kind"
              [(ngModel)]="lessonMode"
              [placeholder]="t('adminSpeaking.allLessonModes')"
            >
              <ng-option value="ROLEPLAY">{{ t('speaking.roleplayTitle') }}</ng-option>
              <ng-option value="TOPIC">{{ t('speaking.topicTitle') }}</ng-option>
              <ng-option value="FREE_TALK">{{ t('speaking.freeTalkTitle') }}</ng-option>
            </ng-select>
          </div>
          <div class="text-sm">
            <label for="stats-purpose" class="mb-1.5 block text-xs font-semibold">{{
              t('adminSpeaking.purposeFilter')
            }}</label>
            <ng-select
              labelForId="stats-purpose"
              appDropdownDefaults
              name="purpose"
              [(ngModel)]="purpose"
              [placeholder]="t('adminSpeaking.allPurposes')"
            >
              <ng-option value="LEARNER">{{
                t('adminSpeaking.statisticsGroups.sessions')
              }}</ng-option>
              <ng-option value="ADMIN_TEST">{{
                t('adminSpeaking.statisticsGroups.sandboxSessions')
              }}</ng-option>
            </ng-select>
          </div>
          <label class="text-sm" for="stats-version">
            <span class="mb-1.5 block text-xs font-semibold">{{
              t('adminSpeaking.versionFilter')
            }}</span>
            <input
              id="stats-version"
              [placeholder]="t('inputHints.allVersions')"
              class="field-control min-h-10 w-full py-2 text-sm tabular-nums"
              type="number"
              name="version"
              min="0"
              step="1"
              [(ngModel)]="scenarioVersion"
            />
          </label>
          <div>
            <button
              class="btn-primary min-h-10 w-full text-sm sm:w-auto"
              type="submit"
              [disabled]="loading()"
            >
              {{ t('speaking.applyFilters') }}
            </button>
          </div>
        </form>

        @if (statistics(); as stats) {
          <!-- 4 Summary KPI Cards -->
          <div class="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            @for (group of groups; track group) {
              <section class="admin-surface-card p-5 shadow-[var(--shadow-admin-surface)]">
                <p
                  class="text-xs font-semibold uppercase tracking-wider text-[var(--color-on-surface-muted)]"
                >
                  {{ t('adminSpeaking.statisticsGroups.' + group) }}
                </p>
                <p
                  class="mt-2 font-display text-2xl font-bold text-[var(--color-brand-600)] tabular-nums"
                >
                  {{ groupTotal(stats[group]) }}
                </p>
                <dl class="mt-3 space-y-1.5 border-t border-[var(--hairline)] pt-3">
                  @for (row of stats[group] ?? []; track row.status) {
                    <div class="flex justify-between gap-2 text-xs">
                      <dt class="text-[var(--color-on-surface-muted)]">
                        {{ statusText(row.status) }}
                      </dt>
                      <dd class="font-semibold tabular-nums">{{ row.total }}</dd>
                    </div>
                  } @empty {
                    <p class="text-xs text-[var(--color-on-surface-muted)]">
                      {{ t('adminSpeaking.emptyStatistics') }}
                    </p>
                  }
                </dl>
              </section>
            }
          </div>

          <!-- Provider Usage Card -->
          <section class="admin-surface-card space-y-3 p-6 shadow-[var(--shadow-admin-surface)]">
            <h2 class="font-display text-lg font-semibold">{{ t('adminSpeaking.usageTitle') }}</h2>
            @if ((stats.usage ?? []).length) {
              <div class="divide-y divide-[var(--hairline)]">
                @for (row of stats.usage ?? []; track $index) {
                  <div
                    class="flex flex-wrap items-center justify-between gap-3 py-3 text-sm tabular-nums first:pt-0 last:pb-0"
                  >
                    <div>
                      <span
                        class="rounded-md bg-[var(--color-brand-50)] px-2 py-0.5 text-2xs font-bold text-[var(--color-brand-700)]"
                        >{{ stageText(row.stage) }}</span
                      >
                      <span class="ml-2 font-medium">{{ row.provider }}/{{ row.model_name }}</span>
                      <span class="ml-2 text-xs text-[var(--color-on-surface-muted)]"
                        >({{ purposeText(row.purpose) }})</span
                      >
                    </div>
                    <div class="text-xs text-[var(--color-on-surface-muted)]">
                      <strong class="text-[var(--color-on-surface)]">{{ row.calls }}</strong>
                      {{ t('adminSpeaking.calls') }} ·
                      <strong class="text-[var(--color-danger-600)]">{{ row.failures }}</strong>
                      {{ t('adminSpeaking.failures') }} · {{ row.inputUnits }}/{{ row.outputUnits }}
                      {{ unitText(row.unit_type) }}
                    </div>
                  </div>
                }
              </div>
            } @else {
              <p class="text-sm text-[var(--color-on-surface-muted)]">
                {{ t('adminSpeaking.emptyStatistics') }}
              </p>
            }
          </section>

          <div class="grid gap-6 lg:grid-cols-2">
            <!-- Stage Latency Card -->
            <section class="admin-surface-card space-y-3 p-6 shadow-[var(--shadow-admin-surface)]">
              <h2 class="font-display text-lg font-semibold">
                {{ t('adminSpeaking.latencyTitle') }}
              </h2>
              @for (row of stats.latency ?? []; track $index) {
                <div
                  class="flex items-center justify-between gap-3 rounded-xl border border-[var(--hairline)] bg-[var(--color-surface)] px-4 py-2.5 text-sm tabular-nums"
                >
                  <span class="font-medium"
                    >{{ purposeText(row.purpose) }} · {{ stageText(row.stage) }}</span
                  >
                  <span class="text-xs text-[var(--color-on-surface-muted)]"
                    >p50 {{ row.p50Ms }} ms / p95 {{ row.p95Ms }} ms</span
                  >
                </div>
              } @empty {
                <p class="text-sm text-[var(--color-on-surface-muted)]">
                  {{ t('adminSpeaking.emptyStatistics') }}
                </p>
              }
            </section>

            <!-- Labels are pinned to the evaluated lesson version, not the current editable draft. -->
            <section
              class="admin-surface-card min-w-0 space-y-4 p-4 shadow-[var(--shadow-admin-surface)] sm:p-6"
              aria-labelledby="objective-rates-title"
            >
              <div class="space-y-2">
                <h2 id="objective-rates-title" class="font-display text-lg font-semibold">
                  {{ t('adminSpeaking.objectiveRatesTitle') }}
                </h2>
                <p class="text-xs leading-5 text-[var(--color-on-surface-muted)]">
                  {{ t('adminSpeaking.objectiveRatesHelp') }}
                </p>
              </div>
              @for (row of stats.objectiveRates ?? []; track $index) {
                @let objectiveTitle =
                  row.objectiveTitle?.trim() || t('adminSpeaking.objectiveTitleUnavailable');
                @let rateText =
                  row.evaluatedSessions
                    ? t('adminSpeaking.objectiveSessionRatio', {
                        achieved: row.achievedSessions,
                        evaluated: row.evaluatedSessions,
                      })
                    : t('adminSpeaking.objectiveNotEvaluated');
                <article
                  class="min-w-0 space-y-3 rounded-xl border border-[var(--hairline)] bg-[var(--color-surface)] p-4 text-sm"
                >
                  <div class="space-y-1">
                    <p class="break-words text-xs leading-5 text-[var(--color-on-surface-muted)]">
                      {{ row.scenarioTitle?.trim() || t('adminSpeaking.lessonTitleUnavailable') }}
                      <span class="whitespace-nowrap"
                        >·
                        {{
                          t('adminSpeaking.objectiveVersion', { version: row.scenarioVersion })
                        }}</span
                      >
                    </p>
                    <h3 class="break-words font-semibold leading-6">{{ objectiveTitle }}</h3>
                    <p
                      class="text-xs font-medium leading-5 text-[var(--color-brand-600)] tabular-nums"
                    >
                      {{ rateText }}
                    </p>
                  </div>
                  @if (row.evaluatedSessions) {
                    <div
                      class="h-1.5 overflow-hidden rounded-full bg-[var(--color-surface-muted)]"
                      role="progressbar"
                      [attr.aria-label]="objectiveTitle"
                      aria-valuemin="0"
                      [attr.aria-valuemax]="row.evaluatedSessions"
                      [attr.aria-valuenow]="row.achievedSessions"
                      [attr.aria-valuetext]="rateText"
                    >
                      <div
                        class="h-full rounded-full bg-[var(--color-brand-500)]"
                        [style.width.%]="(row.achievedSessions / row.evaluatedSessions) * 100"
                      ></div>
                    </div>
                  }
                  <details class="text-xs text-[var(--color-on-surface-muted)]">
                    <summary
                      class="w-fit cursor-pointer rounded-lg py-1 font-medium hover:text-[var(--color-brand-600)]"
                      [attr.aria-label]="
                        t('adminSpeaking.objectiveTechnicalDetailsFor', {
                          objective: objectiveTitle,
                        })
                      "
                    >
                      {{ t('adminSpeaking.objectiveTechnicalDetails') }}
                    </summary>
                    <dl class="mt-2 space-y-2 leading-5">
                      <div>
                        <dt>{{ t('adminSpeaking.objectiveScenarioId') }}</dt>
                        <dd class="break-all font-mono text-[var(--color-on-surface)]">
                          {{ row.scenarioId || '—' }}
                        </dd>
                      </div>
                      <div>
                        <dt>{{ t('adminSpeaking.objectiveCode') }}</dt>
                        <dd class="break-all font-mono text-[var(--color-on-surface)]">
                          {{ row.objectiveId }}
                        </dd>
                      </div>
                    </dl>
                  </details>
                </article>
              } @empty {
                <p class="text-sm text-[var(--color-on-surface-muted)]">
                  {{ t('adminSpeaking.emptyStatistics') }}
                </p>
              }
            </section>
          </div>
        }

        <p class="text-xs leading-5 text-[var(--color-on-surface-muted)]">
          {{ t('adminSpeaking.usageLimit') }}
        </p>
      }
      @if (leaveGuard.pending()) {
        <app-admin-confirm-dialog
          [title]="t('adminAi.leaveTitle')"
          [message]="t('adminAi.leaveConfirm')"
          [confirmLabel]="t('adminAi.discard')"
          (confirmed)="leaveGuard.finish(true)"
          (cancelled)="leaveGuard.finish(false)"
        />
      }
    </section>
  `,
})
export class AdminSpeakingOperationsPage {
  readonly Object = Object;
  readonly leaveGuard = inject(AdminSettingsDraftGuard);
  source(key: string): string {
    return String(this.operations()[key] ?? '');
  }
  runtimeVersion(key: string): string | undefined {
    const value = this.operations()[key];
    return typeof value === 'string' ? value : undefined;
  }
  private hasDraft(): boolean {
    const ops = this.operations();
    if (this.view !== 'settings' || !Object.keys(ops).length) return false;
    return (
      this.toggles.some((key) => this.draft[key] !== (ops[key] === true)) ||
      this.quota !== Number(ops['dailyQuotaSeconds']) ||
      this.retention !== Number(ops['retentionDays']) ||
      this.voice !== String(ops['defaultVoice'] ?? '')
    );
  }
  canLeave(): boolean | Promise<boolean> {
    return !this.loading() && (!this.hasDraft() || this.leaveGuard.confirm());
  }
  @HostListener('window:beforeunload', ['$event']) beforeUnload(event: BeforeUnloadEvent): void {
    if (this.hasDraft()) {
      event.preventDefault();
      event.returnValue = '';
    }
  }
  private readonly http = inject(HttpClient);
  private readonly destroy = inject(DestroyRef);
  private readonly i18n = inject(TranslocoService);
  private readonly toast = inject(ToastService);
  readonly activeLang = toSignal(this.i18n.langChanges$, {
    initialValue: this.i18n.getActiveLang(),
  });
  private readonly root = `${API_CONFIG.baseUrl}/admin/speaking`;

  readonly view =
    inject(ActivatedRoute).snapshot.data['view'] === 'statistics' ? 'statistics' : 'settings';
  readonly loading = signal(false);
  readonly error = signal(false);
  readonly saved = signal(false);
  readonly operations = signal<Record<string, unknown>>({});
  readonly statistics = signal<Statistics | null>(null);
  readonly voices = signal<string[]>([]);
  readonly lessons = signal<Array<{ id: string; title: string }>>([]);

  readonly groups = ['sessions', 'sandboxSessions', 'reports', 'catalog'] as const;
  readonly coreToggles = [
    'catalogEnabled',
    'newSessionsEnabled',
    'realtimeEnabled',
    'webrtcEnabled',
    'liveObjectiveEvalEnabled',
  ];
  readonly expansionToggles = [
    'topicSpeakingEnabled',
    'freeTalkEnabled',
    'numericRubricEnabled',
    'turnBasedEnabled',
    'reportsEnabled',
  ];
  readonly toggles = [...this.coreToggles, ...this.expansionToggles];
  readonly fields = [
    'realtimeConfigured',
    'realtimeTransport',
    'realtimeProviderSource',
    'realtimeActiveModel',
    'webrtcConfigured',
    'turnBasedConfigured',
    'textProviderSource',
    'textProviderHost',
    'textActiveModel',
    'sttConfigured',
    'ttsConfigured',
    'policyVersion',
    'promptVersion',
    'rubricVersion',
    'grantedPermissions',
  ];

  draft: Record<string, boolean> = {};
  quota = 1800;
  retention = 30;
  voice = '';
  from = '';
  to = '';
  scenarioId: string | null = null;
  mode: string | null = null;
  lessonMode: string | null = null;
  purpose: string | null = null;
  scenarioVersion: number | null = null;

  constructor() {
    this.load();
    if (this.view === 'statistics') {
      this.http
        .get<{
          data:
            | { items?: Array<{ id: string; title: string }> }
            | Array<{ id: string; title: string }>;
        }>(`${this.root}/scenarios`)
        .pipe(takeUntilDestroyed(this.destroy))
        .subscribe({
          next: (result) => {
            const list = Array.isArray(result.data) ? result.data : (result.data?.items ?? []);
            this.lessons.set(list);
          },
          error: () => this.lessons.set([]),
        });
    }
  }

  quotaMinutes(): number {
    return Math.floor((Number(this.quota) || 0) / 60);
  }

  isBoolField(field: string): boolean {
    return typeof this.operations()[field] === 'boolean';
  }

  groupTotal(rows: Count[] | undefined): number {
    return (rows ?? []).reduce((sum, r) => sum + (r.total || 0), 0);
  }

  transportText(): string {
    this.activeLang();
    const raw = this.operations()['realtimeTransport'];
    if (raw == null || raw === '') return '—';
    const key = `adminSpeaking.transportLabel.${String(raw)}`;
    const tr = this.i18n.translate(key);
    return tr !== key ? tr : String(raw);
  }

  statusText(status: string): string {
    this.activeLang();
    const key = `adminSpeaking.statStatus.${status}`;
    const tr = this.i18n.translate(key);
    return tr !== key ? tr : status;
  }

  purposeText(purpose: string): string {
    this.activeLang();
    const key = `adminSpeaking.purposeLabel.${purpose}`;
    const tr = this.i18n.translate(key);
    return tr !== key ? tr : purpose;
  }

  stageText(stage: string): string {
    this.activeLang();
    const key = `adminSpeaking.stageLabel.${stage}`;
    const tr = this.i18n.translate(key);
    return tr !== key ? tr : stage;
  }

  unitText(unit: string): string {
    this.activeLang();
    const key = `adminSpeaking.unitLabel.${unit}`;
    const tr = this.i18n.translate(key);
    return tr !== key ? tr : unit;
  }

  display(field: string, enabled: string, disabled: string): string {
    this.activeLang();
    const value = this.operations()[field];
    if (field === 'realtimeTransport') return this.transportText();
    if (field === 'textProviderSource' || field === 'realtimeProviderSource') {
      return this.sourceLabel(String(value ?? 'NONE'));
    }
    if (field === 'grantedPermissions' && Array.isArray(value)) {
      const mapped = value.map((perm) => {
        const key = `adminSpeaking.permissionLabel.${String(perm)}`;
        const tr = this.i18n.translate(key);
        return tr !== key ? tr : String(perm);
      });
      return mapped.join(', ') || '—';
    }
    if (Array.isArray(value)) return value.join(', ') || '—';
    if (typeof value === 'boolean') return value ? enabled : disabled;
    if (value == null || String(value).trim() === '') return '—';
    return String(value);
  }

  private sourceLabel(source: string): string {
    if (source === 'SHARED') return this.i18n.translate('adminAi.sharedSource');
    if (source === 'DB') return this.i18n.translate('adminSpeaking.providerSource.DB');
    if (source === 'CONFIG') return this.i18n.translate('adminSpeaking.providerSource.CONFIG');
    return this.i18n.translate('adminSpeaking.providerSource.NONE');
  }

  save() {
    this.saveGeneral();
  }

  saveGeneral() {
    this.patchSettings(
      {
        ...this.draft,
        dailyQuotaSeconds: this.quota,
        retentionDays: this.retention,
        ...(this.operations()['voicesManaged'] ? {} : {defaultVoice: this.voice}),
      },
      'adminSpeaking.settingsSaved',
    );
  }

  private patchSettings(fields: Record<string, unknown>, successKey: string) {
    if (this.loading() || !this.operations()['configurationEditable']) return;
    this.loading.set(true);
    this.error.set(false);
    this.saved.set(false);
    this.http
      .patch<{ data: Record<string, unknown> }>(`${this.root}/settings`, {
        ...fields,
        expectedRevision: this.operations()['revision'],
      })
      .pipe(takeUntilDestroyed(this.destroy))
      .subscribe({
        next: (result) => {
          this.acceptSettings(result.data);
          this.saved.set(true);
          this.loading.set(false);
          this.toast.success(this.i18n.translate(successKey), undefined, 4000);
        },
        error: (err) => {
          this.loading.set(false);
          const msg = err?.error?.message || this.i18n.translate('adminSpeaking.errors.save');
          this.toast.error(msg, this.i18n.translate('adminSpeaking.errors.saveBlockedTitle'), 7000);
        },
      });
  }

  private acceptSettings(value: Record<string, unknown>) {
    this.operations.set(value);
    this.draft = Object.fromEntries(this.toggles.map((key) => [key, value[key] === true]));
    this.quota = Number(value['dailyQuotaSeconds']);
    this.retention = Number(value['retentionDays']);
    this.voice = String(value['defaultVoice'] ?? '');
    this.voices.set(Array.isArray(value['voices']) ? (value['voices'] as string[]) : []);
  }

  async load(): Promise<void> {
    if (this.loading() || !(await this.canLeave()) || this.destroy.destroyed) return;
    this.loading.set(true);
    this.error.set(false);
    const query = new URLSearchParams();
    if (this.from) query.set('from', this.from);
    if (this.to) query.set('to', this.to);
    if (this.scenarioId) query.set('scenarioId', this.scenarioId);
    if (this.mode) query.set('mode', this.mode);
    if (this.lessonMode) query.set('lessonMode', this.lessonMode);
    if (this.purpose) query.set('purpose', this.purpose);
    if (this.scenarioVersion !== null) query.set('scenarioVersion', String(this.scenarioVersion));
    const endpoint = this.view === 'statistics' ? `statistics?${query}` : 'operations';
    this.http
      .get<{ data: Record<string, unknown> | Statistics }>(`${this.root}/${endpoint}`)
      .pipe(takeUntilDestroyed(this.destroy))
      .subscribe({
        next: (result) => {
          if (this.view === 'statistics') this.statistics.set(result.data as Statistics);
          else this.acceptSettings(result.data as Record<string, unknown>);
          this.loading.set(false);
        },
        error: () => {
          this.loading.set(false);
          this.error.set(true);
        },
      });
  }
}
