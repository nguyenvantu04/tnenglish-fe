import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  signal,
} from '@angular/core';
import { LearnerHeader } from '../../../shared/components/learner-header/learner-header';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { NgSelectComponent, NgOptionComponent } from '@ng-select/ng-select';
import { DropdownDefaultsDirective } from '../../../shared/directives/dropdown-defaults';
import { Router, RouterLink } from '@angular/router';
import { PaginationComponent } from '../../../shared/components/pagination/pagination';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { LearnerNavigation } from '../../../shared/components/learner-header/learner-header';
import { PageScrollDirective } from '../../../core/navigation/page-scroll.directive';
import { StrokeIcon, StrokeIconName } from '../../../shared/components/stroke-icon/stroke-icon';
import { SpeakingMicCheckComponent } from '../components/speaking-mic-check';
import { SpeakingVoicePreviewComponent } from '../components/speaking-voice-preview';
import { SpeakingApi } from '../speaking.api';
import { SpeakingDeviceVoices } from '../audio/speaking-device-voices';
import { SpeakingDeviceVoicePicker } from '../components/speaking-device-voice-picker';
import {
  ClassificationApi,
  ClassificationMetadata,
} from '../../../core/services/classification.api';
import { ContentGoalBadges } from '../../../shared/components/content-goal-badges/content-goal-badges';
import { SpeakingOptions, SpeakingScenario, SpeakingSession } from '../speaking.models';

