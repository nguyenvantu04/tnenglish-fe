import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  OnDestroy,
  inject,
  signal,
} from '@angular/core';
import { LearnerHeader } from '../../../shared/components/learner-header/learner-header';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { StrokeIcon } from '../../../shared/components/stroke-icon/stroke-icon';
import { TranslocoDirective } from '@jsverse/transloco';
import { ButtonModule } from 'primeng/button';
import { CardModule } from 'primeng/card';
import { TableModule } from 'primeng/table';
import { TabsModule } from 'primeng/tabs';
import { toObservable } from '@angular/core/rxjs-interop';
import {
  Subject,
  catchError,
  combineLatest,
  distinctUntilChanged,
  forkJoin,
  map,
  merge,
  of,
  switchMap,
  tap,
} from 'rxjs';
import { StudyIdentity } from '../auth/study-identity';
import { VocabularyNextApi } from '../api/vocabulary-next.api';
import { VocabularyApiError, WordDto, WordSetDto } from '../api/vocabulary-next.models';
import { StudyAudio } from '../audio/study-audio';
import { StudySessionDialog } from '../components/study-session-dialog';
import { ContextReadingDialog } from '../components/context-reading-dialog/context-reading-dialog';
import { safeMediaUrl } from '../audio/media-url';

@Component({
  selector: 'app-vocab-wordset',
  standalone: true,
  imports: [
    LearnerHeader,
    StudySessionDialog,
    ContextReadingDialog,
    RouterLink,
    StrokeIcon,
    TranslocoDirective,
    ButtonModule,
    CardModule,
    TableModule,
    TabsModule,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './wordset-page.html',
})
export class WordsetPage implements OnDestroy {
  private readonly api = inject(VocabularyNextApi);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly audio = inject(StudyAudio);
  readonly studyOpen = signal(false);
  readonly slug = signal('');
  readonly set = signal<WordSetDto | null>(null);
  readonly words = signal<WordDto[]>([]);
  readonly view = signal<'card' | 'table'>('card');
  readonly page = signal(0);
  readonly hasNext = signal(false);
  readonly hasPrevious = signal(false);
  readonly loading = signal(true);
  readonly error = signal<VocabularyApiError | null>(null);
  private readonly identity = inject(StudyIdentity);
  private readonly refresh$ = new Subject<void>();

  constructor() {
    merge(
      combineLatest([
        this.route.paramMap,
        this.route.queryParamMap,
        toObservable(this.identity.userId),
      ]).pipe(
        tap(([, query]) => this.view.set(query.get('view') === 'table' ? 'table' : 'card')),
        // View-only navigation must not remove focused tabs or refetch private catalog data.
        // Identity, source and page changes still cancel and clear the previous projection.
        distinctUntilChanged(
          ([previousParams, previousQuery, previousUser], [params, query, user]) =>
            previousUser === user &&
            previousParams.get('slug') === params.get('slug') &&
            previousParams.get('wordSetId') === params.get('wordSetId') &&
            previousQuery.get('page') === query.get('page'),
        ),
      ),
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
          this.studyOpen.set(false);
          this.loading.set(true);
          this.error.set(null);
          this.set.set(null);
          this.words.set([]);
          this.page.set(0);
          this.hasNext.set(false);
          this.hasPrevious.set(false);
          this.audio.stop();
        }),
        switchMap(([params, query, userId]) => {
          this.slug.set(params.get('slug') ?? '');
          if (!userId) {
            this.set.set(null);
            return of({
              ok: false as const,
              error: { status: 401, domainCode: 'AUTH_REQUIRED', message: '' },
            });
          }
          const id = Number(params.get('wordSetId'));
          const page = Number(query.get('page') ?? 0);
          const requestedPage = Number.isSafeInteger(page) && page >= 0 ? page : 0;
          return forkJoin({
            set: this.api.wordSet(id),
            words: this.api.words(id, requestedPage, 20),
          }).pipe(
            map((data) => ({ ok: true as const, data })),
            catchError((error: VocabularyApiError) => of({ ok: false as const, error })),
          );
        }),
        takeUntilDestroyed(inject(DestroyRef)),
      )
      .subscribe((result) => {
        if (!result.ok) {
          this.set.set(null);
          this.words.set([]);
          this.error.set(result.error);
          this.loading.set(false);
          return;
        }
        this.set.set(result.data.set);
        if (this.route.snapshot.queryParamMap.get('study') === '1') {
          this.studyOpen.set(true);
          // Replace the legacy marker; view-only query changes do not reload this page.
          void this.router.navigate([], {
            relativeTo: this.route,
            queryParams: { study: null },
            queryParamsHandling: 'merge',
            replaceUrl: true,
          });
        }
        this.words.set(result.data.words.items);
        this.page.set(result.data.words.page);
        this.hasNext.set(result.data.words.hasNext);
        this.hasPrevious.set(result.data.words.hasPrevious);
        this.loading.set(false);
        this.error.set(null);
      });
  }

  ngOnDestroy(): void {
    this.audio.stop();
    this.words.set([]);
  }

  reload(): void {
    this.refresh$.next();
  }

  setPage(page: number): void {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { page },
      queryParamsHandling: 'merge',
    });
  }

  onViewKeydown(event: KeyboardEvent): void {
    if (
      event.key !== 'ArrowLeft' &&
      event.key !== 'ArrowRight' &&
      event.key !== 'Home' &&
      event.key !== 'End'
    ) {
      return;
    }
    event.preventDefault();
    const nextView = event.key === 'ArrowLeft' || event.key === 'Home' ? 'card' : 'table';
    this.setView(nextView);
    document.getElementById(`wordset-view-${nextView}-tab`)?.focus();
  }

  setView(view: 'card' | 'table'): void {
    this.view.set(view);
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { view },
      queryParamsHandling: 'merge',
    });
  }

  accent(word: WordDto, kind: 'us' | 'uk'): string | null {
    return safeMediaUrl(kind === 'us' ? word.audioUsUrl : word.audioUkUrl);
  }

  safe(value: string | null): string | null {
    return safeMediaUrl(value);
  }

  play(word: WordDto, kind: 'us' | 'uk' | 'main'): void {
    const url = kind === 'main' ? this.safe(word.audioUrl) : this.accent(word, kind);
    if (url) {
      this.audio.play(url);
      return;
    }
    this.audio.speak(word.word, kind === 'uk' ? 'en-GB' : 'en-US');
  }
}
