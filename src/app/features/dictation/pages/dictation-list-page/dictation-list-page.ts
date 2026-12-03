import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  signal,
} from '@angular/core';
import { LearnerHeader } from '../../../../shared/components/learner-header/learner-header';
import { Title } from '@angular/platform-browser';
import {
  ClassificationApi,
  ClassificationMetadata,
} from '../../../../core/services/classification.api';
import { ContentGoalBadges } from '../../../../shared/components/content-goal-badges/content-goal-badges';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  ContentTopicFilter,
  parseTopicId,
} from '../../../vocab-next/components/content-topic-filter';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { CommonModule } from '@angular/common';
import { ApiResponse } from '../../../../core/dto/api-response.dto';

import { LearnerNavigation } from '../../../../shared/components/learner-header/learner-header';
import { PageScrollDirective } from '../../../../core/navigation/page-scroll.directive';
import { DictationService } from '../../services/dictation.service';
import { DictationLessonResponse } from '../../dto/dictation-lesson.dto';
import { PageResponse } from '../../../../core/dto/page-response.dto';
import { API_CONFIG } from '../../../../core/config/api.config';
import { StrokeIcon } from '../../../../shared/components/stroke-icon/stroke-icon';
import { PaginationComponent } from '../../../../shared/components/pagination/pagination';

@Component({
  selector: 'app-dictation-list-page',
  standalone: true,
  imports: [
    LearnerHeader,
    StrokeIcon,
    ContentGoalBadges,
    RouterLink,
    FormsModule,
    CommonModule,
    PageScrollDirective,
    TranslocoDirective,
    ContentTopicFilter,
    PaginationComponent,
  ],
  templateUrl: './dictation-list-page.html',
  styleUrl: './dictation-list-page.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DictationListPageComponent {
  private readonly classificationApi = inject(ClassificationApi);
  readonly classification = signal<ClassificationMetadata | null>(null);
  goalCodes(id: number): string[] {
    return (
      this.classification()?.assignments.find((item) => item.contentId === String(id))?.goalCodes ??
      []
    );
  }
  private readonly dictationService = inject(DictationService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private request = 0;
  private readonly transloco = inject(TranslocoService);
  private readonly title = inject(Title);
  private readonly destroyRef = inject(DestroyRef);

  readonly drawerOpen = inject(LearnerNavigation).drawerOpen;
  readonly currentLang = signal(this.transloco.getActiveLang());

  readonly page = signal(0);
  readonly pageSize = signal(12);
  readonly pageSizeOptions = [6, 12, 24, 48] as const;
  readonly totalPages = signal(0);
  readonly totalElements = signal(0);
  readonly lessons = signal<DictationLessonResponse[]>([]);
  readonly isLoading = signal(true);
  readonly error = signal<string | null>(null);
  readonly keyword = signal('');
  readonly brokenImages = signal<Set<number>>(new Set());
  readonly visibleLessons = computed(() => {
    const query = this.keyword().trim().toLocaleLowerCase();
    return this.lessons().filter(
      (lesson) => !query || lesson.title.toLocaleLowerCase().includes(query),
    );
  });
  imageFailed(id: number): void {
    this.brokenImages.update((ids) => new Set([...ids, id]));
  }

  constructor() {
    this.classificationApi
      .metadata('dictation')
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (metadata) => this.classification.set(metadata),
        error: () => this.classification.set(null),
      });
    const langSub = this.transloco.langChanges$.subscribe((lang) => this.currentLang.set(lang));
    this.destroyRef.onDestroy(() => langSub.unsubscribe());

    effect(() => {
      this.currentLang();
      const pageTitle = this.transloco.translate('dictation.pageTitle');
      this.title.setTitle(`${pageTitle} — TN English`);
    });

    this.route.queryParamMap
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.loadLessons());
  }

  loadLessons(): void {
    this.isLoading.set(true);
    this.error.set(null);
    const rawPage = Number(this.route.snapshot.queryParamMap.get('page') ?? 0);
    const page =
      Number.isSafeInteger(rawPage) && rawPage >= 0 && rawPage <= 2147483647 ? rawPage : 0;
    this.page.set(page);

    const rawSize = Number(this.route.snapshot.queryParamMap.get('size') ?? 12);
    const size = [6, 12, 24, 48].includes(rawSize) ? rawSize : 12;
    this.pageSize.set(size);

    const request = ++this.request;
    this.dictationService
      .getAll({
        page,
        size,
        topicId: parseTopicId(this.route.snapshot.queryParamMap.get('topic')),
      })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (res: ApiResponse<PageResponse<DictationLessonResponse>>) => {
          if (request !== this.request) return;
          const data: PageResponse<DictationLessonResponse> = res.data!;
          if (page > 0 && page >= data.totalPages) {
            void this.router.navigate([], {
              relativeTo: this.route,
              queryParams: { page: Math.max(0, data.totalPages - 1) },
              queryParamsHandling: 'merge',
              replaceUrl: true,
            });
            return;
          }
          this.lessons.set(data.items ?? []);
          this.page.set(data.page);
          this.totalPages.set(data.totalPages);
          this.totalElements.set(data.totalElements);
          this.isLoading.set(false);
        },
        error: (err: unknown) => {
          if (request !== this.request) return;
          console.error('Failed to load dictation lessons', err);
          this.error.set('dictation.loadError');
          this.isLoading.set(false);
        },
      });
  }

  setPage(page: number): void {
    if (this.isLoading() || page < 0 || page >= this.totalPages()) return;
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { page },
      queryParamsHandling: 'merge',
    });
  }

  setPageSize(size: number): void {
    if (this.isLoading()) return;
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { size, page: 0 },
      queryParamsHandling: 'merge',
    });
  }

  openDrawer(): void {
    this.drawerOpen.set(true);
  }

  closeDrawer(): void {
    this.drawerOpen.set(false);
  }

  goToLesson(id: number): void {
    this.router.navigate(['/home/dictation', id]);
  }

  /** Get full thumbnail URL (supports both local uploads and external URLs) */
  getFullAssetUrl(relativePath: string | null): string {
    if (!relativePath) return '';
    if (relativePath.startsWith('http')) return relativePath;

    // Convert relative upload path to full backend URL
    const cleanPath = relativePath.replace(/\\/g, '/').replace(/^uploads\//i, '');
    return `${API_CONFIG.baseUrl}/uploads/${cleanPath}`;
  }
}
