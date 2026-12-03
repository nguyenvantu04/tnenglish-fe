import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { Observable, Subscription } from 'rxjs';
import { API_CONFIG } from '../../../../core/config/api.config';
import { contentLevelLabelKey, isCefrLevel } from '../../../../core/models/content-level.model';
import { LearnerNavigation } from '../../../../shared/components/learner-header/learner-header';
import { PageScrollDirective } from '../../../../core/navigation/page-scroll.directive';
import { LanguageSwitcherComponent } from '../../../../shared/components/language-switcher/language-switcher';
import { StrokeIcon, StrokeIconName } from '../../../../shared/components/stroke-icon/stroke-icon';
import { MascotComponent } from '../../../../shared/components/mascot/mascot';
import { UserService } from '../../../user/services/user-service';
import { userDisplayName } from '../../../user/dto/display-name';
import { DailyActivityService } from '../../services/daily-activity.service';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  DictationResume,
  HomeCollection,
  HomeLesson,
  LearningHomeApi,
  LearningWeek,
  VocabularyHome,
} from '../../services/learning-home.api';

interface Block<T> {
  loading: boolean;
  error: boolean;
  value: T | null;
}

interface SkillCard {
  readonly route: string;
  readonly icon: StrokeIconName;
  readonly titleKey: string;
  readonly shortKey: string;
}

interface ChartBar {
  readonly index: number;
  readonly date: string;
  readonly seconds: number;
  readonly minutes: number;
  readonly underOneMinute: boolean;
  readonly isToday: boolean;
  readonly barX: number;
  readonly barY: number;
  readonly barHeight: number;
  readonly barPath: string;
  readonly centerX: number;
}

const CHART_TOP = 20;
const CHART_BOTTOM = 146;
const CHART_PLOT_HEIGHT = CHART_BOTTOM - CHART_TOP;
const CHART_LEFT = 34;
const CHART_RIGHT = 316;
const CHART_PLOT_WIDTH = CHART_RIGHT - CHART_LEFT;
const BAR_WIDTH = 20;
const HOME_DISCOVERY_LIMIT = 4;

