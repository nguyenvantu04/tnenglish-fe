import { LearnerHeader } from '../../../shared/components/learner-header/learner-header';
import { NgTemplateOutlet } from '@angular/common';
import { StudySessionDialog } from '../components/study-session-dialog';
import { StrokeIcon } from '../../../shared/components/stroke-icon/stroke-icon';
import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { Subject, catchError, combineLatest, map, merge, of, switchMap, tap } from 'rxjs';
import { ButtonModule } from 'primeng/button';
import { CardModule } from 'primeng/card';
import { TableModule } from 'primeng/table';
import { NgSelectComponent } from '@ng-select/ng-select';
import { DropdownDefaultsDirective } from '../../../shared/directives/dropdown-defaults';
import { FormsModule } from '@angular/forms';
import { TagModule } from 'primeng/tag';
import { PaginationComponent } from '../../../shared/components/pagination/pagination';
import { StudyIdentity } from '../auth/study-identity';
import { VocabularyNextApi } from '../api/vocabulary-next.api';
import { CollectionCardDto, VocabularyApiError, WordSetDto } from '../api/vocabulary-next.models';
import { visibleCatalogDescription } from '../catalog/catalog-copy';
import { contentLevelLabelKey, isCefrLevel } from '../../../core/models/content-level.model';
import {
  WordSetGroup,
  groupWordSets,
  showGroupChrome,
  unitNumber,
} from '../catalog/group-word-sets';

