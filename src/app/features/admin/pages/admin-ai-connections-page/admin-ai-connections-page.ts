import {
  ChangeDetectionStrategy,
  ViewChild,
  Component,
  DestroyRef,
  HostListener,
  inject,
  signal,
  computed,
} from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import {
  NgSelectComponent,
  NgOptionComponent,
  NgOptionTemplateDirective,
} from '@ng-select/ng-select';
import { DropdownDefaultsDirective } from '../../../../shared/directives/dropdown-defaults';
import { ToastService } from '../../../../shared/services/toast.service';
import { API_CONFIG } from '../../../../core/config/api.config';
import { AdminConfirmDialogComponent } from '../../components/admin-confirm-dialog/admin-confirm-dialog';
import { DialogModule } from 'primeng/dialog';
import { AiMonitoringPanel } from './ai-monitoring-panel';
import { AdminAiVoices } from './admin-ai-voices';
import { AdminAiAllowances } from '../../components/admin-ai-allowances/admin-ai-allowances';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { DOCUMENT, DatePipe, NgTemplateOutlet } from '@angular/common';
import { AiVoiceOption, GEMINI_PREBUILT_VOICES } from './ai-provider-options';
import { afterNextRender, Injector } from '@angular/core';

interface Connection {
  id: string;
  name: string;
  capability: string;
  baseUrl: string;
  model: string;
  createdAt: string;
  region?: string;
  voice?: string;
  agentName?: string;
}
interface Binding {
  task: string;
  connectionId: string | null;
  revision: number;
}
interface Registry {
  connections: Connection[];
  bindings: Binding[];
  enabled: boolean;
  taskCapabilities?: Record<string, string>;
}
interface ModelsResult {
  ok: boolean;
  latencyMs: number;
  models: string[];
  errorCode: string;
}
interface VoicesResult {
  ok: boolean;
  voices: AiVoiceOption[];
  nextPageToken: string;
  errorCode: string;
}
interface ProbeResult {
  ok: boolean;
  latencyMs: number;
  errorCode: string;
  verificationToken: string;
  expiresAt: string | null;
}
interface SavedProbeResult {
  ok: boolean;
  latencyMs: number;
  errorCode: string;
  checkedAt: string;
}
interface SavedCheck {
  ok: boolean;
  latencyMs?: number;
  checkedAt: string;
  errorKey: string;
}
interface Confirmation {
  title: string;
  message: string;
  confirmLabel: string;
  warning: string;
}

