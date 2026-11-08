import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { NgSelectComponent } from '@ng-select/ng-select';
import { StrokeIcon } from '../../../shared/components/stroke-icon/stroke-icon';
import { VocabularyNextApi } from '../api/vocabulary-next.api';
import { LearnedWordDto, PageDto, VocabularyApiError } from '../api/vocabulary-next.models';
import { StudyAudio } from '../audio/study-audio';
import { safeMediaUrl } from '../audio/media-url';

export type LearnedFilter = 'ALL' | 'LEARNING' | 'REVIEWING' | 'MASTERED';
export type LearnedSort = 'RECENT' | 'ALPHABETICAL';

@Component({
  selector: 'app-vocab-learned',
  standalone: true,
  imports: [RouterLink, FormsModule, NgSelectComponent, StrokeIcon, TranslocoDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './learned-page.html',
})
export class LearnedPage implements OnInit {
  private readonly api = inject(VocabularyNextApi);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly audio = inject(StudyAudio);
  private readonly transloco = inject(TranslocoService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly activeLang = toSignal(this.transloco.langChanges$, {
    initialValue: this.transloco.getActiveLang(),
  });

  readonly filterTabs = [
    { key: 'ALL' },
    { key: 'LEARNING' },
    { key: 'REVIEWING' },
    { key: 'MASTERED' },
  ] as const;

  readonly sortOptions = computed(() => {
    this.activeLang();
    return [
      {
        value: 'RECENT' as LearnedSort,
        label: this.transloco.translate('vocabNext.learned.sort.recent'),
      },
      {
        value: 'ALPHABETICAL' as LearnedSort,
        label: this.transloco.translate('vocabNext.learned.sort.alphabetical'),
      },
    ];
  });

  readonly words = signal<LearnedWordDto[]>([]);
  readonly filter = signal<LearnedFilter>('ALL');
  readonly sort = signal<LearnedSort>('RECENT');
  readonly page = signal(0);
  readonly totalPages = signal(1);
  readonly totalWords = signal(0);
  readonly hasNext = signal(false);
  readonly hasPrevious = signal(false);
  readonly loading = signal(true);
  readonly error = signal<VocabularyApiError | null>(null);

  ngOnInit(): void {
    this.route.queryParamMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((params) => {
      const f = (params.get('status') as LearnedFilter) || 'ALL';
      const s = (params.get('sort') as LearnedSort) || 'RECENT';
      const p = Number(params.get('page') ?? 0);
      this.filter.set(f);
      this.sort.set(s);
      this.page.set(p);
      this.load();
    });
  }

  load(): void {
    this.loading.set(true);
    this.error.set(null);
    this.api
      .learnedWords(this.filter(), this.sort(), this.page(), 20)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (res: PageDto<LearnedWordDto>) => {
          this.words.set(res.items);
          this.totalWords.set(res.totalElements);
          this.totalPages.set(Math.max(res.totalPages, 1));
          this.hasNext.set(res.hasNext);
          this.hasPrevious.set(res.hasPrevious);
          this.loading.set(false);
        },
        error: (err: VocabularyApiError) => {
          this.error.set(err);
          this.loading.set(false);
        },
      });
  }

  setFilter(status: LearnedFilter): void {
    this.filter.set(status);
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { status: status === 'ALL' ? null : status, page: 0 },
      queryParamsHandling: 'merge',
    });
  }

  setSort(sort: LearnedSort): void {
    this.sort.set(sort);
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { sort, page: 0 },
      queryParamsHandling: 'merge',
    });
  }

  setPage(page: number): void {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { page },
      queryParamsHandling: 'merge',
    });
  }

  playAudio(url: string | null): void {
    this.audio.play(safeMediaUrl(url));
  }

  statusBadgeClass(status: string): string {
    if (status === 'MASTERED') {
      return 'rounded-full px-2.5 py-0.5 text-xs font-semibold bg-emerald-500/15 text-emerald-700';
    }
    if (status === 'REVIEWING') {
      return 'rounded-full px-2.5 py-0.5 text-xs font-semibold bg-blue-500/15 text-blue-700';
    }
    return 'rounded-full px-2.5 py-0.5 text-xs font-semibold bg-amber-500/15 text-amber-700';
  }
}
