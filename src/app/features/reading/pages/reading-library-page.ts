import { LearnerHeader } from '../../../shared/components/learner-header/learner-header';
import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NgSelectComponent, NgOptionComponent } from '@ng-select/ng-select';
import { TranslocoDirective } from '@jsverse/transloco';
import { DropdownDefaultsDirective } from '../../../shared/directives/dropdown-defaults';
import { StrokeIcon } from '../../../shared/components/stroke-icon/stroke-icon';
import { PaginationComponent } from '../../../shared/components/pagination/pagination';
import { ReadingApi } from '../api/reading.api';
import { Category, Lesson, ReadingPage } from '../api/reading.models';
import { registerReadingTranslations } from '../reading.i18n';

@Component({
  selector: 'app-reading-library-page',
  standalone: true,
  imports: [
    LearnerHeader,
    FormsModule,
    RouterLink,
    NgSelectComponent,
    NgOptionComponent,
    DropdownDefaultsDirective,
    TranslocoDirective,
    StrokeIcon,
    PaginationComponent,
  ],
  templateUrl: './reading-library-page.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ReadingLibraryPage {
  readonly i18n = registerReadingTranslations();
  private readonly api = inject(ReadingApi);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroy = inject(DestroyRef);
  readonly page = signal<ReadingPage<Lesson> | null>(null);
  readonly categories = signal<Category[]>([]);
  readonly loading = signal(true);
  readonly error = signal(false);
  readonly categoryError = signal(false);
  readonly pageSize = signal(12);
  readonly pageSizeOptions = [6, 12, 24, 48] as const;
  q = '';
  level: string | null = null;
  category: number | null = null;
  status: string | null = null;
  index = 0;
  private generation = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;
  constructor() {
    this.loadCategories();
    this.route.queryParamMap.pipe(takeUntilDestroyed()).subscribe((params) => {
      this.q = params.get('q') ?? '';
      this.level = params.get('level');
      this.category = params.get('category') ? Number(params.get('category')) : null;
      this.status = params.get('status');
      this.index = Math.max(0, Number(params.get('page')) || 0);
      const rawSize = Number(params.get('size'));
      this.pageSize.set([6, 12, 24, 48].includes(rawSize) ? rawSize : 12);
      this.load();
    });
    this.destroy.onDestroy(() => clearTimeout(this.timer));
  }
  loadCategories() {
    this.api.categories().subscribe({
      next: (data) => {
        this.categories.set(data);
        this.categoryError.set(false);
      },
      error: () => this.categoryError.set(true),
    });
  }
  load() {
    const generation = ++this.generation;
    this.loading.set(true);
    this.error.set(false);
    this.api
      .lessons({
        q: this.q,
        level: this.level,
        category: this.category,
        status: this.status,
        page: this.index,
        size: this.pageSize(),
      })
      .subscribe({
        next: (page) => {
          if (generation !== this.generation) return;
          this.page.set(page);
          this.loading.set(false);
        },
        error: () => {
          if (generation !== this.generation) return;
          this.error.set(true);
          this.loading.set(false);
        },
      });
  }
  filters(search = false) {
    clearTimeout(this.timer);
    if (search) {
      this.timer = setTimeout(() => this.navigate(0), 350);
    } else void this.navigate(0);
  }
  navigate(page: number) {
    return this.router.navigate([], {
      relativeTo: this.route,
      queryParams: {
        q: this.q || null,
        level: this.level,
        category: this.category,
        status: this.status,
        page: page || null,
        size: this.pageSize() === 12 ? null : this.pageSize(),
      },
      queryParamsHandling: 'merge',
    });
  }
  setPageSize(size: number) {
    this.pageSize.set(size);
    return this.router.navigate([], {
      relativeTo: this.route,
      queryParams: {
        page: null,
        size: size === 12 ? null : size,
      },
      queryParamsHandling: 'merge',
    });
  }
  summary(lesson: Lesson) {
    return this.i18n.getActiveLang() === 'en'
      ? lesson.metadata.summaryEn || lesson.metadata.summaryVi
      : lesson.metadata.summaryVi;
  }
  categoryLabel(category: Category) {
    return this.i18n.getActiveLang() === 'en' ? category.nameEn || category.name : category.name;
  }
}