@Component({
  selector: 'app-speaking-library-page',
  standalone: true,
  imports: [
    LearnerHeader,
    PageScrollDirective,
    StrokeIcon,
    RouterLink,
    PaginationComponent,
    TranslocoDirective,
    FormsModule,
    NgSelectComponent,
    NgOptionComponent,
    DropdownDefaultsDirective,
    SpeakingMicCheckComponent,
    SpeakingVoicePreviewComponent,
    SpeakingDeviceVoicePicker,
    ContentGoalBadges,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './speaking-library-page.html',
})
export class SpeakingLibraryPage {
  private readonly classificationApi = inject(ClassificationApi);
  readonly classification = signal<ClassificationMetadata | null>(null);
  goalCodes(id: string): string[] {
    return (
      this.classification()?.assignments.find(
        (item) => item.contentId.toLowerCase() === id.toLowerCase(),
      )?.goalCodes ?? []
    );
  }
  private readonly api = inject(SpeakingApi);
  private readonly deviceVoices = inject(SpeakingDeviceVoices);
  private readonly destroy = inject(DestroyRef);
  private readonly router = inject(Router);
  private readonly i18n = inject(TranslocoService);
  readonly activeLang = toSignal(this.i18n.langChanges$, {
    initialValue: this.i18n.getActiveLang(),
  });

  readonly drawer = inject(LearnerNavigation).drawerOpen;
  readonly options = signal<SpeakingOptions | null>(null);
  readonly optionsLoading = signal(false);
  readonly optionsError = signal(false);
  readonly remainingMinutes = computed(() =>
    Math.floor((this.options()?.remainingSeconds ?? 0) / 60),
  );
  readonly serviceReady = computed(() => {
    const opt = this.options();
    if (!opt) return false;
    return opt.newSessionsEnabled && (opt.realtimeEnabled || opt.turnBasedEnabled);
  });

  readonly scenarios = signal<SpeakingScenario[]>([]);
  readonly openSession = signal<SpeakingSession | null>(null);
  readonly error = signal(false);
  readonly loading = signal(true);
  readonly categories = signal<Array<{ id: number; name: string; nameEn: string }>>([]);

  readonly keyword = signal('');
  readonly level = signal('');
  readonly lessonMode = signal('');
  readonly activeTab = signal<'ALL' | 'ROLEPLAY' | 'TOPIC' | 'FREE_TALK'>('ROLEPLAY');
  readonly category = signal<number | null>(null);

  readonly filtered = this.scenarios;
  readonly total = signal(0);
  readonly page = signal(0);
  readonly pageSize = signal(12);
  readonly pageSizeOptions = [6, 12, 24, 48] as const;
  readonly totalPages = computed(() => Math.max(1, Math.ceil(this.total() / this.pageSize())));
  readonly freeMicCheckOpen = signal(false);

  readonly freeBusy = signal(false);
  readonly freeError = signal('');
  readonly freeTopicStarters = ['weekend', 'travel', 'culture', 'career', 'food', 'technology'];
  freeLevel = 'B1';
  freeVoice = '';
  freeTurnVoice = '';
  freeDuration = 300;
  freeFeedbackTiming: 'turn' | 'end' = 'turn';
  freeTopic = '';
  private userPickedTab = false;
  private freeRequest?: {
    key: string;
    level: string;
    voiceName: string;
    turnVoiceName: string;
    durationSeconds: number;
    scenarioId: null;
    lessonMode: string;
    supportMode: string;
    ageConfirmed: boolean;
    topic: string;
  };
  private generation = 0;

  constructor() {
    this.classificationApi
      .metadata('speaking')
      .pipe(takeUntilDestroyed(this.destroy))
      .subscribe({
        next: (metadata) => this.classification.set(metadata),
        error: () => this.classification.set(null),
      });
    this.loadOptions();
    this.load(0);
    this.api
      .categories()
      .pipe(takeUntilDestroyed(this.destroy))
      .subscribe({
        next: (value) => this.categories.set(value),
        error: () => this.categories.set([]),
      });
    this.api
      .history()
      .pipe(takeUntilDestroyed(this.destroy))
      .subscribe({
        next: (value) =>
          this.openSession.set(
            value.items.find((item) =>
              ['READY', 'IN_PROGRESS', 'FINISHING'].includes(item.status),
            ) ?? null,
          ),
      });
  }

  loadOptions() {
    if (this.optionsLoading()) return;
    this.optionsLoading.set(true);
    this.optionsError.set(false);
    this.api
      .options()
      .pipe(takeUntilDestroyed(this.destroy))
      .subscribe({
        next: (value) => {
          this.options.set(value);
          this.freeVoice = value.defaultVoice ?? value.voices?.[0] ?? '';
          this.freeTurnVoice = value.defaultTurnVoice ?? '';
          if (value.topicSpeakingEnabled && !this.userPickedTab) {
            this.activeTab.set('ALL');
          }
          this.optionsLoading.set(false);
        },
        error: () => {
          this.options.set(null);
          this.optionsLoading.set(false);
          this.optionsError.set(true);
        },
      });
  }

  selectTab(tab: 'ALL' | 'ROLEPLAY' | 'TOPIC' | 'FREE_TALK') {
    if (tab === 'TOPIC' && !this.options()?.topicSpeakingEnabled) return;
    if (tab === 'FREE_TALK' && !this.options()?.freeTalkEnabled) return;
    this.userPickedTab = true;
    this.activeTab.set(tab);
    if (tab === 'FREE_TALK') return;
    const mode =
      tab === 'ALL'
        ? ''
        : tab === 'TOPIC'
          ? 'TOPIC'
          : this.options()?.topicSpeakingEnabled
            ? 'ROLEPLAY'
            : '';
    this.lessonMode.set(mode);
    this.load(0);
  }

  clearFilters() {
    this.keyword.set('');
    this.level.set('');
    this.category.set(null);
    this.lessonMode.set('');
    this.activeTab.set(this.options()?.topicSpeakingEnabled ? 'ALL' : 'ROLEPLAY');
    this.load(0);
  }

  categoryOptionName(cat: { id: number; name: string; nameEn: string }): string {
    if (this.activeLang() === 'en' && cat.nameEn?.trim()) return cat.nameEn;
    return cat.name;
  }

  categoryLabel(item: SpeakingScenario): string | null {
    const firstId = item.topicIds?.[0];
    if (firstId === undefined) return null;
    const cat = this.categories().find((c) => c.id === firstId);
    return cat ? this.categoryOptionName(cat) : null;
  }

  scenarioIcon(item: SpeakingScenario): StrokeIconName {
    if (item.lessonMode === 'TOPIC') return 'layers';
    const low = (item.title + ' ' + item.summary).toLowerCase();
    if (low.includes('interview') || low.includes('work') || low.includes('job')) return 'award';
    if (low.includes('airport') || low.includes('flight') || low.includes('travel')) return 'flag';
    if (low.includes('friend') || low.includes('meet')) return 'heart';
    if (low.includes('hotel') || low.includes('check')) return 'sparkles';
    return 'speech';
  }

  goalCount(item: SpeakingScenario): number {
    return item.objectives?.length || item.goals?.length || 0;
  }

  load(page = 0, size = this.pageSize()) {
    const generation = ++this.generation;
    this.loading.set(true);
    this.error.set(false);
    this.api
      .scenariosPage(
        page,
        {
          q: this.keyword(),
          level: this.level(),
          lessonMode: this.lessonMode(),
          topicId: this.category() === null ? '' : String(this.category()),
        },
        size,
      )
      .pipe(takeUntilDestroyed(this.destroy))
      .subscribe({
        next: (result) => {
          if (generation !== this.generation) return;
          this.scenarios.set(result.items);
          this.total.set(result.total);
          this.page.set(page);
          this.loading.set(false);
        },
        error: () => {
          if (generation !== this.generation) return;
          this.loading.set(false);
          this.error.set(true);
        },
      });
  }

  setPageSize(size: number) {
    if (!(this.pageSizeOptions as readonly number[]).includes(size)) return;
    this.pageSize.set(size);
    this.load(0, size);
  }

  createFreeTalk() {
    if (
      this.freeBusy() ||
      !this.options()?.freeTalkEnabled ||
      !this.serviceReady() ||
      !this.freeVoice
    )
      return;
    const topic = this.freeTopic.trim();
    if (
      this.freeRequest &&
      (this.freeRequest.level !== this.freeLevel ||
        this.freeRequest.voiceName !== this.freeVoice ||
        this.freeRequest.turnVoiceName !== this.freeTurnVoice ||
        this.freeRequest.durationSeconds !== this.freeDuration ||
        this.freeRequest.topic !== topic)
    ) {
      this.freeRequest = undefined;
    }
    this.freeRequest ??= {
      key: crypto.randomUUID(),
      scenarioId: null,
      lessonMode: 'FREE_TALK',
      level: this.freeLevel,
      voiceName: this.freeVoice,
      turnVoiceName: this.freeTurnVoice,
      durationSeconds: this.freeDuration,
      supportMode: 'MINIMAL',
      ageConfirmed: true,
      topic,
    };
    this.freeBusy.set(true);
    this.freeError.set('');
    this.api
      .create(this.freeRequest, this.freeRequest.key)
      .pipe(takeUntilDestroyed(this.destroy))
      .subscribe({
        next: (session) => {
          this.deviceVoices.pinSession(session.id);
          this.freeBusy.set(false);
          try {
            sessionStorage.setItem('tn_speaking_fb_' + session.id, this.freeFeedbackTiming);
          } catch {
            // Storage is optional: the room falls back to per-turn feedback.
          }
          void this.router.navigate(['/home/speaking/sessions', session.id]);
        },
        error: (err) => {
          this.freeBusy.set(false);
          this.freeError.set(err?.status === 409 ? 'activeElsewhereError' : 'create');
        },
      });
  }
}
