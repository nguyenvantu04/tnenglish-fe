import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  HostListener,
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
import { AdminAiSummary } from '../../components/admin-ai-summary/admin-ai-summary';
import { AdminSettingsDraftGuard } from '../../components/admin-ai-summary/admin-settings-draft-guard';
import { AdminConfirmDialogComponent } from '../../components/admin-confirm-dialog/admin-confirm-dialog';

interface DictationSettingsView {
  sttBaseUrl: string;
  sttModel: string;
  sttConnectionId?: string;
  sttProviderHost: string;
  sttConfigured: boolean;
  sttProviderSource: 'DB' | 'CONFIG' | 'SHARED' | 'NONE';
  sttHasDbOverride: boolean;
  sttDefaultConfigured: boolean;
  sttApiKeyConfigured: boolean;
  sttApiKeySource: 'DB' | 'CONFIG' | 'SHARED' | 'NONE';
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

interface YtDlpProbeResult {
  ok: boolean;
  message: string;
}

@Component({
  selector: 'app-admin-dictation-settings-page',
  standalone: true,
  imports: [
    TranslocoDirective,
    FormsModule,
    NgSelectComponent,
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
        <app-admin-ai-summary
          [rows]="[
            {
              task: 'dictation.stt',
              source: cfg.sttProviderSource,
              configured: cfg.sttConfigured,
              model: cfg.sttModel,
              connectionId: cfg.sttConnectionId,
            },
          ]"
          [refreshKey]="cfg"
        />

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
                    <span class="font-medium">{{
                      t('adminDictationSettings.ytdlp.forceIpv4')
                    }}</span>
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
            class="tn-save-actions static z-auto mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--hairline)] pt-3.5"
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
        <div
          class="admin-surface-card p-10 text-center text-sm text-[var(--color-on-surface-muted)]"
        >
          {{ t('admin.categories.loading') }}
        </div>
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
export class AdminDictationSettingsPage {
  readonly leaveGuard = inject(AdminSettingsDraftGuard);
  private hasDraft(): boolean {
    return this.mediaDirty();
  }
  canLeave(): boolean | Promise<boolean> {
    return !this.busy() && (!this.hasDraft() || this.leaveGuard.confirm());
  }
  @HostListener('window:beforeunload', ['$event']) beforeUnload(event: BeforeUnloadEvent): void {
    if (this.hasDraft() || this.busy()) {
      event.preventDefault();
      event.returnValue = '';
    }
  }
  private readonly http = inject(HttpClient);
  private readonly toast = inject(ToastService);
  private readonly i18n = inject(TranslocoService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly base = `${API_CONFIG.baseUrl}/admin/dictation-lessons/settings`;

  readonly settings = signal<DictationSettingsView | null>(null);
  readonly loading = signal(true);
  readonly loadError = signal(false);
  readonly busy = signal(false);
  readonly advancedOpen = signal(false);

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

  constructor() {
    this.load();
  }

  async load(): Promise<void> {
    if (this.loading() && this.settings()) return;
    if (this.settings() && !(await this.canLeave())) return;
    if (this.destroyRef.destroyed) return;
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
    if (this.busy()) return;
    const keep = {
      media: this.mediaDirty() && !('forcedAlignmentEnabled' in body || 'resetYtDlp' in body),
    };
    const saved_forcedAlignmentEnabled = this.forcedAlignmentEnabled();
    const saved_ytdlpCookiesFromBrowser = this.ytdlpCookiesFromBrowser();
    const saved_ytdlpCookiesFile = this.ytdlpCookiesFile();
    const saved_ytdlpProxy = this.ytdlpProxy();
    const saved_ytdlpPotProviderUrl = this.ytdlpPotProviderUrl();
    const saved_ytdlpPlayerClients = this.ytdlpPlayerClients();
    const saved_ytdlpForceIpv4 = this.ytdlpForceIpv4();
    const saved_ytdlpSleepRequests = this.ytdlpSleepRequests();
    this.busy.set(true);
    this.http
      .patch<ApiResponse<DictationSettingsView>>(this.base, body, {
        withCredentials: API_CONFIG.withCredentials,
      })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (res) => {
          this.busy.set(false);
          if (res.data) {
            this.applyView(res.data);
            if (keep.media) this.forcedAlignmentEnabled.set(saved_forcedAlignmentEnabled);
            if (keep.media) this.ytdlpCookiesFromBrowser.set(saved_ytdlpCookiesFromBrowser);
            if (keep.media) this.ytdlpCookiesFile.set(saved_ytdlpCookiesFile);
            if (keep.media) this.ytdlpProxy.set(saved_ytdlpProxy);
            if (keep.media) this.ytdlpPotProviderUrl.set(saved_ytdlpPotProviderUrl);
            if (keep.media) this.ytdlpPlayerClients.set(saved_ytdlpPlayerClients);
            if (keep.media) this.ytdlpForceIpv4.set(saved_ytdlpForceIpv4);
            if (keep.media) this.ytdlpSleepRequests.set(saved_ytdlpSleepRequests);
          }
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