@Component({
  selector: 'app-home-page',
  standalone: true,
  imports: [
    RouterLink,
    TranslocoDirective,
    PageScrollDirective,
    LanguageSwitcherComponent,
    StrokeIcon,
    MascotComponent,
  ],
  templateUrl: './home-page.html',
  styleUrl: './home-page.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HomePageComponent {
  readonly contentLevelLabelKey = contentLevelLabelKey;
  readonly isCefrLevel = isCefrLevel;
  readonly chartTop = CHART_TOP;
  readonly chartMid = CHART_TOP + CHART_PLOT_HEIGHT / 2;
  readonly chartBottom = CHART_BOTTOM;
  readonly chartLeft = CHART_LEFT;
  readonly chartRight = CHART_RIGHT;
  readonly barWidth = BAR_WIDTH;

  private readonly api = inject(LearningHomeApi);
  private readonly dailyActivityService = inject(DailyActivityService);
  private readonly userService = inject(UserService);
  private readonly transloco = inject(TranslocoService);
  private readonly destroyRef = inject(DestroyRef);

  readonly streak = signal<number>(0);
  readonly streakLoading = signal<boolean>(true);
  readonly dailyGoalMinutes = signal<number>(20);

  readonly hasStreak = computed(() => this.streak() > 0);
  readonly displayStreak = computed(() => (this.streak() > 0 ? this.streak() : 1));
  readonly nextStreak = computed(() => this.streak() + 1);

  readonly todayMinutes = computed(() => Math.floor(this.todayActiveSeconds() / 60));
  readonly isDailyGoalAchieved = computed(() => this.todayMinutes() >= this.dailyGoalMinutes());
  readonly dailyGoalPercent = computed(() => {
    const goal = this.dailyGoalMinutes();
    if (goal <= 0) return 0;
    return Math.min(100, Math.round((this.todayMinutes() / goal) * 100));
  });
  readonly dailyGoalRemaining = computed(() => {
    return Math.max(0, this.dailyGoalMinutes() - this.todayMinutes());
  });

  readonly drawerOpen = inject(LearnerNavigation).drawerOpen;
  readonly showMeasurementNote = signal(false);
  readonly activeLang = signal(this.transloco.getActiveLang());
  readonly userName = signal<string | null>(null);
  readonly hoveredDayIndex = signal<number | null>(null);
  readonly pinnedDayIndex = signal<number | null>(null);
  readonly week = signal<Block<LearningWeek>>({ loading: true, error: false, value: null });
  readonly vocab = signal<Block<VocabularyHome>>({ loading: true, error: false, value: null });
  readonly resume = signal<Block<DictationResume>>({ loading: true, error: false, value: null });
  readonly lessons = signal<Block<HomeLesson[]>>({ loading: true, error: false, value: null });
  readonly collections = signal<Block<HomeCollection[]>>({
    loading: false,
    error: false,
    value: null,
  });
  readonly tab = signal<'lessons' | 'collections'>('lessons');
  readonly reviewPreset = signal<number>(10);
  readonly reviewPresets = computed<number[]>(() => {
    const due = this.vocab().value?.dueToday ?? 0;
    if (due <= 5) return [];
    const capped = Math.min(due, 50);
    const standard = [5, 10, 15, 20].filter((n) => n < capped);
    return [...standard, capped];
  });
  readonly brokenImages = signal<Set<string>>(new Set());

  readonly skills: ReadonlyArray<SkillCard> = [
    {
      route: '/home/dictation',
      icon: 'headphones',
      titleKey: 'learningHome.dictation',
      shortKey: 'learningHome.listenShort',
    },
    {
      route: '/home/shadowing',
      icon: 'mic',
      titleKey: 'learningHome.shadowing',
      shortKey: 'learningHome.shadowShort',
    },
    {
      route: '/home/speaking',
      icon: 'message-circle',
      titleKey: 'learningHome.speaking',
      shortKey: 'learningHome.speakingShort',
    },
    {
      route: '/home/reading',
      icon: 'file-text',
      titleKey: 'learningHome.reading',
      shortKey: 'learningHome.readingShort',
    },
    {
      route: '/home/writing',
      icon: 'pen',
      titleKey: 'learningHome.writing',
      shortKey: 'learningHome.writingShort',
    },
    {
      route: '/vocab',
      icon: 'book',
      titleKey: 'learningHome.vocabulary',
      shortKey: 'learningHome.vocabShort',
    },
    {
      route: '/vocab/games',
      icon: 'gamepad',
      titleKey: 'learningHome.games',
      shortKey: 'learningHome.gamesShort',
    },
  ];

  readonly todayIso = this.currentVietnamDate();
  private readonly requests = new Map<string, Subscription>();

  readonly formattedDate = computed(() => {
    const locale = this.activeLang() === 'en' ? 'en-US' : 'vi-VN';
    const raw = new Intl.DateTimeFormat(locale, {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      timeZone: 'Asia/Ho_Chi_Minh',
    }).format(new Date());
    return raw.charAt(0).toUpperCase() + raw.slice(1);
  });

  readonly dictationResume = computed(() => {
    const dictation = this.resume().value;
    const vocabulary = this.vocab().value?.resume;
    return dictation &&
      (!vocabulary || Date.parse(dictation.practicedAt) >= Date.parse(vocabulary.updatedAt))
      ? dictation
      : null;
  });

  readonly vocabResume = computed(() =>
    this.dictationResume() ? null : (this.vocab().value?.resume ?? null),
  );

  // Only a confirmed empty state gets the compact invitation; keep loading,
  // recovery and existing dictation/vocabulary sessions in their original layout.
  readonly showFirstLesson = computed(
    () =>
      !this.resume().loading &&
      !this.vocab().loading &&
      !this.resume().error &&
      !this.vocab().error &&
      !this.dictationResume() &&
      !this.vocabResume(),
  );

  readonly resumeProgressPercent = computed(() => {
    const dictation = this.dictationResume();
    if (dictation && dictation.lesson.sentenceCount > 0) {
      return Math.min(
        100,
        Math.round((dictation.completed / dictation.lesson.sentenceCount) * 100),
      );
    }
    const vocab = this.vocabResume();
    if (vocab && vocab.total > 0) {
      return Math.min(100, Math.round((vocab.completed / vocab.total) * 100));
    }
    return 0;
  });

  readonly todayActiveSeconds = computed(() => {
    const days = this.week().value?.days ?? [];
    return days.find((d) => d.date === this.todayIso)?.activeSeconds ?? 0;
  });

  readonly weeklyTotalSeconds = computed(() => this.week().value?.activeSeconds ?? 0);

  readonly weeklyTotalMinutes = computed(() => Math.round(this.weeklyTotalSeconds() / 60));

  readonly isWeeklyUnderOneMinute = computed(() => {
    const total = this.weeklyTotalSeconds();
    return total > 0 && total < 60;
  });

  readonly avgMinutesPerStudyDay = computed(() => {
    const studyDays = this.week().value?.studyDays ?? 0;
    if (studyDays <= 0) return 0;
    return Math.round(this.weeklyTotalSeconds() / 60 / studyDays);
  });

  readonly chartScaleMax = computed(() => {
    const days = this.week().value?.days ?? [];
    const maxMin = Math.max(0, ...days.map((d) => d.activeSeconds / 60));
    if (maxMin <= 10) return 10;
    if (maxMin <= 20) return 20;
    if (maxMin <= 30) return 30;
    return Math.ceil(maxMin / 10) * 10;
  });

  readonly chartScaleMid = computed(() => Math.round(this.chartScaleMax() / 2));

  readonly avgLineY = computed(() => {
    const studyDays = this.week().value?.studyDays ?? 0;
    const totalSec = this.weeklyTotalSeconds();
    if (studyDays <= 0 || totalSec <= 0) return null;
    const avgMin = totalSec / 60 / studyDays;
    const ratio = Math.min(1, avgMin / this.chartScaleMax());
    return Math.round((CHART_BOTTOM - ratio * CHART_PLOT_HEIGHT) * 10) / 10;
  });

  readonly chartBars = computed<ChartBar[]>(() => {
    const days = this.week().value?.days ?? [];
    const maxMin = this.chartScaleMax();
    const colW = CHART_PLOT_WIDTH / 7;

    return days.map((day, index) => {
      const minutes = Math.floor(day.activeSeconds / 60);
      const underOneMinute = day.activeSeconds > 0 && day.activeSeconds < 60;
      const centerX = Math.round((CHART_LEFT + colW * index + colW / 2) * 10) / 10;
      const barX = Math.round((centerX - BAR_WIDTH / 2) * 10) / 10;

      let barHeight = 0;
      if (day.activeSeconds > 0) {
        const rawHeight = (day.activeSeconds / 60 / maxMin) * CHART_PLOT_HEIGHT;
        barHeight = Math.max(4, Math.min(CHART_PLOT_HEIGHT, Math.round(rawHeight * 10) / 10));
      }
      const barY = Math.round((CHART_BOTTOM - barHeight) * 10) / 10;
      const radius = Math.min(5, barHeight / 2);
      const barPath =
        barHeight > 0
          ? `M ${barX} ${CHART_BOTTOM} V ${barY + radius} Q ${barX} ${barY} ${barX + radius} ${barY} H ${barX + BAR_WIDTH - radius} Q ${barX + BAR_WIDTH} ${barY} ${barX + BAR_WIDTH} ${barY + radius} V ${CHART_BOTTOM} Z`
          : '';

      return {
        index,
        date: day.date,
        seconds: day.activeSeconds,
        minutes,
        underOneMinute,
        isToday: day.date === this.todayIso,
        barX,
        barY,
        barHeight,
        barPath,
        centerX,
      };
    });
  });

  readonly inspectedDayIndex = computed(() => this.hoveredDayIndex() ?? this.pinnedDayIndex());

  readonly inspectedBar = computed<ChartBar | null>(() => {
    const idx = this.inspectedDayIndex();
    const bars = this.chartBars();
    if (idx === null || !bars[idx]) return null;
    return bars[idx];
  });

  readonly discoveryLessons = computed(() => {
    const list = this.lessons().value ?? [];
    const activeId = this.dictationResume()?.lesson.id;
    if (!activeId || list.length <= 2) return list.slice(0, HOME_DISCOVERY_LIMIT);
    const withoutActive = list.filter((lesson) => lesson.id !== activeId);
    return (withoutActive.length >= 2 ? withoutActive : list).slice(0, HOME_DISCOVERY_LIMIT);
  });

  readonly discoveryCollections = computed(() =>
    (this.collections().value ?? []).slice(0, HOME_DISCOVERY_LIMIT),
  );
  readonly hasDue = computed(() => (this.vocab().value?.dueToday ?? 0) > 0);
  readonly showReviewPresets = computed(() => (this.vocab().value?.dueToday ?? 0) > 5);
  readonly hasTodayActivity = computed(() => this.todayActiveSeconds() > 0);
  readonly reviewLimit = computed(() => {
    const due = this.vocab().value?.dueToday ?? 0;
    if (due <= 0) return 0;
    const presets = this.reviewPresets();
    if (presets.length === 0) return Math.min(due, 50);
    const current = this.reviewPreset();
    if (presets.includes(current)) return current;
    return presets.includes(10) ? 10 : (presets.at(-1) ?? Math.min(due, 50));
  });

  constructor() {
    this.userService.profileUpdates$
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((user) => this.userName.set(userDisplayName(user) || null));
    const langSub = this.transloco.langChanges$.subscribe((lang) => this.activeLang.set(lang));
    this.requests.set('lang', langSub);
    this.loadUser();
    this.loadWeek();
    this.loadVocab();
    this.loadResume();
    this.loadLessons();
    this.loadStreakAndGoal();
    this.destroyRef.onDestroy(() => this.requests.forEach((request) => request.unsubscribe()));
  }

  private loadStreakAndGoal(): void {
    this.dailyActivityService
      .getStreak()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (res) => {
          this.streak.set(res.data?.currentStreak ?? 0);
          this.streakLoading.set(false);
        },
        error: () => {
          this.streak.set(0);
          this.streakLoading.set(false);
        },
      });

    this.dailyActivityService
      .getToday()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (res) => {
          if (res.data?.dailyGoalMinutes) {
            this.dailyGoalMinutes.set(res.data.dailyGoalMinutes);
          }
        },
        error: () => {},
      });
  }

  private loadUser() {
    const sub = this.userService.getMe().subscribe({
      next: (res) => {
        const name = userDisplayName(res?.data);
        this.userName.set(name ? name : null);
      },
      error: () => {
        this.userName.set(null);
      },
    });
    this.requests.set('user', sub);
  }

  private load<T>(
    key: string,
    state: { set(value: Block<T>): void },
    request: Observable<T>,
  ): void {
    this.requests.get(key)?.unsubscribe();
    state.set({ loading: true, error: false, value: null });
    this.requests.set(
      key,
      request.subscribe({
        next: (value) => state.set({ loading: false, error: false, value }),
        error: () => state.set({ loading: false, error: true, value: null }),
      }),
    );
  }

  loadWeek() {
    this.load('week', this.week, this.api.week());
  }
  loadVocab() {
    this.load('vocab', this.vocab, this.api.vocabulary());
  }
  loadResume() {
    this.load('resume', this.resume, this.api.resume());
  }
  loadLessons() {
    this.load('lessons', this.lessons, this.api.lessons());
  }
  loadCollections() {
    this.load('collections', this.collections, this.api.collections());
  }

  selectTab(tab: 'lessons' | 'collections') {
    this.tab.set(tab);
    if (
      tab === 'collections' &&
      !this.collections().value &&
      !this.collections().loading &&
      !this.collections().error
    ) {
      this.loadCollections();
    }
  }

  tabKey(event: KeyboardEvent) {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    let next: 'lessons' | 'collections';
    if (event.key === 'Home') {
      next = 'lessons';
    } else if (event.key === 'End') {
      next = 'collections';
    } else {
      next = this.tab() === 'lessons' ? 'collections' : 'lessons';
    }
    this.selectTab(next);
    const target = document.querySelector<HTMLElement>(`#discover-${this.tab()}`);
    target?.focus();
  }

  hoverDay(index: number | null) {
    this.hoveredDayIndex.set(index);
  }

  togglePinDay(index: number) {
    this.pinnedDayIndex.update((current) => (current === index ? null : index));
  }

  isHighlightedBar(bar: ChartBar): boolean {
    const inspected = this.inspectedDayIndex();
    if (inspected !== null) {
      return bar.index === inspected;
    }
    return bar.isToday;
  }

  isPinnedDay(index: number): boolean {
    return this.pinnedDayIndex() === index;
  }

  hasActivity(seconds: number): boolean {
    return seconds > 0;
  }

  image(url: string | null): string | null {
    if (!url || this.brokenImages().has(url)) return null;
    if (url.startsWith('/uploads/')) return `${API_CONFIG.baseUrl}${url}`;
    if (/^https?:\/\//.test(url)) return url;
    return /^(dictation|vocabulary)\/[A-Za-z0-9/_ .-]+$/.test(url)
      ? `${API_CONFIG.baseUrl}/uploads/${url}`
      : null;
  }

  imageFailed(url: string | null) {
    if (url) this.brokenImages.update((values) => new Set([...values, url]));
  }

  dayDisplayMinutes(seconds: number): number {
    return Math.floor(seconds / 60);
  }

  isUnderOneMinute(seconds: number): boolean {
    return seconds > 0 && seconds < 60;
  }

  duration(seconds: number): number {
    return Math.max(1, Math.ceil(seconds / 60));
  }

  toggleMeasurementNote() {
    this.showMeasurementNote.update((open) => !open);
  }

  openDrawer() {
    this.drawerOpen.set(true);
  }

  closeDrawer() {
    this.drawerOpen.set(false);
  }

  private currentVietnamDate(): string {
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date());
  }
}