@Component({
  selector: 'app-admin-ai-connections-page',
  standalone: true,
  imports: [
    FormsModule,
    DatePipe,
    NgTemplateOutlet,
    TranslocoDirective,
    NgSelectComponent,
    NgOptionComponent,
    NgOptionTemplateDirective,
    DropdownDefaultsDirective,
    AdminConfirmDialogComponent,
    DialogModule,
    AiMonitoringPanel,
    AdminAiVoices,
    AdminAiAllowances,
    RouterLink,
  ],
  templateUrl: './admin-ai-connections-page.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AdminAiConnectionsPage {
  private readonly http = inject(HttpClient);
  private readonly route = inject(ActivatedRoute);
  private readonly document = inject(DOCUMENT);
  private readonly injector = inject(Injector);
  readonly focusedTask = signal('');
  hasFocusedTask(): boolean {
    return this.adminBindings().some((b) => b.task === this.focusedTask());
  }
  private focusAssignment(): void {
    afterNextRender(
      () => {
        const row = this.document.getElementById('ai-task-' + this.focusedTask());
        if (this.tab() !== 'bindings' || !row) return;
        row.scrollIntoView({ block: 'center', behavior: 'instant' });
        row.querySelector<HTMLElement>('[data-task-heading]')?.focus({ preventScroll: true });
      },
      { injector: this.injector },
    );
  }
  private readonly i18n = inject(TranslocoService);
  private readonly toast = inject(ToastService);
  private readonly destroy = inject(DestroyRef);
  private readonly url = `${API_CONFIG.baseUrl}/admin/ai-connections`;
  private confirmResolver: ((answer: boolean) => void) | null = null;
  private verificationToken = '';
  private expiryTimer?: ReturnType<typeof setTimeout>;
  readonly data = signal<Registry | null>(null);
  // LiveKit remains deployment-managed. Preserve server data; hide it only from AI administration.
  readonly adminConnections = computed(() =>
    (this.data()?.connections ?? []).filter((connection) => connection.capability !== 'LIVEKIT'),
  );
  readonly adminBindings = computed(() =>
    (this.data()?.bindings ?? []).filter((binding) =>
      binding.task !== 'speaking.livekit' && this.data()?.taskCapabilities?.[binding.task] !== 'LIVEKIT',
    ),
  );
  readonly busy = signal(false);
  readonly fetchingModels = signal(false);
  readonly fetchingVoices = signal(false);
  readonly voices = signal<AiVoiceOption[]>([]);
  readonly voicePageToken = signal('');
  readonly voicesLoaded = signal(false);
  readonly voiceError = signal('');
  private readonly voicePages = new Set<string>();
  private voiceOptionsCache?: {
    capability: string;
    voice: string;
    voices: AiVoiceOption[];
    options: AiVoiceOption[];
  };
  voiceOptions(): AiVoiceOption[] {
    const { capability, voice } = this.draft;
    const voices = this.voices();
    const cached = this.voiceOptionsCache;
    // ng-select must receive the same items reference until an actual input changes.
    // Rebuilding it on every render remaps the list and retriggers dropdown updates.
    if (cached?.capability === capability && cached.voice === voice && cached.voices === voices)
      return cached.options;
    const defaults = capability === 'TTS_GEMINI' ? GEMINI_PREBUILT_VOICES : [];
    const options = new Map([...defaults, ...voices].map((option) => [option.id, option]));
    if (voice && !options.has(voice))
      options.set(voice, { id: voice, name: voice, language: '', description: '' });
    const result = [...options.values()];
    this.voiceOptionsCache = { capability, voice, voices, options: result };
    return result;
  }
  readonly searchVoice = (term: string, voice: AiVoiceOption): boolean =>
    `${voice.name} ${voice.id} ${voice.language} ${voice.description}`
      .toLocaleLowerCase()
      .includes(term.toLocaleLowerCase());
  readonly addVoice = (term: string): AiVoiceOption | null => {
    const id = term.trim();
    return /^[A-Za-z0-9_-]{1,160}$/.test(id)
      ? { id, name: id, language: '', description: '' }
      : null;
  };
  officialEndpoint(): string {
    if (['TTS_GEMINI', 'REALTIME_GEMINI'].includes(this.draft.capability))
      return 'https://generativelanguage.googleapis.com';
    if (this.draft.capability === 'TTS_ELEVENLABS') return 'https://api.elevenlabs.io/v1';
    return '';
  }
  useOfficialEndpoint(): void {
    if (this.busy() || !this.officialEndpoint()) return;
    this.draft.baseUrl = this.officialEndpoint();
    this.invalidateProvider(true);
  }
  readonly testing = signal(false);
  readonly checkingId = signal('');
  readonly savedChecks = signal<Record<string, SavedCheck>>({});
  readonly models = signal<string[]>([]);
  readonly verified = signal(false);
  readonly probeResult = signal<ProbeResult | null>(null);
  readonly providerError = signal('');
  readonly error = signal('');
  readonly confirmation = signal<Confirmation | null>(null);
  @ViewChild(AdminAiVoices) private voicePanel?: AdminAiVoices;
  @ViewChild(AdminAiAllowances) private allowancePanel?: AdminAiAllowances;
  readonly tab = signal<'connections' | 'bindings' | 'voices' | 'monitoring' | 'allowances'>(
    'connections',
  );
  readonly editorOpen = signal(false);
  readonly featureGroup = signal('');
  readonly featureGroups = [
    { id: 'vocabulary', route: '/admin/vocabulary/lessons', statistics: '' },
    { id: 'dictation', route: '/admin/dictation/settings', statistics: '' },
    { id: 'shadowing', route: '/admin/shadowing/settings', statistics: '' },
    { id: 'speaking', route: '/admin/speaking/settings', statistics: '/admin/speaking/statistics' },
    { id: 'reading', route: '/admin/reading/lessons', statistics: '' },
    { id: 'writing', route: '/admin/writing/lessons', statistics: '' },
    { id: 'other', route: '', statistics: '' },
  ];
  private taskGroup(task: string): string {
    const prefix = task.split('.')[0];
    return this.featureGroups.some((group) => group.id === prefix) ? prefix : 'other';
  }
  readonly bindingGroups = computed(() =>
    this.featureGroups.map((group) => {
      const bindings = this.adminBindings().filter(
        (binding) => this.taskGroup(binding.task) === group.id,
      );
      return { ...group, bindings, assigned: bindings.filter((binding) => binding.connectionId).length };
    }).filter((group) => group.bindings.length > 0),
  );
  readonly visibleBindingGroups = computed(() =>
    this.bindingGroups().filter((group) => !this.featureGroup() || group.id === this.featureGroup()),
  );
  connectionGroups(id: string): string[] {
    return this.bindingGroups().filter((group) => group.bindings.some(
      (binding) => binding.connectionId?.toLowerCase() === id.toLowerCase(),
    )).map((group) => group.id);
  }
  readonly tabs = ['connections', 'bindings', 'voices', 'monitoring', 'allowances'] as const;
  readonly capabilities = [
    'TEXT_LLM',
    'STT_OPENAI',
    'REALTIME_GEMINI',
    'AZURE_PRONUNCIATION',
    'TTS_GEMINI',
    'TTS_ELEVENLABS',
  ];
  // Public Azure Speech region identifiers: learn.microsoft.com/azure/ai-services/speech-service/regions.
  readonly azureRegions = [
    'australiaeast',
    'brazilsouth',
    'canadacentral',
    'canadaeast',
    'centralindia',
    'centralus',
    'eastasia',
    'eastus',
    'eastus2',
    'francecentral',
    'germanywestcentral',
    'italynorth',
    'japaneast',
    'japanwest',
    'koreacentral',
    'northcentralus',
    'northeurope',
    'norwayeast',
    'qatarcentral',
    'southafricanorth',
    'southcentralus',
    'southeastasia',
    'swedencentral',
    'switzerlandnorth',
    'switzerlandwest',
    'uaenorth',
    'uksouth',
    'ukwest',
    'westcentralus',
    'westeurope',
    'westus',
    'westus2',
    'westus3',
  ];
  capabilityFilter = '';
  private emptyDraft() {
    return {
      name: '',
      baseUrl: '',
      model: '',
      apiKey: '',
      capability: 'TEXT_LLM',
      region: '',
      voice: '',
      apiSecret: '',
      agentName: '',
    };
  }
  private draftDirty(): boolean {
    return (
      this.draft.capability !== 'TEXT_LLM' ||
      Object.entries(this.draft).some(([key, value]) => key !== 'capability' && value.length > 0)
    );
  }
  hasModel(): boolean {
    return this.draft.capability !== 'AZURE_PRONUNCIATION';
  }
  hasModelList(): boolean {
    return ['TEXT_LLM', 'STT_OPENAI', 'REALTIME_GEMINI', 'TTS_GEMINI', 'TTS_ELEVENLABS'].includes(
      this.draft.capability,
    );
  }
  hasVoice(): boolean {
    return ['TTS_GEMINI', 'TTS_ELEVENLABS'].includes(this.draft.capability);
  }
  probeReady(): boolean {
    return (
      this.candidateReady() &&
      (!this.hasModel() || Boolean(this.draft.model.trim())) &&
      (!this.hasVoice() || Boolean(this.draft.voice.trim()))
    );
  }
  changeCapability(): void {
    // Preserve all draft fields when switching type. Backend canonicalizes irrelevant fields.
    // A model carried across types must pass the new protocol check, never inherit verification.
    this.invalidateProvider(true);
  }
  compatibleConnections(task: string): Connection[] {
    const capability = this.data()?.taskCapabilities?.[task];
    return this.adminConnections().filter((c) =>
      capability
        ? c.capability === capability
        : c.capability === 'TEXT_LLM' &&
          [
            'reading.explanation',
            'writing.grading',
            'vocabulary.context-reading',
            'vocabulary.word-lookup',
            'speaking.text',
          ].includes(task),
    );
  }
  search = '';
  filteredConnections(): Connection[] {
    const query = this.search.trim().toLocaleLowerCase();
    return this.adminConnections().filter(
      (c) =>
        (!this.featureGroup() || this.connectionGroups(c.id).includes(this.featureGroup())) &&
        (!this.capabilityFilter || c.capability === this.capabilityFilter) &&
        (!query || `${c.name} ${c.model} ${c.baseUrl}`.toLocaleLowerCase().includes(query)),
    );
  }
  assignmentCount(id: string): number {
    return this.adminBindings().filter((b) => b.connectionId?.toLowerCase() === id.toLowerCase()).length;
  }
  assignedTasks(): number {
    return this.adminBindings().filter((b) => b.connectionId).length;
  }
  openEditor(connection?: Connection): void {
    if (this.busy() || connection?.capability === 'LIVEKIT') return;
    this.invalidateProvider(true);
    this.draft = connection
      ? {
          ...this.emptyDraft(),
          name: connection.name,
          baseUrl: connection.baseUrl,
          model: connection.model,
          capability: connection.capability,
          region: connection.region ?? '',
          voice: connection.voice ?? '',
          agentName: connection.agentName ?? '',
        }
      : this.emptyDraft();
    this.editorOpen.set(true);
  }
  async closeEditor(): Promise<void> {
    if (this.busy() || this.confirmation()) return;
    if (this.draftDirty() && !(await this.ask('leaveTitle', 'leaveConfirm', 'discard'))) return;
    if (this.destroy.destroyed) return;
    this.draft = this.emptyDraft();
    this.invalidateProvider(true);
    this.editorOpen.set(false);
  }
  async switchTab(
    tab: 'connections' | 'bindings' | 'voices' | 'monitoring' | 'allowances',
  ): Promise<void> {
    if (this.allowancePanel && !this.allowancePanel.canLeave()) return;
    if (this.voicePanel && !(await this.voicePanel.canLeave())) return;
    this.tab.set(tab);
  }
  @HostListener('document:keydown.escape', ['$event']) editorEscape(event: Event): void {
    if (
      !this.editorOpen() ||
      this.confirmation() ||
      event.defaultPrevented ||
      document.querySelector('.ng-dropdown-panel')
    )
      return;
    event.preventDefault();
    void this.closeEditor();
  }
  draft = this.emptyDraft();
  selected: Record<string, string> = {};
  readonly addModel = (term: string): string | null => {
    const value = term.trim();
    return value && value.length <= 160 && !/[\u0000-\u001f\u007f]/.test(value) ? value : null;
  };

  constructor() {
    this.route.queryParamMap.pipe(takeUntilDestroyed(this.destroy)).subscribe((params) => {
      const task = params.get('task') ?? '';
      this.focusedTask.set(
        task !== 'speaking.livekit' && /^[a-z][a-z0-9-]*\.[a-z][a-z0-9-]*$/.test(task) ? task : '',
      );
      if (this.focusedTask() || params.get('tab') === 'bindings') {
        this.featureGroup.set('');
        this.tab.set('bindings');
      }
      this.focusAssignment();
    });
    this.destroy.onDestroy(() => {
      clearTimeout(this.expiryTimer);
      this.confirmResolver?.(false);
      // Keep provider credentials in component memory only, never storage or route state.
      this.draft.apiKey = '';
      this.draft.apiSecret = '';
      this.verificationToken = '';
    });
    void this.load();
  }

  dirty(): boolean {
    return (
      this.draftDirty() ||
      this.adminBindings().some((b) => (this.selected[b.task] || null) !== b.connectionId)
    );
  }
  async canLeave(): Promise<boolean> {
    if (this.allowancePanel && !this.allowancePanel.canLeave()) return false;
    if (this.busy()) return false;
    if (this.voicePanel && !(await this.voicePanel.canLeave())) return false;
    return !this.dirty() || this.ask('leaveTitle', 'leaveConfirm', 'discard');
  }
  @HostListener('window:beforeunload', ['$event']) beforeUnload(event: BeforeUnloadEvent): void {
    if (this.dirty() || this.busy()) {
      event.preventDefault();
      event.returnValue = '';
    }
  }
  private ask(
    title: string,
    message: string,
    confirmLabel: string,
    warning = '',
  ): Promise<boolean> {
    if (this.confirmation()) return Promise.resolve(false);
    this.confirmation.set({
      title: this.i18n.translate('adminAi.' + title),
      message: this.i18n.translate('adminAi.' + message),
      confirmLabel: this.i18n.translate('adminAi.' + confirmLabel),
      warning: warning ? this.i18n.translate('adminAi.' + warning) : '',
    });
    return new Promise((resolve) => {
      this.confirmResolver = resolve;
    });
  }
  answerConfirmation(answer: boolean): void {
    const resolve = this.confirmResolver;
    this.confirmResolver = null;
    this.confirmation.set(null);
    resolve?.(answer);
  }

  async load(): Promise<void> {
    if (this.voicePanel) {
      await this.voicePanel.refresh();
      return;
    }
    if (this.busy() || (this.dirty() && !(await this.ask('refresh', 'refreshConfirm', 'discard'))))
      return;
    if (this.destroy.destroyed || this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    this.http
      .get<Registry>(this.url)
      .pipe(takeUntilDestroyed(this.destroy))
      .subscribe({
        next: (value) => {
          this.data.set(value);
          this.selected = Object.fromEntries(
            value.bindings.map((b) => [b.task, b.connectionId ?? '']),
          );
          this.draft = this.emptyDraft();
          this.invalidateProvider(true);
          this.editorOpen.set(false);
          this.busy.set(false);
          this.focusAssignment();
        },
        error: () => {
          this.error.set('unavailable');
          this.busy.set(false);
        },
      });
  }

  invalidateProvider(clearModels = false): void {
    clearTimeout(this.expiryTimer);
    this.verificationToken = '';
    this.verified.set(false);
    this.probeResult.set(null);
    this.providerError.set('');
    if (clearModels) {
      this.models.set([]);
      this.voices.set([]);
      this.voicePageToken.set('');
      this.voicesLoaded.set(false);
      this.voiceError.set('');
      this.voicePages.clear();
    }
  }
  typedBackendReady(): boolean {
    return Boolean(this.data()?.taskCapabilities);
  }
  candidateReady(): boolean {
    if (!this.capabilities.includes(this.draft.capability)) return false;
    if (this.draft.capability !== 'TEXT_LLM' && !this.typedBackendReady()) return false;
    return Boolean(
      (this.draft.capability === 'AZURE_PRONUNCIATION'
        ? this.draft.region.trim()
        : this.draft.baseUrl.trim()) && this.draft.apiKey.trim(),
    );
  }
  fetchModels(): void {
    if (this.busy() || !this.candidateReady() || !this.hasModelList()) return;
    this.busy.set(true);
    this.fetchingModels.set(true);
    this.providerError.set('');
    this.models.set([]);
    this.http
      .post<ModelsResult>(`${this.url}/fetch-models`, {
        ...this.draft,
      })
      .pipe(takeUntilDestroyed(this.destroy))
      .subscribe({
        next: (result) => {
          this.busy.set(false);
          this.fetchingModels.set(false);
          if (result.ok && result.models.length) {
            this.models.set(result.models);
            this.toast.success(
              this.i18n.translate('adminAi.modelsLoaded', { count: result.models.length }),
            );
          } else {
            this.providerError.set(this.providerErrorKey(result.errorCode));
          }
        },
        error: (error: HttpErrorResponse) => {
          this.busy.set(false);
          this.fetchingModels.set(false);
          this.providerError.set(this.httpErrorKey(error));
        },
      });
  }
  fetchVoices(more = false): void {
    if (this.busy() || !this.candidateReady() || !this.hasVoice()) return;
    const pageToken = more ? this.voicePageToken() : '';
    if (more && !pageToken) return;
    if (!more) {
      this.voices.set([]);
      this.voicePageToken.set('');
      this.voicesLoaded.set(false);
      this.voicePages.clear();
    }
    this.busy.set(true);
    this.fetchingVoices.set(true);
    this.voiceError.set('');
    this.http
      .post<VoicesResult>(`${this.url}/fetch-voices`, { candidate: { ...this.draft }, pageToken })
      .pipe(takeUntilDestroyed(this.destroy))
      .subscribe({
        next: (result) => {
          this.busy.set(false);
          this.fetchingVoices.set(false);
          if (!result.ok) {
            this.voiceError.set(this.providerErrorKey(result.errorCode));
            return;
          }
          this.voicePages.add(pageToken);
          this.voices.set(
            [...new Map([...this.voices(), ...result.voices].map((v) => [v.id, v])).values()].slice(
              0,
              2000,
            ),
          );
          this.voicePageToken.set(
            this.voicePages.has(result.nextPageToken) || this.voices().length >= 2000
              ? ''
              : result.nextPageToken,
          );
          this.voicesLoaded.set(true);
        },
        error: (error: HttpErrorResponse) => {
          this.busy.set(false);
          this.fetchingVoices.set(false);
          this.voiceError.set(
            error.status === 404 || error.status === 405
              ? 'voiceListUnavailable'
              : this.httpErrorKey(error),
          );
        },
      });
  }
  async testConnection(): Promise<void> {
    if (this.busy() || !this.probeReady()) return;
    if (!(await this.ask('testConnection', 'probeConfirm', 'testConnection', 'probeCost'))) return;
    if (this.destroy.destroyed || this.busy()) return;
    this.invalidateProvider();
    this.busy.set(true);
    this.testing.set(true);
    this.http
      .post<ProbeResult>(`${this.url}/test-connection`, {
        ...this.draft,
      })
      .pipe(takeUntilDestroyed(this.destroy))
      .subscribe({
        next: (result) => {
          this.busy.set(false);
          this.testing.set(false);
          if (result.ok && result.verificationToken && result.expiresAt) {
            const remaining = Date.parse(result.expiresAt) - Date.now();
            if (!Number.isFinite(remaining) || remaining <= 0) {
              this.providerError.set('verificationExpired');
              return;
            }
            this.verificationToken = result.verificationToken;
            this.verified.set(true);
            this.probeResult.set(result);
            this.expiryTimer = setTimeout(() => {
              this.invalidateProvider();
              this.providerError.set('verificationExpired');
            }, remaining);
            this.toast.success(this.i18n.translate('adminAi.probeOk', { ms: result.latencyMs }));
          } else {
            this.providerError.set(this.providerErrorKey(result.errorCode));
          }
        },
        error: (error: HttpErrorResponse) => {
          this.busy.set(false);
          this.testing.set(false);
          this.providerError.set(this.httpErrorKey(error));
        },
      });
  }
  async checkSavedConnection(connection: Connection): Promise<void> {
    if (this.busy() || this.confirmation() || connection.capability === 'LIVEKIT') return;
    const answer = this.ask('testConnection', 'savedProbeConfirm', 'testConnection', 'probeCost');
    this.confirmation.update(
      (value) =>
        value && {
          ...value,
          message: this.i18n.translate('adminAi.savedProbeConfirm', { name: connection.name }),
        },
    );
    if (!(await answer) || this.destroy.destroyed || this.busy()) return;
    this.busy.set(true);
    this.checkingId.set(connection.id);
    this.http
      .post<SavedProbeResult>(
        `${this.url}/${encodeURIComponent(connection.id)}/test-connection`,
        {},
      )
      .pipe(takeUntilDestroyed(this.destroy))
      .subscribe({
        next: (result) => {
          this.savedChecks.update((checks) => ({
            ...checks,
            [connection.id]: {
              ok: result.ok,
              latencyMs: result.latencyMs,
              checkedAt: result.checkedAt,
              errorKey: result.ok ? '' : this.providerErrorKey(result.errorCode),
            },
          }));
          this.checkingId.set('');
          this.busy.set(false);
        },
        error: (error: HttpErrorResponse) => {
          this.savedChecks.update((checks) => ({
            ...checks,
            [connection.id]: {
              ok: false,
              checkedAt: new Date().toISOString(),
              errorKey:
                error.status === 404 || error.status === 405
                  ? 'recheckUnavailable'
                  : this.httpErrorKey(error),
            },
          }));
          this.checkingId.set('');
          this.busy.set(false);
        },
      });
  }
  private providerErrorKey(code: string): string {
    const known: Record<string, string> = {
      AUTH_FAILED: 'auth',
      NOT_FOUND: 'notFound',
      RATE_LIMITED: 'rateLimited',
      TIMEOUT: 'timeout',
      EMPTY_MODELS: 'emptyModels',
      EMPTY_RESPONSE: 'emptyResponse',
      INVALID_URL: 'invalid',
      MISSING_CONFIG: 'invalid',
      CAPABILITY_NOT_VERIFIED: 'capability',
      NOT_REALTIME_MODEL: 'capability',
      NO_REALTIME_MODELS: 'capability',
      NO_STT_MODELS: 'capability',
      UNSUPPORTED_FORMAT: 'segments',
      MISSING_SEGMENTS: 'segments',
      MODEL_LIST_UNAVAILABLE: 'modelListUnavailable',
      VOICE_LIST_UNAVAILABLE: 'voiceListUnavailable',
    };
    return known[code] ?? 'provider';
  }
  private httpErrorKey(error: HttpErrorResponse): string {
    if (error.status === 401 || error.status === 403) return 'access';
    if (error.status === 400) return 'invalid';
    if (error.status === 429) return 'busy';
    return 'backend';
  }

  create(): void {
    if (
      this.busy() ||
      !this.data() ||
      !this.verified() ||
      !this.verificationToken ||
      !this.draft.name.trim() ||
      !this.probeReady()
    )
      return;
    this.busy.set(true);
    this.error.set('');
    this.http
      .post<Connection>(this.url, { ...this.draft, verificationToken: this.verificationToken })
      .pipe(takeUntilDestroyed(this.destroy))
      .subscribe({
        next: (connection) => {
          this.data.update(
            (value) => value && { ...value, connections: [connection, ...value.connections] },
          );
          this.draft = this.emptyDraft();
          this.invalidateProvider(true);
          this.editorOpen.set(false);
          this.busy.set(false);
          this.toast.success(this.i18n.translate('adminAi.created'));
        },
        error: (error: HttpErrorResponse) => {
          if (error.status === 412) {
            this.invalidateProvider();
            this.providerError.set('verificationExpired');
          } else {
            this.error.set(error.status === 400 ? 'invalid' : 'unavailable');
          }
          this.busy.set(false);
        },
      });
  }
  changed(binding: Binding): boolean {
    return (this.selected[binding.task] || null) !== binding.connectionId;
  }
  async apply(binding: Binding): Promise<void> {
    if (this.busy() || !this.changed(binding) || this.confirmation()
      || !this.adminBindings().some((item) => item.task === binding.task)) return;
    const connectionId = this.selected[binding.task] || null;
    if (
      connectionId &&
      !this.compatibleConnections(binding.task).some((c) => c.id === connectionId)
    ) {
      this.error.set('capability');
      return;
    }
    const connectionName =
      this.data()?.connections.find((c) => c.id === connectionId)?.name ??
      this.i18n.translate('adminAi.legacy');
    const message = this.i18n.translate('adminAi.applyConfirm', {
      task: this.i18n.translate('adminAi.tasks.' + binding.task),
      connection: connectionName,
    });
    const answer = this.ask('apply', 'applyConfirm', 'apply');
    this.confirmation.update((value) => value && { ...value, message });
    if (
      !(await answer) ||
      this.destroy.destroyed ||
      this.busy() ||
      connectionId !== (this.selected[binding.task] || null)
    )
      return;
    this.busy.set(true);
    this.error.set('');
    this.http
      .put(`${this.url}/bindings/${encodeURIComponent(binding.task)}`, {
        connectionId,
        expectedRevision: binding.revision,
      })
      .pipe(takeUntilDestroyed(this.destroy))
      .subscribe({
        next: () => {
          this.data.update(
            (value) =>
              value && {
                ...value,
                bindings: value.bindings.map((b) =>
                  b.task === binding.task ? { ...b, connectionId, revision: b.revision + 1 } : b,
                ),
              },
          );
          this.busy.set(false);
          this.toast.info(
            this.i18n.translate(this.data()?.enabled ? 'adminAi.staged' : 'adminAi.savedInactive'),
          );
        },
        error: (error: HttpErrorResponse) => {
          if (error.error?.code === 'AI_REGISTRY_CAPABILITY_MISMATCH') this.error.set('capability');
          else this.error.set(error.status === 409 ? 'conflict' : 'unavailable');
          this.busy.set(false);
        },
      });
  }
}
