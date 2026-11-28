import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  signal,
} from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { FormsModule } from '@angular/forms';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { NgSelectComponent } from '@ng-select/ng-select';
import { DropdownDefaultsDirective } from '../../../../shared/directives/dropdown-defaults';
import { StrokeIcon } from '../../../../shared/components/stroke-icon/stroke-icon';
import { ToastService } from '../../../../shared/services/toast.service';
import { API_CONFIG } from '../../../../core/config/api.config';
import { ApiResponse } from '../../../../core/dto/api-response.dto';

interface DictationSettingsView {
  sttBaseUrl: string;
  sttModel: string;
  sttProviderHost: string;
  sttConfigured: boolean;
  sttProviderSource: 'DB' | 'CONFIG' | 'NONE';
  sttHasDbOverride: boolean;
  sttDefaultConfigured: boolean;
  sttApiKeyConfigured: boolean;
  sttApiKeySource: 'DB' | 'CONFIG' | 'NONE';
  sttLocalEndpoint: boolean;
  forcedAlignmentEnabled: boolean;
  forcedAlignmentModelPath: string;
  forcedAlignmentModelPresent: boolean;
  forcedAlignmentModelSizeMb: number;
  forcedAlignmentAutoDownload: boolean;
  ytdlpCookiesFile: string;
  ytdlpCookiesFromBrowser: string;
  ytdlpProxy: string;
  ytdlpPotProviderUrl: string;
  ytdlpPlayerClients: string;
  ytdlpForceIpv4: boolean;
  ytdlpSleepRequests: number;
  ytdlpHasDbOverride: boolean;
  ytdlpJsRuntimes: string;
  supportedBrowsers: string[];
  updatedBy: string | null;
  updatedAt: string | null;
  revision: number;
}

interface SttModelListResult {
  ok: boolean;
  statusCode: number;
  latencyMs: number;
  host: string;
  models: string[];
  totalModelsCount: number;
  errorCode: string;
  errorMessage: string;
}

interface SttProbeResult {
  ok: boolean;
  statusCode: number;
  latencyMs: number;
  host: string;
  requestedModel: string;
  supportsVerboseJson: boolean;
  supportsSegments: boolean;
  supportsWords: boolean;
  preview: string;
  errorCode: string;
  errorMessage: string;
}

interface YtDlpProbeResult {
  ok: boolean;
  message: string;
}

interface SttPreset {
  readonly id: string;
  readonly label: string;
  readonly baseUrl: string;
  readonly model: string;
}

const STT_PRESETS: readonly SttPreset[] = [
  {
    id: 'groq',
    label: 'Groq',
    baseUrl: 'https://api.groq.com/openai/v1',
    model: 'whisper-large-v3-turbo',
  },
  {
    id: 'openai',
    label: 'OpenAI',
    baseUrl: 'https://api.openai.com/v1',
    model: 'whisper-1',
  },
  {
    id: 'local',
    label: 'Local',
    baseUrl: 'http://localhost:8000/v1',
    model: 'whisper-1',
  },
];