@Component({
  selector: 'app-vocab-collection',
  standalone: true,
  imports: [
    LearnerHeader,
    NgTemplateOutlet,
    StudySessionDialog,
    RouterLink,
    StrokeIcon,
    TranslocoDirective,
    ButtonModule,
    CardModule,
    TableModule,
    NgSelectComponent,
    DropdownDefaultsDirective,
    FormsModule,
    TagModule,
    PaginationComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './collection-page.html',
})
export class CollectionPage {
  readonly contentLevelLabelKey = contentLevelLabelKey;
  readonly isCefrLevel = isCefrLevel;
  private readonly api = inject(VocabularyNextApi);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly transloco = inject(TranslocoService);
  readonly selectedUnit = signal<WordSetDto | null>(null);
  readonly slug = signal('');
  readonly collection = signal<CollectionCardDto | null>(null);
  readonly groups = signal<WordSetGroup[]>([]);
  readonly activeGroup = signal<string | null>(null);
  private readonly wordSetItems = signal<WordSetDto[]>([]);
  readonly page = signal(0);
  readonly pageSize = signal(20);
  readonly pageSizeOptions = [10, 20, 50] as const;
  readonly totalPages = signal(1);
  readonly totalWordSets = signal(0);
  readonly hasNext = signal(false);
  readonly hasPrevious = signal(false);
  readonly loading = signal(true);
  readonly error = signal<VocabularyApiError | null>(null);
  private readonly identity = inject(StudyIdentity);
  private readonly refresh$ = new Subject<void>();

  constructor() {
    this.transloco.langChanges$.pipe(takeUntilDestroyed()).subscribe(() => this.updateGroups());
    merge(
      combineLatest([
        this.route.paramMap,
        this.route.queryParamMap,
        toObservable(this.identity.userId),
      ]),
      this.refresh$.pipe(
        map(
          () =>
            [
              this.route.snapshot.paramMap,
              this.route.snapshot.queryParamMap,
              this.identity.userId(),
            ] as const,
        ),
      ),
    )
      .pipe(
        tap(() => {
          this.selectedUnit.set(null);
          this.loading.set(true);
          this.error.set(null);
          this.collection.set(null);
          this.page.set(0);
          this.totalPages.set(1);
          this.totalWordSets.set(0);
          this.hasNext.set(false);
          this.hasPrevious.set(false);
          this.wordSetItems.set([]);
          this.groups.set([]);
          this.activeGroup.set(null);
        }),
        switchMap(([params, query, userId]) => {
          this.slug.set(params.get('slug') ?? '');
          const page = Number(query.get('page') ?? 0);
          const requestedPage = Number.isSafeInteger(page) && page >= 0 ? page : 0;
          const rawSize = Number(query.get('size') ?? 20);
          const size = [10, 20, 50].includes(rawSize) ? rawSize : 20;
          this.pageSize.set(size);
          if (!userId) {
            this.collection.set(null);
            return of({
              ok: false as const,
              error: { status: 401, domainCode: 'AUTH_REQUIRED', message: '' },
            });
          }
          return this.api.collectionBySlug(params.get('slug') ?? '').pipe(
            switchMap((card) => {
              this.collection.set(card);
              this.slug.set(card.slug);
              // vocabulary-service PageBounds rejects size > 50 as INVALID_PAGE (422).
              return this.api.wordSets(card.id, requestedPage, size, query.get('level'));
            }),
            map((page) => ({ ok: true as const, page })),
            catchError((error: VocabularyApiError) => of({ ok: false as const, error })),
          );
        }),
        takeUntilDestroyed(inject(DestroyRef)),
      )
      .subscribe((result) => {
        if (!result.ok) {
          this.groups.set([]);
          this.error.set(result.error);
          this.loading.set(false);
          return;
        }
        this.wordSetItems.set(result.page.items);
        this.updateGroups();
        const group = this.route.snapshot.queryParamMap.get('group');
        this.activeGroup.set(this.groups().some((item) => item.key === group) ? group : null);
        this.page.set(result.page.page);
        this.totalPages.set(Math.max(result.page.totalPages, 1));
        this.totalWordSets.set(result.page.totalElements);
        this.hasNext.set(result.page.hasNext);
        this.hasPrevious.set(result.page.hasPrevious);
        this.loading.set(false);
        this.error.set(null);
      });
  }

  visibleGroups(): WordSetGroup[] {
    return this.activeGroup()
      ? this.groups().filter((group) => group.key === this.activeGroup())
      : this.groups();
  }
  groupChrome(): boolean {
    return showGroupChrome(this.groups());
  }
  orderedSets(): WordSetDto[] {
    return [...this.wordSetItems()].sort(
      (left, right) =>
        (left.displayOrder ?? Number.MAX_SAFE_INTEGER) -
          (right.displayOrder ?? Number.MAX_SAFE_INTEGER) || left.id - right.id,
    );
  }
  startSet(): WordSetDto | null {
    return this.orderedSets().find((set) => set.wordCount > 0) ?? null;
  }
  browseContext() {
    const query = this.route.snapshot.queryParamMap;
    const page = Number(query.get('browsePage') ?? 0);
    return {
      keyword: query.get('keyword'),
      category: query.get('category'),
      topic: query.get('topic'),
      level: query.get('level'),
      goal: query.get('goal'),
      page: Number.isSafeInteger(page) && page >= 0 ? page : 0,
    };
  }
  loginNext(): string {
    const slug = this.slug() || this.route.snapshot.paramMap.get('slug') || '';
    return slug ? `/vocab/${encodeURIComponent(slug)}` : '/vocab';
  }
  readonly lessonOrder = unitNumber;
  lessonNumber(set: WordSetDto, index: number): string {
    return String(unitNumber(set, index)).padStart(2, '0');
  }
  hasWords(set: WordSetDto): boolean {
    return set.wordCount > 0;
  }
  visibleDescription(card: CollectionCardDto): string | null {
    return visibleCatalogDescription(card.description, card.totalWords);
  }
  groupWordCount(group: WordSetGroup): number {
    return group.items.reduce((total, item) => total + item.wordCount, 0);
  }
  private updateGroups(): void {
    this.groups.set(
      groupWordSets(
        this.wordSetItems(),
        this.transloco.translate('vocabNext.collection.missingGroup'),
      ),
    );
  }
  reload(): void {
    this.refresh$.next();
  }
  setGroup(group: string | null): void {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { group: group || null },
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

  setPageSize(size: number): void {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { size, page: 0 },
      queryParamsHandling: 'merge',
    });
  }
}
