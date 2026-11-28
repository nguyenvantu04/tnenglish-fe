import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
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
interface LlmConnectionTestResult {
  ok: boolean;
  statusCode: number;
  latencyMs: number;
  provider: string;
  host: string;
  requestedModel: string;
  resolvedModel: string;
  jsonModeSupported: boolean;
  preview: string;
  errorCode: string;
  errorMessage: string;
}

interface LlmModelListResult {
  ok: boolean;
  statusCode: number;
  latencyMs: number;
  host: string;
  models: string[];
  errorCode: string;
  errorMessage: string;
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
  ],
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
        <!-- Compact Readiness Strip with Realtime + Evaluation Summary Chips -->
        <section
          class="admin-surface-card flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 shadow-[var(--shadow-admin-surface)]"
        >
          <div class="flex items-center gap-3">
            <span
              class="grid h-10 w-10 shrink-0 place-items-center rounded-xl"
              [class.bg-[var(--color-success-50)]]="serviceReady()"
              [class.text-[var(--color-success-700)]]="serviceReady()"
              [class.bg-[var(--color-warning-50)]]="!serviceReady()"
              [class.text-[var(--color-warning-700)]]="!serviceReady()"
            >
              <app-stroke-icon
                [name]="serviceReady() ? 'check' : 'alert-circle'"
                iconClass="h-5 w-5"
              />
            </span>
            <div>
              <h2 class="font-display text-sm font-bold sm:text-base">
                {{
                  t(
                    serviceReady()
                      ? 'adminSpeaking.serviceReadyBadge'
                      : 'adminSpeaking.serviceNotReadyBadge'
                  )
                }}
              </h2>
              <p class="text-xs text-[var(--color-on-surface-muted)] tabular-nums">
                {{ transportText() }} ·
                {{ t('adminSpeaking.quotaMinutesShort', { minutes: quotaMinutes() }) }}
              </p>
            </div>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <span
              class="inline-flex max-w-full items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold"
              [class.bg-[var(--color-success-50)]]="operations()['realtimeConfigured'] === true"
              [class.text-[var(--color-success-700)]]="operations()['realtimeConfigured'] === true"
              [class.bg-[var(--color-warning-50)]]="operations()['realtimeConfigured'] !== true"
              [class.text-[var(--color-warning-700)]]="operations()['realtimeConfigured'] !== true"
            >
              <span class="h-1.5 w-1.5 shrink-0 rounded-full bg-current"></span>
              <span class="truncate max-w-60">
                {{ t('adminSpeaking.summaryChipRealtime') }}:
                {{ realtimeSummaryText() }}
              </span>
            </span>
            <span
              class="inline-flex max-w-full items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold"
              [class.bg-[var(--color-success-50)]]="operations()['turnBasedConfigured'] === true"
              [class.text-[var(--color-success-700)]]="operations()['turnBasedConfigured'] === true"
              [class.bg-[var(--color-warning-50)]]="operations()['turnBasedConfigured'] !== true"
              [class.text-[var(--color-warning-700)]]="operations()['turnBasedConfigured'] !== true"
            >
              <span class="h-1.5 w-1.5 shrink-0 rounded-full bg-current"></span>
              <span class="truncate max-w-60">
                {{ t('adminSpeaking.summaryChipEval') }}:
                {{ evalSummaryText() }}
              </span>
            </span>
          </div>
        </section>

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
                <button
                  class="btn-primary text-sm"
                  type="button"
                  (click)="saveGeneral()"
                  [disabled]="loading()"
                >
                  {{ t('adminSpeaking.saveGeneralSettings') }}
                </button>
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
                    [disabled]="loading()"
                    name="voice"
                    [(ngModel)]="voice"
                  >
                    @for (name of voices(); track name) {
                      <ng-option [value]="name">{{ name }}</ng-option>
                    }
                  </ng-select>
                </div>
              </div>
            </section>

            <!-- Gemini Live Realtime Voice Provider -->
            <section
              class="admin-surface-card p-5 shadow-[var(--shadow-admin-surface)]"
              aria-labelledby="ops-realtime-heading"
            >
              <div
                class="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-[var(--hairline)] pb-3.5"
              >
                <h2 id="ops-realtime-heading" class="font-display text-base font-bold sm:text-lg">
                  {{ t('adminSpeaking.realtimeProvider.title') }}
                </h2>
                <span
                  class="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold"
                  [class.bg-[var(--color-success-50)]]="
                    operations()['realtimeApiKeyConfigured'] === true
                  "
                  [class.text-[var(--color-success-700)]]="
                    operations()['realtimeApiKeyConfigured'] === true
                  "
                  [class.bg-[var(--color-warning-50)]]="
                    operations()['realtimeApiKeyConfigured'] !== true
                  "
                  [class.text-[var(--color-warning-700)]]="
                    operations()['realtimeApiKeyConfigured'] !== true
                  "
                >
                  <app-stroke-icon
                    [name]="
                      operations()['realtimeApiKeyConfigured'] === true ? 'lock' : 'alert-circle'
                    "
                    iconClass="h-3.5 w-3.5"
                  />
                  <span>{{ realtimeKeyStatusText() }}</span>
                </span>
              </div>

              <div class="grid gap-3.5 md:grid-cols-12">
                <label class="text-sm md:col-span-4" for="ops-realtime-base-url">
                  <span class="mb-1.5 flex min-h-6 items-center font-semibold">{{
                    t('adminSpeaking.realtimeProvider.baseUrl')
                  }}</span>
                  <input
                    id="ops-realtime-base-url"
                    class="field-control w-full text-sm"
                    type="url"
                    name="realtimeBaseUrl"
                    maxlength="300"
                    autocomplete="off"
                    spellcheck="false"
                    placeholder="https://generativelanguage.googleapis.com"
                    [disabled]="loading()"
                    [(ngModel)]="realtimeBaseUrl"
                  />
                </label>

                <div class="text-sm md:col-span-5">
                  <div class="mb-1.5 flex min-h-6 items-center justify-between gap-2">
                    <label for="ops-realtime-model" class="font-semibold">{{
                      t('adminSpeaking.realtimeProvider.model')
                    }}</label>
                    <button
                      type="button"
                      (click)="fetchRealtimeModels()"
                      [disabled]="fetchingRealtimeModels() || loading() || testingRealtime()"
                      class="inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-xs font-semibold text-[var(--color-brand-600)] transition-colors hover:bg-[var(--color-brand-50)] hover:text-[var(--color-brand-700)] disabled:opacity-50"
                    >
                      <app-stroke-icon name="refresh" iconClass="h-3.5 w-3.5" />
                      <span>{{
                        t(
                          fetchingRealtimeModels()
                            ? 'adminSpeaking.llmProvider.fetchingModels'
                            : 'adminSpeaking.llmProvider.fetchModels'
                        )
                      }}</span>
                    </button>
                  </div>
                  @if (fetchedRealtimeModels().length) {
                    <ng-select
                      labelForId="ops-realtime-model"
                      appDropdownDefaults
                      [items]="fetchedRealtimeModels()"
                      [searchable]="true"
                      [addTag]="false"
                      [clearable]="false"
                      [disabled]="loading()"
                      [notFoundText]="t('adminDictationSettings.notFound')"
                      [placeholder]="t('adminSpeaking.llmProvider.selectModelPlaceholder')"
                      name="realtimeModel"
                      [(ngModel)]="realtimeModel"
                      (ngModelChange)="selectRealtimeModel($event)"
                    />
                    <span
                      class="mt-1 block text-xs text-[var(--color-on-surface-muted)] tabular-nums"
                    >
                      {{
                        t('adminSpeaking.realtimeProvider.filteredCount', {
                          count: fetchedRealtimeModels().length,
                        })
                      }}
                    </span>
                  } @else {
                    <input
                      id="ops-realtime-model"
                      class="field-control w-full text-sm"
                      type="text"
                      name="realtimeModel"
                      maxlength="120"
                      autocomplete="off"
                      spellcheck="false"
                      placeholder="gemini-2.5-flash-native-audio-preview-12-2025"
                      [disabled]="loading()"
                      [(ngModel)]="realtimeModel"
                    />
                  }
                </div>

                <div class="text-sm md:col-span-3">
                  <label
                    for="ops-realtime-api-key"
                    class="mb-1.5 flex min-h-6 items-center font-semibold"
                    >{{ t('adminSpeaking.llmProvider.apiKey') }}</label
                  >
                  <div class="field flex min-h-11 items-center gap-2 px-3">
                    <input
                      id="ops-realtime-api-key"
                      class="w-full min-w-0 border-0 bg-transparent py-2 text-sm text-[var(--color-on-surface)] outline-none"
                      [type]="showRealtimeApiKey() ? 'text' : 'password'"
                      name="realtimeApiKey"
                      maxlength="500"
                      autocomplete="new-password"
                      spellcheck="false"
                      [disabled]="loading()"
                      [placeholder]="
                        operations()['realtimeApiKeyConfigured'] === true
                          ? t('adminSpeaking.llmProvider.apiKeyKeepPlaceholder')
                          : 'AIza...'
                      "
                      [(ngModel)]="realtimeApiKey"
                    />
                    <button
                      type="button"
                      (click)="showRealtimeApiKey.set(!showRealtimeApiKey())"
                      [attr.aria-label]="
                        t(
                          showRealtimeApiKey()
                            ? 'adminSpeaking.llmProvider.hideKey'
                            : 'adminSpeaking.llmProvider.showKey'
                        )
                      "
                      class="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-[var(--color-on-surface-muted)] transition-colors hover:bg-[var(--color-surface-muted)] hover:text-[var(--color-on-surface)]"
                    >
                      <app-stroke-icon
                        [name]="showRealtimeApiKey() ? 'eye-off' : 'eye'"
                        iconClass="h-4 w-4"
                      />
                    </button>
                  </div>
                </div>
              </div>

              <div
                class="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--hairline)] pt-3.5"
              >
                <div>
                  @if (operations()['realtimeHasDbOverride'] === true) {
                    <button
                      type="button"
                      (click)="resetProvider('realtime')"
                      [disabled]="loading() || testingRealtime()"
                      class="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-[var(--color-danger-200)] bg-[var(--color-danger-50)] px-3 py-1.5 text-xs font-semibold text-[var(--color-danger-600)] transition-colors hover:bg-[var(--color-danger-100)] disabled:opacity-50"
                    >
                      <app-stroke-icon name="refresh" iconClass="h-3.5 w-3.5" />
                      <span>{{
                        t(
                          operations()['realtimeDefaultConfigured'] === true
                            ? 'adminSpeaking.llmProvider.useSystemDefault'
                            : 'adminSpeaking.llmProvider.clearDbConfig'
                        )
                      }}</span>
                    </button>
                  } @else if (operations()['realtimeDefaultConfigured'] === true) {
                    <span
                      class="inline-flex items-center gap-1.5 rounded-full bg-[var(--color-surface-muted)] px-3 py-1 text-xs font-medium text-[var(--color-on-surface-muted)]"
                    >
                      <app-stroke-icon
                        name="check"
                        iconClass="h-3.5 w-3.5 text-[var(--color-success-700)]"
                      />
                      <span>{{ t('adminSpeaking.llmProvider.usingSystemDefault') }}</span>
                    </span>
                  }
                </div>
                <div class="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    (click)="testRealtimeConnection()"
                    [disabled]="testingRealtime() || loading()"
                    class="inline-flex min-h-10 items-center gap-2 rounded-xl border border-[var(--hairline-strong)] bg-[var(--color-surface-bright)] px-3.5 py-2 text-sm font-semibold text-[var(--color-on-surface)] transition-colors hover:border-[var(--color-brand-400)] hover:bg-[var(--color-brand-50)] hover:text-[var(--color-brand-700)] disabled:opacity-50"
                  >
                    <app-stroke-icon
                      name="sparkles"
                      iconClass="h-4 w-4 text-[var(--color-brand-600)]"
                    />
                    <span>{{
                      t(
                        testingRealtime()
                          ? 'adminSpeaking.llmProvider.testing'
                          : 'adminSpeaking.llmProvider.testButton'
                      )
                    }}</span>
                  </button>
                  <button
                    class="btn-primary text-sm"
                    type="button"
                    (click)="saveRealtimeProvider()"
                    [disabled]="loading() || testingRealtime()"
                  >
                    {{ t('adminSpeaking.realtimeProvider.saveButton') }}
                  </button>
                </div>
              </div>
            </section>

            <!-- OpenAI-Compatible Evaluation & AI Teacher Provider -->
            <section
              class="admin-surface-card p-5 shadow-[var(--shadow-admin-surface)]"
              aria-labelledby="ops-eval-heading"
            >
              <div
                class="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-[var(--hairline)] pb-3.5"
              >
                <h2 id="ops-eval-heading" class="font-display text-base font-bold sm:text-lg">
                  {{ t('adminSpeaking.llmProvider.title') }}
                </h2>
                <span
                  class="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold"
                  [class.bg-[var(--color-success-50)]]="
                    operations()['textApiKeyConfigured'] === true
                  "
                  [class.text-[var(--color-success-700)]]="
                    operations()['textApiKeyConfigured'] === true
                  "
                  [class.bg-[var(--color-warning-50)]]="
                    operations()['textApiKeyConfigured'] !== true
                  "
                  [class.text-[var(--color-warning-700)]]="
                    operations()['textApiKeyConfigured'] !== true
                  "
                >
                  <app-stroke-icon
                    [name]="operations()['textApiKeyConfigured'] === true ? 'lock' : 'alert-circle'"
                    iconClass="h-3.5 w-3.5"
                  />
                  <span>{{ keyStatusText() }}</span>
                </span>
              </div>

              <!-- Quick Presets -->
              <div class="mb-3.5 flex flex-wrap items-center gap-1.5">
                <span class="mr-1 text-xs font-medium text-[var(--color-on-surface-muted)]"
                  >{{ t('adminSpeaking.llmProvider.presets') }}:</span
                >
                @for (preset of providerPresets; track preset.id) {
                  <button
                    type="button"
                    (click)="applyPreset(preset)"
                    [disabled]="loading()"
                    class="inline-flex items-center rounded-full border border-[var(--hairline-strong)] bg-[var(--color-surface)] px-3 py-1 text-xs font-semibold text-[var(--color-on-surface)] transition-colors hover:border-[var(--color-brand-400)] hover:bg-[var(--color-brand-50)] hover:text-[var(--color-brand-700)] disabled:opacity-50"
                  >
                    {{ preset.label }}
                  </button>
                }
              </div>

              <div class="grid gap-3.5 md:grid-cols-12">
                <label class="text-sm md:col-span-4" for="ops-text-base-url">
                  <span class="mb-1.5 flex min-h-6 items-center font-semibold">{{
                    t('adminSpeaking.llmProvider.baseUrl')
                  }}</span>
                  <input
                    id="ops-text-base-url"
                    class="field-control w-full text-sm"
                    type="url"
                    name="textBaseUrl"
                    maxlength="300"
                    autocomplete="off"
                    spellcheck="false"
                    [disabled]="loading()"
                    [placeholder]="t('adminSpeaking.llmProvider.baseUrlPlaceholder')"
                    [(ngModel)]="textBaseUrl"
                  />
                </label>

                <div class="text-sm md:col-span-5">
                  <div class="mb-1.5 flex min-h-6 items-center justify-between gap-2">
                    <label for="ops-text-model" class="font-semibold">{{
                      t('adminSpeaking.llmProvider.model')
                    }}</label>
                    <button
                      type="button"
                      (click)="fetchModels()"
                      [disabled]="fetchingModels() || loading() || testing()"
                      class="inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-xs font-semibold text-[var(--color-brand-600)] transition-colors hover:bg-[var(--color-brand-50)] hover:text-[var(--color-brand-700)] disabled:opacity-50"
                    >
                      <app-stroke-icon name="refresh" iconClass="h-3.5 w-3.5" />
                      <span>{{
                        t(
                          fetchingModels()
                            ? 'adminSpeaking.llmProvider.fetchingModels'
                            : 'adminSpeaking.llmProvider.fetchModels'
                        )
                      }}</span>
                    </button>
                  </div>
                  @if (fetchedModels().length) {
                    <ng-select
                      labelForId="ops-text-model"
                      appDropdownDefaults
                      [items]="fetchedModels()"
                      [searchable]="true"
                      [addTag]="false"
                      [clearable]="false"
                      [disabled]="loading()"
                      [notFoundText]="t('adminDictationSettings.notFound')"
                      [placeholder]="t('adminSpeaking.llmProvider.selectModelPlaceholder')"
                      name="textModel"
                      [(ngModel)]="textModel"
                      (ngModelChange)="selectFetchedModel($event)"
                    />
                    <span
                      class="mt-1 block text-xs text-[var(--color-on-surface-muted)] tabular-nums"
                    >
                      {{
                        t('adminSpeaking.llmProvider.selectFetchedModel', {
                          count: fetchedModels().length,
                        })
                      }}
                      @if (fetchedModelsHost()) {
                        · {{ fetchedModelsHost() }} ({{ fetchedModelsLatencyMs() }} ms)
                      }
                    </span>
                  } @else {
                    <input
                      id="ops-text-model"
                      class="field-control w-full text-sm"
                      type="text"
                      name="textModel"
                      maxlength="120"
                      autocomplete="off"
                      spellcheck="false"
                      [disabled]="loading()"
                      [placeholder]="t('adminSpeaking.llmProvider.modelPlaceholder')"
                      [(ngModel)]="textModel"
                    />
                  }
                </div>

                <div class="text-sm md:col-span-3">
                  <label
                    for="ops-text-api-key"
                    class="mb-1.5 flex min-h-6 items-center font-semibold"
                    >{{ t('adminSpeaking.llmProvider.apiKey') }}</label
                  >
                  <div class="field flex min-h-11 items-center gap-2 px-3">
                    <input
                      id="ops-text-api-key"
                      class="w-full min-w-0 border-0 bg-transparent py-2 text-sm text-[var(--color-on-surface)] outline-none"
                      [type]="showApiKey() ? 'text' : 'password'"
                      name="textApiKey"
                      maxlength="500"
                      autocomplete="new-password"
                      spellcheck="false"
                      [disabled]="loading()"
                      [placeholder]="
                        operations()['textApiKeyConfigured'] === true
                          ? t('adminSpeaking.llmProvider.apiKeyKeepPlaceholder')
                          : t('adminSpeaking.llmProvider.apiKeyPlaceholder')
                      "
                      [(ngModel)]="textApiKey"
                    />
                    <button
                      type="button"
                      (click)="showApiKey.set(!showApiKey())"
                      [attr.aria-label]="
                        t(
                          showApiKey()
                            ? 'adminSpeaking.llmProvider.hideKey'
                            : 'adminSpeaking.llmProvider.showKey'
                        )
                      "
                      class="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-[var(--color-on-surface-muted)] transition-colors hover:bg-[var(--color-surface-muted)] hover:text-[var(--color-on-surface)]"
                    >
                      <app-stroke-icon
                        [name]="showApiKey() ? 'eye-off' : 'eye'"
                        iconClass="h-4 w-4"
                      />
                    </button>
                  </div>
                </div>
              </div>

              <div
                class="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--hairline)] pt-3.5"
              >
                <div>
                  @if (operations()['textHasDbOverride'] === true) {
                    <button
                      type="button"
                      (click)="resetProvider('text')"
                      [disabled]="loading() || testing()"
                      class="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-[var(--color-danger-200)] bg-[var(--color-danger-50)] px-3 py-1.5 text-xs font-semibold text-[var(--color-danger-600)] transition-colors hover:bg-[var(--color-danger-100)] disabled:opacity-50"
                    >
                      <app-stroke-icon name="refresh" iconClass="h-3.5 w-3.5" />
                      <span>{{
                        t(
                          operations()['textDefaultConfigured'] === true
                            ? 'adminSpeaking.llmProvider.useSystemDefault'
                            : 'adminSpeaking.llmProvider.clearDbConfig'
                        )
                      }}</span>
                    </button>
                  } @else if (operations()['textDefaultConfigured'] === true) {
                    <span
                      class="inline-flex items-center gap-1.5 rounded-full bg-[var(--color-surface-muted)] px-3 py-1 text-xs font-medium text-[var(--color-on-surface-muted)]"
                    >
                      <app-stroke-icon
                        name="check"
                        iconClass="h-3.5 w-3.5 text-[var(--color-success-700)]"
                      />
                      <span>{{ t('adminSpeaking.llmProvider.usingSystemDefault') }}</span>
                    </span>
                  } @else {
                    <span
                      class="inline-flex items-center gap-1.5 rounded-full bg-[var(--color-surface-muted)] px-3 py-1 text-xs font-medium text-[var(--color-on-surface-muted)]"
                    >
                      <span>{{ t('adminSpeaking.llmProvider.noSystemDefault') }}</span>
                    </span>
                  }
                </div>
                <div class="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    (click)="testConnection()"
                    [disabled]="testing() || loading()"
                    class="inline-flex min-h-10 items-center gap-2 rounded-xl border border-[var(--hairline-strong)] bg-[var(--color-surface-bright)] px-3.5 py-2 text-sm font-semibold text-[var(--color-on-surface)] transition-colors hover:border-[var(--color-brand-400)] hover:bg-[var(--color-brand-50)] hover:text-[var(--color-brand-700)] disabled:opacity-50"
                  >
                    <app-stroke-icon
                      name="sparkles"
                      iconClass="h-4 w-4 text-[var(--color-brand-600)]"
                    />
                    <span>{{
                      t(
                        testing()
                          ? 'adminSpeaking.llmProvider.testing'
                          : 'adminSpeaking.llmProvider.testButton'
                      )
                    }}</span>
                  </button>
                  <button
                    class="btn-primary text-sm"
                    type="button"
                    (click)="saveTextProvider()"
                    [disabled]="loading() || testing()"
                  >
                    {{ t('adminSpeaking.llmProvider.saveButton') }}
                  </button>
                </div>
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
    </section>
  `,
})
export class AdminSpeakingOperationsPage {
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
  readonly testing = signal(false);
  readonly fetchingModels = signal(false);
  readonly showApiKey = signal(false);
  readonly fetchedModels = signal<string[]>([]);
  readonly fetchedModelsHost = signal('');
  readonly fetchedModelsLatencyMs = signal(0);
  readonly testingRealtime = signal(false);
  readonly fetchingRealtimeModels = signal(false);
  readonly showRealtimeApiKey = signal(false);
  readonly fetchedRealtimeModels = signal<string[]>([]);
  readonly fetchedRealtimeHost = signal('');

  readonly providerPresets = [
    { id: 'openai', label: 'OpenAI', baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-mini' },
    {
      id: 'openrouter',
      label: 'OpenRouter',
      baseUrl: 'https://openrouter.ai/api/v1',
      model: 'openai/gpt-4o-mini',
    },
    {
      id: 'groq',
      label: 'Groq',
      baseUrl: 'https://api.groq.com/openai/v1',
      model: 'llama-3.3-70b-versatile',
    },
    {
      id: 'deepseek',
      label: 'DeepSeek',
      baseUrl: 'https://api.deepseek.com/v1',
      model: 'deepseek-chat',
    },
    {
      id: 'local',
      label: 'Local Proxy',
      baseUrl: 'http://localhost:8317/v1',
      model: 'gpt-4o-mini',
    },
  ] as const;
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

  readonly serviceReady = computed(() => {
    const ops = this.operations();
    return (
      ops['newSessionsEnabled'] === true &&
      (ops['realtimeConfigured'] === true || ops['turnBasedConfigured'] === true)
    );
  });

  draft: Record<string, boolean> = {};
  quota = 1800;
  retention = 30;
  voice = '';
  textBaseUrl = '';
  textModel = '';
  textApiKey = '';
  realtimeBaseUrl = '';
  realtimeModel = '';
  realtimeApiKey = '';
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

  realtimeSummaryText(): string {
    this.activeLang();
    const ops = this.operations();
    if (ops['realtimeConfigured'] === true) {
      const model = String(ops['realtimeActiveModel'] ?? '').trim();
      return model || this.i18n.translate('adminSpeaking.enabled');
    }
    return this.i18n.translate('adminSpeaking.providerSource.NONE');
  }

  evalSummaryText(): string {
    this.activeLang();
    const ops = this.operations();
    if (ops['turnBasedConfigured'] === true) {
      const model = String(ops['textActiveModel'] ?? '').trim();
      return model || this.i18n.translate('adminSpeaking.enabled');
    }
    return this.i18n.translate('adminSpeaking.providerSource.NONE');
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

  applyPreset(preset: { baseUrl: string; model: string }) {
    this.textBaseUrl = preset.baseUrl;
    if (!this.textModel.trim()) {
      this.textModel = preset.model;
    }
    this.fetchedModels.set([]);
    this.fetchedModelsHost.set('');
  }

  selectFetchedModel(model: string) {
    if (typeof model === 'string' && model.trim()) {
      this.textModel = model.trim();
    }
  }

  fetchModels() {
    if (
      this.fetchingModels() ||
      this.loading() ||
      this.testing() ||
      !this.operations()['configurationEditable']
    )
      return;
    this.fetchingModels.set(true);
    const payload: Record<string, string> = {};
    if (this.textBaseUrl.trim()) payload['textBaseUrl'] = this.textBaseUrl.trim();
    if (this.textApiKey.trim()) payload['textApiKey'] = this.textApiKey.trim();
    this.http
      .post<{ data: LlmModelListResult }>(`${this.root}/settings/fetch-models`, payload)
      .pipe(takeUntilDestroyed(this.destroy))
      .subscribe({
        next: (result) => {
          const data = result.data;
          this.fetchingModels.set(false);
          if (data.ok && data.models?.length) {
            this.fetchedModels.set(data.models);
            this.fetchedModelsHost.set(data.host || '');
            this.fetchedModelsLatencyMs.set(data.latencyMs || 0);
            if (!this.textModel.trim()) {
              this.textModel = data.models[0];
            }
            this.toast.success(
              this.i18n.translate('adminSpeaking.llmProvider.fetchModelsToastOk', {
                count: data.models.length,
                host: data.host || 'provider',
                ms: data.latencyMs,
              }),
              this.i18n.translate('adminSpeaking.llmProvider.fetchModelsOkTitle'),
              4500,
            );
          } else {
            const title = this.i18n.translate('adminSpeaking.llmProvider.fetchModelsFailed');
            const detail =
              data.errorMessage ||
              this.i18n.translate('adminSpeaking.llmProvider.fetchRequestError');
            this.toast.error(
              data.errorCode ? `[${data.errorCode}] ${detail}` : detail,
              title,
              6000,
            );
          }
        },
        error: () => {
          this.fetchingModels.set(false);
          this.toast.error(
            this.i18n.translate('adminSpeaking.llmProvider.fetchRequestError'),
            this.i18n.translate('adminSpeaking.llmProvider.fetchModelsFailed'),
            6000,
          );
        },
      });
  }

  private sourceLabel(source: string): string {
    if (source === 'DB') return this.i18n.translate('adminSpeaking.providerSource.DB');
    if (source === 'CONFIG') return this.i18n.translate('adminSpeaking.providerSource.CONFIG');
    return this.i18n.translate('adminSpeaking.providerSource.NONE');
  }

  keyStatusText(): string {
    this.activeLang();
    return this.keySourceText(String(this.operations()['textApiKeySource'] ?? 'NONE'));
  }

  realtimeKeyStatusText(): string {
    this.activeLang();
    return this.keySourceText(String(this.operations()['realtimeApiKeySource'] ?? 'NONE'));
  }

  private keySourceText(source: string): string {
    if (source === 'DB') return this.i18n.translate('adminSpeaking.llmProvider.keySourceDb');
    if (source === 'CONFIG')
      return this.i18n.translate('adminSpeaking.llmProvider.keySourceConfig');
    return this.i18n.translate('adminSpeaking.llmProvider.keySourceNone');
  }

  selectRealtimeModel(model: string) {
    if (typeof model === 'string' && model.trim()) {
      this.realtimeModel = model.trim();
    }
  }

  fetchRealtimeModels() {
    if (
      this.fetchingRealtimeModels() ||
      this.loading() ||
      this.testingRealtime() ||
      !this.operations()['configurationEditable']
    )
      return;
    this.fetchingRealtimeModels.set(true);
    const payload: Record<string, string> = {};
    if (this.realtimeBaseUrl.trim()) payload['realtimeBaseUrl'] = this.realtimeBaseUrl.trim();
    if (this.realtimeApiKey.trim()) payload['realtimeApiKey'] = this.realtimeApiKey.trim();
    this.http
      .post<{ data: LlmModelListResult }>(`${this.root}/settings/fetch-realtime-models`, payload)
      .pipe(takeUntilDestroyed(this.destroy))
      .subscribe({
        next: (result) => {
          const data = result.data;
          this.fetchingRealtimeModels.set(false);
          if (data.ok && data.models?.length) {
            this.fetchedRealtimeModels.set(data.models);
            this.fetchedRealtimeHost.set(data.host || '');
            if (!this.realtimeModel.trim()) this.realtimeModel = data.models[0];
            this.toast.success(
              this.i18n.translate('adminSpeaking.llmProvider.fetchModelsToastOk', {
                count: data.models.length,
                host: data.host || 'Gemini',
                ms: data.latencyMs,
              }),
              this.i18n.translate('adminSpeaking.realtimeProvider.fetchOkTitle'),
              4500,
            );
          } else {
            const title = this.i18n.translate('adminSpeaking.llmProvider.fetchModelsFailed');
            const detail =
              data.errorMessage ||
              this.i18n.translate('adminSpeaking.llmProvider.fetchRequestError');
            this.toast.error(
              data.errorCode ? `[${data.errorCode}] ${detail}` : detail,
              title,
              6000,
            );
          }
        },
        error: () => {
          this.fetchingRealtimeModels.set(false);
          this.toast.error(
            this.i18n.translate('adminSpeaking.llmProvider.fetchRequestError'),
            this.i18n.translate('adminSpeaking.llmProvider.fetchModelsFailed'),
            6000,
          );
        },
      });
  }

  testRealtimeConnection() {
    if (this.testingRealtime() || this.loading() || !this.operations()['configurationEditable'])
      return;
    this.testingRealtime.set(true);
    const payload: Record<string, string> = {};
    if (this.realtimeBaseUrl.trim()) payload['realtimeBaseUrl'] = this.realtimeBaseUrl.trim();
    if (this.realtimeModel.trim()) payload['realtimeModel'] = this.realtimeModel.trim();
    if (this.realtimeApiKey.trim()) payload['realtimeApiKey'] = this.realtimeApiKey.trim();
    this.http
      .post<{ data: LlmConnectionTestResult }>(`${this.root}/settings/test-realtime`, payload)
      .pipe(takeUntilDestroyed(this.destroy))
      .subscribe({
        next: (result) => {
          const data = result.data;
          this.testingRealtime.set(false);
          if (data.ok) {
            this.toast.success(
              `${data.resolvedModel || data.requestedModel} · ${data.latencyMs} ms (${data.host || 'Gemini Live'}) · bidiGenerateContent`,
              this.i18n.translate('adminSpeaking.realtimeProvider.testOk'),
              5500,
            );
          } else {
            const title = this.i18n.translate('adminSpeaking.realtimeProvider.testFailed');
            const detail =
              data.errorMessage ||
              this.i18n.translate('adminSpeaking.llmProvider.testRequestError');
            this.toast.error(
              data.errorCode ? `[${data.errorCode}] ${detail}` : detail,
              title,
              6500,
            );
          }
        },
        error: () => {
          this.testingRealtime.set(false);
          this.toast.error(
            this.i18n.translate('adminSpeaking.llmProvider.testRequestError'),
            this.i18n.translate('adminSpeaking.realtimeProvider.testFailed'),
            6000,
          );
        },
      });
  }

  resetProvider(target: 'text' | 'realtime') {
    if (this.loading() || !this.operations()['configurationEditable']) return;
    this.loading.set(true);
    this.error.set(false);
    const body: Record<string, unknown> = {
      expectedRevision: this.operations()['revision'],
      ...(target === 'text' ? { resetTextProvider: true } : { resetRealtimeProvider: true }),
    };
    this.http
      .patch<{ data: Record<string, unknown> }>(`${this.root}/settings`, body)
      .pipe(takeUntilDestroyed(this.destroy))
      .subscribe({
        next: (result) => {
          this.acceptSettings(result.data);
          if (target === 'text') this.fetchedModels.set([]);
          else this.fetchedRealtimeModels.set([]);
          this.loading.set(false);
          this.toast.success(
            this.i18n.translate('adminSpeaking.llmProvider.resetDone'),
            undefined,
            4000,
          );
        },
        error: (err) => {
          this.loading.set(false);
          const msg = err?.error?.message || this.i18n.translate('adminSpeaking.errors.save');
          this.toast.error(msg, undefined, 6000);
        },
      });
  }

  testConnection() {
    if (this.testing() || this.loading() || !this.operations()['configurationEditable']) return;
    this.testing.set(true);
    const payload: Record<string, string> = {};
    if (this.textBaseUrl.trim()) payload['textBaseUrl'] = this.textBaseUrl.trim();
    if (this.textModel.trim()) payload['textModel'] = this.textModel.trim();
    if (this.textApiKey.trim()) payload['textApiKey'] = this.textApiKey.trim();
    this.http
      .post<{ data: LlmConnectionTestResult }>(`${this.root}/settings/test-llm`, payload)
      .pipe(takeUntilDestroyed(this.destroy))
      .subscribe({
        next: (result) => {
          const data = result.data;
          this.testing.set(false);
          if (data.ok) {
            const jsonLabel = this.i18n.translate(
              data.jsonModeSupported
                ? 'adminSpeaking.llmProvider.jsonSupported'
                : 'adminSpeaking.llmProvider.jsonFallback',
            );
            this.toast.success(
              this.i18n.translate('adminSpeaking.llmProvider.testToastOk', {
                model: data.resolvedModel || data.requestedModel,
                ms: data.latencyMs,
                host: data.host || data.provider,
                json: jsonLabel,
              }),
              this.i18n.translate('adminSpeaking.llmProvider.testOk'),
              5500,
            );
          } else {
            const title = this.i18n.translate('adminSpeaking.llmProvider.testFailed');
            const detail =
              data.errorMessage ||
              this.i18n.translate('adminSpeaking.llmProvider.testRequestError');
            this.toast.error(
              data.errorCode ? `[${data.errorCode}] ${detail}` : detail,
              title,
              6000,
            );
          }
        },
        error: () => {
          this.testing.set(false);
          this.toast.error(
            this.i18n.translate('adminSpeaking.llmProvider.testRequestError'),
            this.i18n.translate('adminSpeaking.llmProvider.testFailed'),
            6000,
          );
        },
      });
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
        defaultVoice: this.voice,
      },
      'adminSpeaking.settingsSaved',
    );
  }

  saveRealtimeProvider() {
    const body: Record<string, unknown> = {
      realtimeBaseUrl: this.realtimeBaseUrl.trim(),
      realtimeModel: this.realtimeModel.trim(),
    };
    if (this.realtimeApiKey.trim()) body['realtimeApiKey'] = this.realtimeApiKey.trim();
    this.patchSettings(body, 'adminSpeaking.realtimeProvider.saved');
  }

  saveTextProvider() {
    const body: Record<string, unknown> = {
      textBaseUrl: this.textBaseUrl.trim(),
      textModel: this.textModel.trim(),
    };
    if (this.textApiKey.trim()) body['textApiKey'] = this.textApiKey.trim();
    this.patchSettings(body, 'adminSpeaking.llmProvider.saved');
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
    this.textBaseUrl = String(value['textBaseUrl'] ?? '');
    this.textModel = String(value['textModel'] ?? '');
    this.textApiKey = '';
    this.showApiKey.set(false);
    this.realtimeBaseUrl = String(value['realtimeBaseUrl'] ?? '');
    this.realtimeModel = String(value['realtimeModel'] ?? '');
    this.realtimeApiKey = '';
    this.showRealtimeApiKey.set(false);
    this.voices.set(Array.isArray(value['voices']) ? (value['voices'] as string[]) : []);
  }

  load() {
    if (this.loading()) return;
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
