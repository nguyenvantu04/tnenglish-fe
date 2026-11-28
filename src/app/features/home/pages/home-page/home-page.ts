import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { contentLevelLabelKey, isCefrLevel } from '../../../../core/models/content-level.model';
import { RouterLink } from '@angular/router';
import { TranslocoDirective } from '@jsverse/transloco';
import { Observable, Subscription } from 'rxjs';
import { API_CONFIG } from '../../../../core/config/api.config';
import { HomeSidebarComponent } from '../../components/home-sidebar/home-sidebar';
import { LanguageSwitcherComponent } from '../../../../shared/components/language-switcher/language-switcher';
import { StrokeIcon } from '../../../../shared/components/stroke-icon/stroke-icon';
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

@Component({
  selector: 'app-home-page',
  standalone: true,
  imports: [
    DecimalPipe,
    RouterLink,
    TranslocoDirective,
    HomeSidebarComponent,
    LanguageSwitcherComponent,
    StrokeIcon,
  ],
  templateUrl: './home-page.html',
  styleUrl: './home-page.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HomePageComponent {
  readonly contentLevelLabelKey = contentLevelLabelKey;
  readonly isCefrLevel = isCefrLevel;
  private readonly api = inject(LearningHomeApi);
  private readonly destroyRef = inject(DestroyRef);
  readonly drawerOpen = signal(false);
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
  readonly minutes = signal<10 | 15 | 25>(15);
  readonly timeOptions = [10, 15, 25] as const;
  readonly brokenImages = signal<Set<string>>(new Set());
  private readonly requests = new Map<string, Subscription>();

  constructor() {
    this.loadWeek();
    this.loadVocab();
    this.loadResume();
    this.loadLessons();
    this.destroyRef.onDestroy(() => this.requests.forEach((request) => request.unsubscribe()));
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
    )
      this.loadCollections();
  }
  tabKey(event: KeyboardEvent) {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    this.selectTab(
      event.key === 'Home'
        ? 'lessons'
        : event.key === 'End'
          ? 'collections'
          : this.tab() === 'lessons'
            ? 'collections'
            : 'lessons',
    );
    document.getElementById(`discover-${this.tab()}`)?.focus();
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
  durationMinutes(seconds: number): number {
    return Math.round(seconds / 60);
  }
  activityHeight(seconds: number): number {
    const maximum = Math.max(
      60,
      ...(this.week().value?.days.map((day) => day.activeSeconds) ?? []),
    );
    return seconds > 0 ? Math.max(4, (seconds / maximum) * 100) : 0;
  }
  duration(seconds: number) {
    return Math.max(1, Math.ceil(seconds / 60));
  }
  dictationResume() {
    const dictation = this.resume().value;
    const vocabulary = this.vocab().value?.resume;
    return dictation &&
      (!vocabulary || Date.parse(dictation.practicedAt) >= Date.parse(vocabulary.updatedAt))
      ? dictation
      : null;
  }
  hasDue() {
    return (this.vocab().value?.dueToday ?? 0) > 0;
  }
  reviewLimit() {
    return Math.min(
      this.vocab().value?.dueToday ?? 0,
      this.minutes() === 10 ? 5 : this.minutes() === 25 ? 12 : 8,
    );
  }
  openDrawer() {
    this.drawerOpen.set(true);
  }
  closeDrawer() {
    this.drawerOpen.set(false);
  }
}