@Component({
  selector: 'app-admin-dictation-settings-page',
  standalone: true,
  imports: [
    TranslocoDirective,
    FormsModule,
    NgSelectComponent,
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
            {{ t('adminDictationSettings.title') }}
          </h1>
          <p class="mt-1 text-sm leading-5 text-[var(--color-on-surface-muted)]">
            {{ t('adminDictationSettings.subtitle') }}
          </p>
        </div>
        <button
          type="button"
          [disabled]="loading() || busy()"
          (click)="load()"
          class="inline-flex min-h-10 items-center gap-2 rounded-xl border border-[var(--color-outline)] bg-[var(--color-surface-bright)] px-4 py-2 text-sm font-semibold text-[var(--color-on-surface)] hover:bg-[var(--color-surface-muted)] disabled:opacity-50"
        >
          <app-stroke-icon name="refresh" iconClass="h-4 w-4 text-[var(--color-brand-600)]" />
          <span>{{ t('admin.dictation.refresh') }}</span>
        </button>
      </header>

      @if (loadError()) {
        <div class="banner-error flex items-center gap-2" role="alert">
          <app-stroke-icon name="alert-circle" iconClass="h-4 w-4 shrink-0" />
          <span>{{ t('adminDictationSettings.loadError') }}</span>
        </div>
      }

      @if (settings(); as cfg) {
        <!-- Readiness Summary Strip -->
        <section
          class="admin-surface-card flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 shadow-[var(--shadow-admin-surface)]"
        >
          <div class="flex items-center gap-3">
            <span
              class="grid h-10 w-10 shrink-0 place-items-center rounded-xl"
              [class.bg-[var(--color-success-50)]]="cfg.sttConfigured"
              [class.text-[var(--color-success-700)]]="cfg.sttConfigured"
              [class.bg-[var(--color-warning-50)]]="!cfg.sttConfigured"
              [class.text-[var(--color-warning-700)]]="!cfg.sttConfigured"
            >
              <app-stroke-icon
                [name]="cfg.sttConfigured ? 'check' : 'alert-circle'"
                iconClass="h-5 w-5"
              />
            </span>
            <div>
              <h2 class="font-display text-sm font-bold sm:text-base">
                {{
                  t(
                    cfg.sttConfigured
                      ? 'adminDictationSettings.summaryReady'
                      : 'adminDictationSettings.summaryNeedsSetup'
                  )
                }}
              </h2>
              <p class="text-xs text-[var(--color-on-surface-muted)] tabular-nums">
                @if (formattedUpdatedAt(); as updated) {
                  {{ t('adminDictationSettings.lastUpdated', { time: updated }) }}
                } @else {
                  {{ t('adminDictationSettings.summaryDefaultHint') }}
                }
              </p>
            </div>
          </div>

          <div class="flex flex-wrap items-center gap-2">
            <span
              class="inline-flex max-w-full items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold"
              [class.bg-[var(--color-success-50)]]="cfg.sttConfigured"
              [class.text-[var(--color-success-700)]]="cfg.sttConfigured"
              [class.bg-[var(--color-warning-50)]]="!cfg.sttConfigured"
              [class.text-[var(--color-warning-700)]]="!cfg.sttConfigured"
            >
              <span class="h-1.5 w-1.5 shrink-0 rounded-full bg-current"></span>
              <span class="max-w-56 truncate">
                {{ t('adminDictationSettings.summarySttLabel') }}:
                {{ cfg.sttConfigured ? cfg.sttModel : t('adminDictationSettings.stt.statusMissing') }}
              </span>
            </span>
            <span
              class="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold"
              [class.bg-[var(--color-success-50)]]="cfg.forcedAlignmentEnabled"
              [class.text-[var(--color-success-700)]]="cfg.forcedAlignmentEnabled"
              [class.bg-[var(--color-surface-muted)]]="!cfg.forcedAlignmentEnabled"
              [class.text-[var(--color-on-surface-muted)]]="!cfg.forcedAlignmentEnabled"
            >
              <span class="h-1.5 w-1.5 shrink-0 rounded-full bg-current"></span>
              <span>
                {{
                  t(
                    cfg.forcedAlignmentEnabled
                      ? 'adminDictationSettings.summaryAlignOn'
                      : 'adminDictationSettings.summaryAlignOff'
                  )
                }}
              </span>
            </span>
          </div>
        </section>

        <!-- Card 1: Speech Recognition -->
        <section
          class="admin-surface-card p-5 shadow-[var(--shadow-admin-surface)]"
          aria-labelledby="dict-stt-heading"
        >
          <div
            class="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-[var(--hairline)] pb-3.5"
          >
            <div>
              <h2 id="dict-stt-heading" class="font-display text-base font-bold sm:text-lg">
                {{ t('adminDictationSettings.stt.title') }}
              </h2>
              <p class="mt-0.5 text-xs leading-5 text-[var(--color-on-surface-muted)]">
                {{ t('adminDictationSettings.stt.hint') }}
              </p>
            </div>
            <span
              class="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold"
              [class.bg-[var(--color-success-50)]]="cfg.sttConfigured"
              [class.text-[var(--color-success-700)]]="cfg.sttConfigured"
              [class.bg-[var(--color-warning-50)]]="!cfg.sttConfigured"
              [class.text-[var(--color-warning-700)]]="!cfg.sttConfigured"
            >
              <app-stroke-icon
                [name]="cfg.sttConfigured ? 'check' : 'alert-circle'"
                iconClass="h-3.5 w-3.5"
              />
              <span>{{ sttStatusLabel() }}</span>
            </span>
          </div>

          <!-- Quick Provider Presets -->
          <div class="mb-3.5 flex flex-wrap items-center gap-1.5">
            <span class="mr-1 text-xs font-medium text-[var(--color-on-surface-muted)]">
              {{ t('adminDictationSettings.stt.presets') }}:
            </span>
            @for (preset of sttPresets; track preset.id) {
              <button
                type="button"
                (click)="applySttPreset(preset)"
                [disabled]="busy()"
                class="inline-flex items-center rounded-full border px-3 py-1 text-xs font-semibold transition-colors disabled:opacity-50"
                [class.border-[var(--color-brand-400)]]="sttBaseUrl().trim() === preset.baseUrl"
                [class.bg-[var(--color-brand-50)]]="sttBaseUrl().trim() === preset.baseUrl"
                [class.text-[var(--color-brand-700)]]="sttBaseUrl().trim() === preset.baseUrl"
                [class.border-[var(--hairline-strong)]]="sttBaseUrl().trim() !== preset.baseUrl"
                [class.bg-[var(--color-surface)]]="sttBaseUrl().trim() !== preset.baseUrl"
                [class.text-[var(--color-on-surface)]]="sttBaseUrl().trim() !== preset.baseUrl"
              >
                {{ preset.label }}
              </button>
            }
          </div>

          <div class="grid items-end gap-3.5 md:grid-cols-12">
            <label class="text-sm md:col-span-4" for="dict-stt-base-url">
              <span class="mb-1.5 flex min-h-6 items-center font-semibold">
                {{ t('adminDictationSettings.stt.baseUrl') }}
              </span>
              <input
                id="dict-stt-base-url"
                class="field-control w-full text-sm"
                type="url"
                maxlength="300"
                autocomplete="off"
                spellcheck="false"
                placeholder="https://api.groq.com/openai/v1"
                [disabled]="busy()"
                [ngModel]="sttBaseUrl()"
                (ngModelChange)="onSttBaseUrlChange($event)"
              />
            </label>

            <div class="text-sm md:col-span-5">
              <div class="mb-1.5 flex min-h-6 items-center justify-between gap-2">
                <label for="dict-stt-model" class="font-semibold">
                  {{ t('adminDictationSettings.stt.model') }}
                </label>
                <div class="flex items-center gap-1">
                  @if (fetchedModels().length) {
                    <button
                      type="button"
                      (click)="fetchedModels.set([])"
                      [disabled]="busy()"
                      class="rounded-lg px-2 py-0.5 text-xs font-medium text-[var(--color-on-surface-muted)] hover:bg-[var(--color-surface-muted)] hover:text-[var(--color-on-surface)]"
                    >
                      {{ t('adminDictationSettings.stt.manualEntry') }}
                    </button>
                  }
                  <button
                    type="button"
                    (click)="fetchModels()"
                    [disabled]="fetchingModels() || busy()"
                    class="inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-xs font-semibold text-[var(--color-brand-600)] hover:bg-[var(--color-brand-50)] hover:text-[var(--color-brand-700)] disabled:opacity-50"
                  >
                    <app-stroke-icon name="refresh" iconClass="h-3.5 w-3.5" />
                    <span>{{
                      t(
                        fetchingModels()
                          ? 'adminDictationSettings.stt.fetchingModels'
                          : 'adminDictationSettings.stt.fetchModels'
                      )
                    }}</span>
                  </button>
                </div>
              </div>
              @if (fetchedModels().length) {
                <ng-select
                  labelForId="dict-stt-model"
                  appDropdownDefaults
                  [items]="fetchedModels()"
                  [searchable]="true"
                  [addTag]="false"
                  [clearable]="false"
                  [disabled]="busy()"
                  [notFoundText]="t('adminDictationSettings.notFound')"
                  [placeholder]="t('adminDictationSettings.stt.selectModel')"
                  [ngModel]="sttModel()"
                  (ngModelChange)="sttModel.set($event || '')"
                />
              } @else {
                <input
                  id="dict-stt-model"
                  class="field-control w-full text-sm"
                  type="text"
                  maxlength="120"
                  autocomplete="off"
                  spellcheck="false"
                  placeholder="whisper-large-v3-turbo"
                  [disabled]="busy()"
                  [ngModel]="sttModel()"
                  (ngModelChange)="sttModel.set($event)"
                />
              }
            </div>

            <div class="text-sm md:col-span-3">
              <label for="dict-stt-api-key" class="mb-1.5 flex min-h-6 items-center font-semibold">
                {{ t('adminDictationSettings.stt.apiKey') }}
              </label>
              <div class="field flex min-h-11 items-center gap-2 px-3">
                <input
                  id="dict-stt-api-key"
                  class="w-full min-w-0 border-0 bg-transparent py-2 text-sm text-[var(--color-on-surface)] shadow-none outline-none"
                  [type]="showApiKey() ? 'text' : 'password'"
                  maxlength="500"
                  autocomplete="new-password"
                  spellcheck="false"
                  [disabled]="busy()"
                  [placeholder]="
                    cfg.sttApiKeyConfigured
                      ? t('adminDictationSettings.stt.keepKeyPlaceholder')
                      : 'gsk_...'
                  "
                  [ngModel]="sttApiKey()"
                  (ngModelChange)="sttApiKey.set($event)"
                />
                <button
                  type="button"
                  (click)="showApiKey.set(!showApiKey())"
                  [attr.aria-label]="
                    t(showApiKey() ? 'adminDictationSettings.hideKey' : 'adminDictationSettings.showKey')
                  "
                  class="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-[var(--color-on-surface-muted)] hover:bg-[var(--color-surface-muted)] hover:text-[var(--color-on-surface)]"
                >
                  <app-stroke-icon
                    [name]="showApiKey() ? 'eye-off' : 'eye'"
                    iconClass="h-4 w-4"
                  />
                </button>
              </div>
            </div>
          </div>

          @if (sttProbe(); as probe) {
            <div
              class="mt-4 rounded-xl border px-4 py-3 text-xs leading-5"
              [class.border-[var(--color-success-200)]]="probe.ok"
              [class.bg-[var(--color-success-50)]]="probe.ok"
              [class.text-[var(--color-success-700)]]="probe.ok"
              [class.border-[var(--color-danger-200)]]="!probe.ok"
              [class.bg-[var(--color-danger-50)]]="!probe.ok"
              [class.text-[var(--color-danger-600)]]="!probe.ok"
              role="status"
            >
              <div class="flex flex-wrap items-center justify-between gap-2 font-semibold">
                <span>
                  {{
                    probe.ok
                      ? t('adminDictationSettings.stt.probeOk')
                      : t('adminDictationSettings.stt.probeFail')
                  }}
                  @if (probe.requestedModel) {
                    · {{ probe.requestedModel }}
                  }
                </span>
                @if (probe.latencyMs) {
                  <span class="tabular-nums">{{ probe.latencyMs }} ms</span>
                }
              </div>
              @if (!probe.ok && probe.errorMessage) {
                <p class="mt-1">{{ probe.errorMessage }}</p>
              }
            </div>
          }

          <div
            class="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--hairline)] pt-3.5"
          >
            <div>
              @if (cfg.sttHasDbOverride) {
                <button
                  type="button"
                  (click)="resetStt()"
                  [disabled]="busy()"
                  class="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-[var(--color-danger-200)] bg-[var(--color-danger-50)] px-3 py-1.5 text-xs font-semibold text-[var(--color-danger-600)] hover:bg-[var(--color-danger-100)] disabled:opacity-50"
                >
                  <app-stroke-icon name="refresh" iconClass="h-3.5 w-3.5" />
                  <span>{{ t('adminDictationSettings.resetDefault') }}</span>
                </button>
              } @else if (cfg.sttConfigured) {
                <span
                  class="inline-flex items-center gap-1.5 rounded-full bg-[var(--color-surface-muted)] px-3 py-1 text-xs font-medium text-[var(--color-on-surface-muted)]"
                >
                  <app-stroke-icon
                    name="check"
                    iconClass="h-3.5 w-3.5 text-[var(--color-success-700)]"
                  />
                  <span>{{ t('adminDictationSettings.usingSystemDefault') }}</span>
                </span>
              }
            </div>
            <div class="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                (click)="testStt()"
                [disabled]="busy() || testingStt()"
                class="inline-flex min-h-10 items-center gap-2 rounded-xl border border-[var(--color-outline)] bg-[var(--color-surface-bright)] px-3.5 py-2 text-sm font-semibold text-[var(--color-on-surface)] hover:border-[var(--color-brand-400)] hover:bg-[var(--color-brand-50)] hover:text-[var(--color-brand-700)] disabled:opacity-50"
              >
                <app-stroke-icon name="sparkles" iconClass="h-4 w-4 text-[var(--color-brand-600)]" />
                <span>{{
                  t(
                    testingStt()
                      ? 'adminDictationSettings.stt.testing'
                      : 'adminDictationSettings.stt.testButton'
                  )
                }}</span>
              </button>
              <button
                type="button"
                class="btn-primary text-sm"
                (click)="saveStt()"
                [disabled]="busy() || testingStt() || !sttDirty()"
              >
                {{ t('adminDictationSettings.stt.saveButton') }}
              </button>
            </div>
          </div>
        </section>

        <!-- Card 2: Media Processing & Collapsible YouTube Options -->
        <section
          class="admin-surface-card p-5 shadow-[var(--shadow-admin-surface)]"
          aria-labelledby="dict-media-heading"
        >
          <div
            class="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-[var(--hairline)] pb-3.5"
          >
            <div>
              <h2 id="dict-media-heading" class="font-display text-base font-bold sm:text-lg">
                {{ t('adminDictationSettings.alignment.title') }}
              </h2>
              <p class="mt-0.5 text-xs leading-5 text-[var(--color-on-surface-muted)]">
                {{ t('adminDictationSettings.alignment.hint') }}
              </p>
            </div>
            <span
              class="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold"
              [class.bg-[var(--color-success-50)]]="cfg.forcedAlignmentModelPresent"
              [class.text-[var(--color-success-700)]]="cfg.forcedAlignmentModelPresent"
              [class.bg-[var(--color-info-50)]]="!cfg.forcedAlignmentModelPresent"
              [class.text-[var(--color-info-700)]]="!cfg.forcedAlignmentModelPresent"
            >
              <app-stroke-icon
                [name]="cfg.forcedAlignmentModelPresent ? 'check' : 'clock'"
                iconClass="h-3.5 w-3.5"
              />
              <span>{{
                t(
                  cfg.forcedAlignmentModelPresent
                    ? 'adminDictationSettings.alignment.modelReady'
                    : 'adminDictationSettings.alignment.modelPending'
                )
              }}</span>
            </span>
          </div>

          <!-- Alignment Toggle Switch -->
          <label
            class="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-[var(--hairline)] bg-[var(--color-surface)] px-4 py-3 text-sm transition-colors hover:border-[var(--color-brand-300)]"
          >
            <span class="font-medium leading-5">
              {{ t('adminDictationSettings.alignment.enableLabel') }}
            </span>
            <span class="relative inline-flex shrink-0 items-center">
              <input
                type="checkbox"
                role="switch"
                class="peer sr-only"
                [disabled]="busy()"
                [ngModel]="forcedAlignmentEnabled()"
                (ngModelChange)="forcedAlignmentEnabled.set($event)"
              />
              <span
                class="h-5 w-9 rounded-full bg-[var(--hairline-strong)] transition-colors peer-checked:bg-[var(--color-brand-500)] peer-focus-visible:ring-2 peer-focus-visible:ring-[var(--color-brand-500)] peer-focus-visible:ring-offset-2 peer-disabled:opacity-50"
              ></span>
              <span
                class="pointer-events-none absolute left-0.5 top-0.5 h-4 w-4 rounded-full bg-[var(--color-surface-bright)] shadow-sm transition-transform peer-checked:translate-x-4"
              ></span>
            </span>
          </label>

          <!-- Collapsible YouTube Advanced Options -->
          <div class="mt-3.5 rounded-xl border border-[var(--hairline)]">
            <button
              type="button"
              (click)="advancedOpen.set(!advancedOpen())"
              [attr.aria-expanded]="advancedOpen()"
              class="flex w-full items-center justify-between gap-3 px-4 py-3 text-left text-sm font-semibold text-[var(--color-on-surface)] transition-colors hover:bg-[var(--color-surface-muted)]/60"
            >
              <span class="flex items-center gap-2">
                <span>{{ t('adminDictationSettings.ytdlp.title') }}</span>
                @if (cfg.ytdlpHasDbOverride) {
                  <span
                    class="rounded-full bg-[var(--color-brand-50)] px-2.5 py-0.5 text-xs font-semibold text-[var(--color-brand-700)]"
                  >
                    {{ t('adminDictationSettings.ytdlp.customizedBadge') }}
                  </span>
                }
              </span>
              <app-stroke-icon
                name="chevron-down"
                [iconClass]="
                  'h-4 w-4 text-[var(--color-on-surface-muted)] transition-transform duration-200 ' +
                  (advancedOpen() ? 'rotate-180' : '')
                "
              />
            </button>

            @if (advancedOpen()) {
              <div class="border-t border-[var(--hairline)] p-4">
                <p class="mb-3.5 text-xs leading-5 text-[var(--color-on-surface-muted)]">
                  {{ t('adminDictationSettings.ytdlp.hint') }}
                </p>

                <div class="grid items-end gap-3.5 md:grid-cols-12">
                  <div class="text-sm md:col-span-4">
                    <label
                      for="dict-yt-browser"
                      class="mb-1.5 flex min-h-6 items-center font-semibold"
                    >
                      {{ t('adminDictationSettings.ytdlp.cookiesFromBrowser') }}
                    </label>
                    <ng-select
                      labelForId="dict-yt-browser"
                      appDropdownDefaults
                      [items]="cfg.supportedBrowsers"
                      [clearable]="true"
                      [searchable]="false"
                      [disabled]="busy()"
                      [placeholder]="t('adminDictationSettings.ytdlp.browserNone')"
                      [ngModel]="ytdlpCookiesFromBrowser()"
                      (ngModelChange)="ytdlpCookiesFromBrowser.set($event || null)"
                    />
                  </div>

                  <label class="text-sm md:col-span-8" for="dict-yt-cookies-file">
                    <span class="mb-1.5 flex min-h-6 items-center font-semibold">
                      {{ t('adminDictationSettings.ytdlp.cookiesFile') }}
                    </span>
                    <input
                      id="dict-yt-cookies-file"
                      class="field-control w-full text-sm"
                      type="text"
                      maxlength="500"
                      autocomplete="off"
                      spellcheck="false"
                      placeholder="./cookies.txt"
                      [disabled]="busy()"
                      [ngModel]="ytdlpCookiesFile()"
                      (ngModelChange)="ytdlpCookiesFile.set($event)"
                    />
                  </label>

                  <label class="text-sm md:col-span-4" for="dict-yt-proxy">
                    <span class="mb-1.5 flex min-h-6 items-center font-semibold">
                      {{ t('adminDictationSettings.ytdlp.proxy') }}
                    </span>
                    <input
                      id="dict-yt-proxy"
                      class="field-control w-full text-sm"
                      type="url"
                      maxlength="300"
                      autocomplete="off"
                      spellcheck="false"
                      placeholder="socks5://127.0.0.1:1080"
                      [disabled]="busy()"
                      [ngModel]="ytdlpProxy()"
                      (ngModelChange)="ytdlpProxy.set($event)"
                    />
                  </label>

                  <label class="text-sm md:col-span-4" for="dict-yt-pot">
                    <span class="mb-1.5 flex min-h-6 items-center font-semibold">
                      {{ t('adminDictationSettings.ytdlp.potProviderUrl') }}
                    </span>
                    <input
                      id="dict-yt-pot"
                      class="field-control w-full text-sm"
                      type="url"
                      maxlength="300"
                      autocomplete="off"
                      spellcheck="false"
                      placeholder="http://localhost:4416"
                      [disabled]="busy()"
                      [ngModel]="ytdlpPotProviderUrl()"
                      (ngModelChange)="ytdlpPotProviderUrl.set($event)"
                    />
                  </label>

                  <label class="text-sm md:col-span-4" for="dict-yt-clients">
                    <span class="mb-1.5 flex min-h-6 items-center font-semibold">
                      {{ t('adminDictationSettings.ytdlp.playerClients') }}
                    </span>
                    <input
                      id="dict-yt-clients"
                      class="field-control w-full text-sm"
                      type="text"
                      maxlength="120"
                      autocomplete="off"
                      spellcheck="false"
                      placeholder="tv,web_safari,mweb"
                      [disabled]="busy()"
                      [ngModel]="ytdlpPlayerClients()"
                      (ngModelChange)="ytdlpPlayerClients.set($event)"
                    />
                  </label>

                  <label class="text-sm md:col-span-4" for="dict-yt-sleep">
                    <span class="mb-1.5 flex min-h-6 items-center font-semibold">
                      {{ t('adminDictationSettings.ytdlp.sleepRequests') }}
                    </span>
                    <input
                      id="dict-yt-sleep"
                      class="field-control w-full text-sm tabular-nums"
                      type="number"
                      min="0"
                      max="10"
                      step="0.5"
                      [disabled]="busy()"
                      [ngModel]="ytdlpSleepRequests()"
                      (ngModelChange)="ytdlpSleepRequests.set(+$event || 0)"
                    />
                  </label>

                  <label
                    class="flex min-h-11 cursor-pointer items-center justify-between gap-3 rounded-xl border border-[var(--hairline)] bg-[var(--color-surface)] px-3.5 py-2.5 text-sm md:col-span-8"
                  >
                    <span class="font-medium">{{ t('adminDictationSettings.ytdlp.forceIpv4') }}</span>
                    <span class="relative inline-flex shrink-0 items-center">
                      <input
                        type="checkbox"
                        role="switch"
                        class="peer sr-only"
                        [disabled]="busy()"
                        [ngModel]="ytdlpForceIpv4()"
                        (ngModelChange)="ytdlpForceIpv4.set($event)"
                      />
                      <span
                        class="h-5 w-9 rounded-full bg-[var(--hairline-strong)] transition-colors peer-checked:bg-[var(--color-brand-500)] peer-focus-visible:ring-2 peer-focus-visible:ring-[var(--color-brand-500)] peer-focus-visible:ring-offset-2 peer-disabled:opacity-50"
                      ></span>
                      <span
                        class="pointer-events-none absolute left-0.5 top-0.5 h-4 w-4 rounded-full bg-[var(--color-surface-bright)] shadow-sm transition-transform peer-checked:translate-x-4"
                      ></span>
                    </span>
                  </label>
                </div>

                @if (ytdlpProbe(); as yProbe) {
                  <div
                    class="mt-3.5 rounded-xl border px-4 py-3 text-xs leading-5"
                    [class.border-[var(--color-success-200)]]="yProbe.ok"
                    [class.bg-[var(--color-success-50)]]="yProbe.ok"
                    [class.text-[var(--color-success-700)]]="yProbe.ok"
                    [class.border-[var(--color-warning-200)]]="!yProbe.ok"
                    [class.bg-[var(--color-warning-50)]]="!yProbe.ok"
                    [class.text-[var(--color-warning-700)]]="!yProbe.ok"
                    role="status"
                  >
                    {{ yProbe.message }}
                  </div>
                }
              </div>
            }
          </div>

          <div
            class="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--hairline)] pt-3.5"
          >
            <div>
              @if (cfg.ytdlpHasDbOverride) {
                <button
                  type="button"
                  (click)="resetYtDlp()"
                  [disabled]="busy()"
                  class="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-[var(--color-danger-200)] bg-[var(--color-danger-50)] px-3 py-1.5 text-xs font-semibold text-[var(--color-danger-600)] hover:bg-[var(--color-danger-100)] disabled:opacity-50"
                >
                  <app-stroke-icon name="refresh" iconClass="h-3.5 w-3.5" />
                  <span>{{ t('adminDictationSettings.resetDefault') }}</span>
                </button>
              }
            </div>
            <div class="flex flex-wrap items-center gap-2.5">
              @if (advancedOpen()) {
                <button
                  type="button"
                  (click)="testYtDlp()"
                  [disabled]="busy() || testingYtDlp()"
                  class="inline-flex min-h-10 items-center gap-2 rounded-xl border border-[var(--color-outline)] bg-[var(--color-surface-bright)] px-3.5 py-2 text-sm font-semibold text-[var(--color-on-surface)] hover:border-[var(--color-brand-400)] hover:bg-[var(--color-brand-50)] hover:text-[var(--color-brand-700)] disabled:opacity-50"
                >
                  <app-stroke-icon name="check" iconClass="h-4 w-4 text-[var(--color-brand-600)]" />
                  <span>{{
                    t(
                      testingYtDlp()
                        ? 'adminDictationSettings.ytdlp.testing'
                        : 'adminDictationSettings.ytdlp.testButton'
                    )
                  }}</span>
                </button>
              }
              <button
                type="button"
                class="btn-primary text-sm"
                (click)="saveMedia()"
                [disabled]="busy() || testingYtDlp() || !mediaDirty()"
              >
                {{ t('adminDictationSettings.ytdlp.saveButton') }}
              </button>
            </div>
          </div>
        </section>
      } @else if (loading()) {
        <div class="admin-surface-card p-10 text-center text-sm text-[var(--color-on-surface-muted)]">
          {{ t('admin.categories.loading') }}
        </div>
      }
    </section>
  `,
})
export class AdminDictationSettingsPage {
  private readonly http = inject(HttpClient);
  private readonly toast = inject(ToastService);
  private readonly i18n = inject(TranslocoService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly base = `${API_CONFIG.baseUrl}/admin/dictation-lessons/settings`;

  readonly sttPresets = STT_PRESETS;

  readonly settings = signal<DictationSettingsView | null>(null);
  readonly loading = signal(true);
  readonly loadError = signal(false);
  readonly busy = signal(false);
  readonly advancedOpen = signal(false);

  // STT form signals
  readonly sttBaseUrl = signal('');
  readonly sttModel = signal('');
  readonly sttApiKey = signal('');
  readonly showApiKey = signal(false);
  readonly fetchingModels = signal(false);
  readonly fetchedModels = signal<string[]>([]);
  readonly testingStt = signal(false);
  readonly sttProbe = signal<SttProbeResult | null>(null);

  // Media & YouTube form signals
  readonly forcedAlignmentEnabled = signal(true);
  readonly ytdlpCookiesFromBrowser = signal<string | null>(null);
  readonly ytdlpCookiesFile = signal('');
  readonly ytdlpProxy = signal('');
  readonly ytdlpPotProviderUrl = signal('');
  readonly ytdlpPlayerClients = signal('');
  readonly ytdlpForceIpv4 = signal(true);
  readonly ytdlpSleepRequests = signal(1);
  readonly testingYtDlp = signal(false);
  readonly ytdlpProbe = signal<YtDlpProbeResult | null>(null);

  readonly sttDirty = computed(() => {
    const cfg = this.settings();
    if (!cfg) return false;
    return (
      this.sttBaseUrl().trim() !== (cfg.sttBaseUrl ?? '').trim() ||
      this.sttModel().trim() !== (cfg.sttModel ?? '').trim() ||
      this.sttApiKey().trim().length > 0
    );
  });

  readonly mediaDirty = computed(() => {
    const cfg = this.settings();
    if (!cfg) return false;
    return (
      this.forcedAlignmentEnabled() !== cfg.forcedAlignmentEnabled ||
      (this.ytdlpCookiesFromBrowser() ?? '') !== (cfg.ytdlpCookiesFromBrowser ?? '') ||
      this.ytdlpCookiesFile().trim() !== (cfg.ytdlpCookiesFile ?? '').trim() ||
      this.ytdlpProxy().trim() !== (cfg.ytdlpProxy ?? '').trim() ||
      this.ytdlpPotProviderUrl().trim() !== (cfg.ytdlpPotProviderUrl ?? '').trim() ||
      this.ytdlpPlayerClients().trim() !== (cfg.ytdlpPlayerClients ?? '').trim() ||
      this.ytdlpForceIpv4() !== cfg.ytdlpForceIpv4 ||
      Number(this.ytdlpSleepRequests()) !== Number(cfg.ytdlpSleepRequests ?? 1)
    );
  });

  readonly formattedUpdatedAt = computed(() => {
    const raw = this.settings()?.updatedAt;
    if (!raw || !this.settings()?.updatedBy) return null;
    try {
      const lang = this.i18n.getActiveLang() === 'en' ? 'en-US' : 'vi-VN';
      return new Intl.DateTimeFormat(lang, {
        dateStyle: 'short',
        timeStyle: 'short',
      }).format(new Date(raw));
    } catch {
      return null;
    }
  });

  readonly sttStatusLabel = computed(() => {
    const cfg = this.settings();
    if (!cfg || !cfg.sttConfigured) {
      return this.i18n.translate('adminDictationSettings.stt.statusMissing');
    }
    if (cfg.sttLocalEndpoint && !cfg.sttApiKeyConfigured) {
      return this.i18n.translate('adminDictationSettings.stt.statusLocal');
    }
    return cfg.sttApiKeySource === 'DB'
      ? this.i18n.translate('adminDictationSettings.stt.statusDb')
      : this.i18n.translate('adminDictationSettings.stt.statusConfig');
  });

  constructor() {
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.loadError.set(false);
    this.http
      .get<ApiResponse<DictationSettingsView>>(this.base, {
        withCredentials: API_CONFIG.withCredentials,
      })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (res) => {
          this.loading.set(false);
          if (res.data) this.applyView(res.data, true);
        },
        error: () => {
          this.loading.set(false);
          this.loadError.set(true);
        },
      });
  }

  private applyView(view: DictationSettingsView, initial = false): void {
    this.settings.set(view);
    this.sttBaseUrl.set(view.sttBaseUrl ?? '');
    this.sttModel.set(view.sttModel ?? '');
    this.sttApiKey.set('');
    this.forcedAlignmentEnabled.set(view.forcedAlignmentEnabled);
    this.ytdlpCookiesFromBrowser.set(view.ytdlpCookiesFromBrowser || null);
    this.ytdlpCookiesFile.set(view.ytdlpCookiesFile ?? '');
    this.ytdlpProxy.set(view.ytdlpProxy ?? '');
    this.ytdlpPotProviderUrl.set(view.ytdlpPotProviderUrl ?? '');
    this.ytdlpPlayerClients.set(view.ytdlpPlayerClients ?? '');
    this.ytdlpForceIpv4.set(view.ytdlpForceIpv4);
    this.ytdlpSleepRequests.set(view.ytdlpSleepRequests ?? 1);
    if (initial && view.ytdlpHasDbOverride) {
      this.advancedOpen.set(true);
    }
  }

  applySttPreset(preset: SttPreset): void {
    this.sttBaseUrl.set(preset.baseUrl);
    this.sttModel.set(preset.model);
    this.fetchedModels.set([]);
    this.sttProbe.set(null);
  }

  onSttBaseUrlChange(value: string): void {
    this.sttBaseUrl.set(value);
    if (this.fetchedModels().length) {
      this.fetchedModels.set([]);
    }
  }

  fetchModels(): void {
    if (this.fetchingModels()) return;
    this.fetchingModels.set(true);
    this.http
      .post<ApiResponse<SttModelListResult>>(
        `${this.base}/fetch-models`,
        {
          sttBaseUrl: this.sttBaseUrl().trim() || null,
          sttApiKey: this.sttApiKey().trim() || null,
        },
        { withCredentials: API_CONFIG.withCredentials },
      )
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (res) => {
          this.fetchingModels.set(false);
          const data = res.data;
          if (data?.ok && data.models.length) {
            this.fetchedModels.set(data.models);
            if (!this.sttModel().trim() || !data.models.includes(this.sttModel().trim())) {
              this.sttModel.set(data.models[0]);
            }
            this.toast.success(
              this.i18n.translate('adminDictationSettings.stt.modelsLoaded', {
                count: data.models.length,
              }),
            );
          } else {
            this.fetchedModels.set([]);
            this.toast.error(
              data?.errorMessage || this.i18n.translate('adminDictationSettings.stt.modelsFailed'),
            );
          }
        },
        error: (err) => {
          this.fetchingModels.set(false);
          this.toast.error(
            err?.error?.message || this.i18n.translate('adminDictationSettings.stt.modelsFailed'),
          );
        },
      });
  }

  testStt(): void {
    if (this.testingStt()) return;
    this.testingStt.set(true);
    this.sttProbe.set(null);
    this.http
      .post<ApiResponse<SttProbeResult>>(
        `${this.base}/test-stt`,
        {
          sttBaseUrl: this.sttBaseUrl().trim() || null,
          sttApiKey: this.sttApiKey().trim() || null,
          sttModel: this.sttModel().trim() || null,
        },
        { withCredentials: API_CONFIG.withCredentials },
      )
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (res) => {
          this.testingStt.set(false);
          if (res.data) {
            this.sttProbe.set(res.data);
            if (res.data.ok) {
              this.toast.success(this.i18n.translate('adminDictationSettings.stt.probeOk'));
            } else {
              this.toast.error(
                res.data.errorMessage || this.i18n.translate('adminDictationSettings.stt.probeFail'),
              );
            }
          }
        },
        error: (err) => {
          this.testingStt.set(false);
          this.toast.error(
            err?.error?.message || this.i18n.translate('adminDictationSettings.stt.probeFail'),
          );
        },
      });
  }

  saveStt(): void {
    const cfg = this.settings();
    if (!cfg || this.busy() || !this.sttDirty()) return;
    this.patch({
      sttBaseUrl: this.sttBaseUrl().trim(),
      sttModel: this.sttModel().trim(),
      sttApiKey: this.sttApiKey().trim() || null,
      expectedRevision: cfg.revision,
    });
  }

  resetStt(): void {
    const cfg = this.settings();
    if (!cfg || this.busy()) return;
    this.sttProbe.set(null);
    this.fetchedModels.set([]);
    this.patch({
      resetSttProvider: true,
      expectedRevision: cfg.revision,
    });
  }

  testYtDlp(): void {
    if (this.testingYtDlp()) return;
    this.testingYtDlp.set(true);
    this.ytdlpProbe.set(null);
    this.http
      .post<ApiResponse<YtDlpProbeResult>>(
        `${this.base}/test-ytdlp`,
        {
          ytdlpCookiesFile: this.ytdlpCookiesFile().trim(),
          ytdlpCookiesFromBrowser: this.ytdlpCookiesFromBrowser() ?? '',
          ytdlpPotProviderUrl: this.ytdlpPotProviderUrl().trim(),
        },
        { withCredentials: API_CONFIG.withCredentials },
      )
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (res) => {
          this.testingYtDlp.set(false);
          if (res.data) this.ytdlpProbe.set(res.data);
        },
        error: (err) => {
          this.testingYtDlp.set(false);
          this.toast.error(
            err?.error?.message || this.i18n.translate('adminDictationSettings.saveError'),
          );
        },
      });
  }

  saveMedia(): void {
    const cfg = this.settings();
    if (!cfg || this.busy() || !this.mediaDirty()) return;
    this.patch({
      forcedAlignmentEnabled: this.forcedAlignmentEnabled(),
      ytdlpCookiesFromBrowser: this.ytdlpCookiesFromBrowser() ?? '',
      ytdlpCookiesFile: this.ytdlpCookiesFile().trim(),
      ytdlpProxy: this.ytdlpProxy().trim(),
      ytdlpPotProviderUrl: this.ytdlpPotProviderUrl().trim(),
      ytdlpPlayerClients: this.ytdlpPlayerClients().trim(),
      ytdlpForceIpv4: this.ytdlpForceIpv4(),
      ytdlpSleepRequests: Number(this.ytdlpSleepRequests()),
      expectedRevision: cfg.revision,
    });
  }

  resetYtDlp(): void {
    const cfg = this.settings();
    if (!cfg || this.busy()) return;
    this.ytdlpProbe.set(null);
    this.patch({
      resetYtDlp: true,
      expectedRevision: cfg.revision,
    });
  }

  private patch(body: Record<string, unknown>): void {
    this.busy.set(true);
    this.http
      .patch<ApiResponse<DictationSettingsView>>(this.base, body, {
        withCredentials: API_CONFIG.withCredentials,
      })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (res) => {
          this.busy.set(false);
          if (res.data) this.applyView(res.data);
          this.toast.success(this.i18n.translate('adminDictationSettings.saved'));
        },
        error: (err) => {
          this.busy.set(false);
          this.toast.error(
            err?.error?.message || this.i18n.translate('adminDictationSettings.saveError'),
          );
        },
      });
  }
}
