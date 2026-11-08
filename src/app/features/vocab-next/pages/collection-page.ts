import { NgTemplateOutlet } from '@angular/common';
import { StrokeIcon } from '../../../shared/components/stroke-icon/stroke-icon';
import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { Subject, catchError, combineLatest, map, merge, of, switchMap, tap } from 'rxjs';
import { StudyIdentity } from '../auth/study-identity';
import { VocabularyNextApi } from '../api/vocabulary-next.api';
import { CollectionCardDto, VocabularyApiError, WordSetDto } from '../api/vocabulary-next.models';
import { visibleCatalogDescription } from '../catalog/catalog-copy';
import {
  WordSetGroup,
  groupWordSets,
  showGroupChrome,
  unitNumber,
} from '../catalog/group-word-sets';

@Component({
  selector: 'app-vocab-collection',
  standalone: true,
  imports: [NgTemplateOutlet, RouterLink, StrokeIcon, TranslocoDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="mx-auto max-w-6xl px-4 py-7 sm:px-6 lg:px-8" *transloco="let t">
      <nav
        class="flex flex-wrap items-center gap-2 text-sm"
        [attr.aria-label]="t('vocabNext.collection.breadcrumb')"
      >
        <a
          class="inline-flex min-h-8 items-center text-[var(--color-on-surface-muted)] hover:text-[var(--color-brand-600)]"
          routerLink="/vocab"
          >{{ t('vocabNext.collection.breadcrumbVocab') }}</a
        >
        @if (collection(); as crumb) {
          <span class="text-[var(--color-on-surface-muted)]" aria-hidden="true">/</span>
          <span class="font-semibold text-[var(--color-on-surface)]">{{ crumb.name }}</span>
        }
      </nav>

      @if (loading()) {
        <div class="mt-6 space-y-5">
          <div class="skeleton h-32 rounded-[12px]"></div>
          <div class="grid gap-3 sm:grid-cols-2">
            @for (item of [1, 2, 3, 4]; track item) {
              <div class="skeleton h-40 rounded-[12px]"></div>
            }
          </div>
        </div>
      } @else if (error(); as failure) {
        @if (failure.status === 401) {
          <div class="app-card mt-6 rounded-[12px] p-8 text-center">
            <p class="text-[var(--color-on-surface)]">
              {{ t('vocabNext.collection.signInToStudy') }}
            </p>
            <a class="btn-primary mt-4" routerLink="/auth" [queryParams]="{ next: loginNext() }">
              {{ t('common.login') }}
            </a>
          </div>
        } @else {
          <div class="banner-error mt-4" role="alert">
            <p>
              {{
                t(
                  failure.status === 404
                    ? 'vocabNext.errors.notFound'
                    : failure.status === 403
                      ? 'vocabNext.errors.premium'
                      : 'vocabNext.errors.generic'
                )
              }}
            </p>
            <button type="button" class="btn-primary mt-3 min-h-11" (click)="reload()">
              {{ t('vocabNext.player.retry') }}
            </button>
          </div>
        }
      } @else if (collection(); as card) {
        <header class="mt-5 flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
          <div class="flex gap-4">
            <span
              class="grid h-14 w-14 shrink-0 place-items-center rounded-[14px] bg-[var(--color-brand-100)] text-[var(--color-brand-600)]"
              aria-hidden="true"
              ><app-stroke-icon name="book" iconClass="h-7 w-7"
            /></span>
            <div class="max-w-3xl">
              <div class="flex flex-wrap items-center gap-2">
                <h1
                  class="font-display text-3xl font-bold tracking-tight text-[var(--color-on-surface)]"
                >
                  {{ card.name }}
                </h1>
                @if (card.plan === 'PREMIUM') {
                  <span
                    class="rounded-full bg-[var(--color-premium-dark)] px-2.5 py-1 text-[11px] font-bold text-[var(--color-gold-400)]"
                    >{{ t('vocabNext.collection.premium') }}</span
                  >
                }
              </div>
              @if (visibleDescription(card); as description) {
                <p class="mt-2 text-sm leading-6 text-[var(--color-on-surface-muted)]">
                  {{ description }}
                </p>
              }
              <p class="mt-3 tabular-nums text-sm text-[var(--color-on-surface-muted)]">
                {{ t('vocabNext.hub.unitCount', { count: card.wordSetCount }) }}
                <span class="mx-2">•</span>
                {{ t('vocabNext.hub.wordCount', { count: card.totalWords }) }}
                @if (card.level) {
                  <span class="mx-2">•</span>
                  {{ card.level }}
                }
              </p>
              @if (startSet(); as first) {
                <p class="mt-3 text-sm text-[var(--color-on-surface-muted)]">
                  {{ t('vocabNext.collection.startHint', { order: lessonOrder(first) }) }}
                </p>
              }
            </div>
          </div>
          <div class="flex flex-wrap gap-2">
            @if (startSet(); as first) {
              <a class="btn-primary" [routerLink]="['/vocab', slug(), first.id, 'setup']">
                {{ t('vocabNext.collection.startCta', { order: lessonOrder(first) }) }}
              </a>
            }
            <a
              class="inline-flex min-h-11 items-center justify-center gap-2 rounded-[12px] border border-[var(--color-outline)]/25 bg-[var(--color-surface-bright)] px-4 text-sm font-semibold hover:border-[var(--color-brand-300)] hover:text-[var(--color-brand-600)]"
              [routerLink]="['/vocab', slug(), 'games']"
            >
              <app-stroke-icon name="gamepad" />{{ t('vocabNext.games.title') }}
            </a>
          </div>
        </header>

        <div class="mt-7 flex flex-col gap-4">
          <h2 class="font-display text-2xl font-semibold text-[var(--color-on-surface)]">
            {{ t('vocabNext.collection.wordSets') }}
          </h2>
          @if (groupChrome()) {
            <div
              class="scrollbar-none flex gap-1 overflow-x-auto overflow-y-hidden pb-2"
              role="tablist"
              [attr.aria-label]="t('vocabNext.collection.groupFilter')"
            >
              <button
                type="button"
                role="tab"
                class="relative h-8 shrink-0 rounded-full px-4 text-sm font-semibold before:absolute before:-inset-2 before:content-['']"
                [class.bg-[var(--color-brand-500)]]="!activeGroup()"
                [class.text-white]="!activeGroup()"
                [class.bg-[var(--color-surface-container)]]="activeGroup()"
                [attr.aria-selected]="!activeGroup()"
                (click)="activeGroup.set(null)"
              >
                {{ t('vocabNext.hub.all') }}
              </button>
              @for (group of groups(); track group.key) {
                <button
                  type="button"
                  role="tab"
                  class="relative h-8 shrink-0 rounded-full px-4 text-sm font-semibold before:absolute before:-inset-2 before:content-['']"
                  [class.bg-[var(--color-brand-500)]]="activeGroup() === group.key"
                  [class.text-white]="activeGroup() === group.key"
                  [class.bg-[var(--color-surface-container)]]="activeGroup() !== group.key"
                  [class.text-[var(--color-on-surface-muted)]]="activeGroup() !== group.key"
                  [attr.aria-selected]="activeGroup() === group.key"
                  (click)="activeGroup.set(group.key)"
                >
                  {{ group.label }}
                </button>
              }
            </div>
          }
        </div>

        <ng-template #wordSetCard let-set let-index="index">
          <li class="app-card rounded-[12px] p-4">
            <div class="flex items-start gap-3">
              <span
                class="grid h-10 w-10 shrink-0 place-items-center rounded-[10px] bg-[var(--color-surface-container)] font-display font-bold tabular-nums text-[var(--color-brand-600)]"
                >{{ lessonOrder(set, index) }}</span
              >
              <div class="min-w-0">
                <h4 class="font-display font-semibold leading-5 text-[var(--color-on-surface)]">
                  {{ set.name }}
                </h4>
                <p class="mt-1 tabular-nums text-xs text-[var(--color-on-surface-muted)]">
                  {{ t('vocabNext.hub.wordCount', { count: set.wordCount }) }}
                </p>
              </div>
            </div>
            <p class="mt-4 flex flex-wrap items-center gap-x-2 text-xs">
              <span class="text-emerald-700">0 {{ t('vocabNext.collection.mastered') }}</span>
              <span class="text-[var(--color-on-surface-muted)]" aria-hidden="true">·</span>
              <span class="text-blue-700">0 {{ t('vocabNext.collection.learning') }}</span>
              <span class="text-[var(--color-on-surface-muted)]" aria-hidden="true">·</span>
              <span class="text-[var(--color-on-surface-muted)]"
                >{{ set.wordCount }} {{ t('vocabNext.collection.newWords') }}</span
              >
            </p>
            <a
              class="mt-4 inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-[10px] bg-[var(--color-surface-container)] text-sm font-semibold text-[var(--color-on-surface)] transition-colors hover:bg-[var(--color-brand-100)] hover:text-[var(--color-brand-600)]"
              [routerLink]="['/vocab', slug(), set.id]"
              ><app-stroke-icon name="play" />{{ t('vocabNext.collection.openSet') }}</a
            >
          </li>
        </ng-template>

        @if (groupChrome()) {
          @for (group of visibleGroups(); track group.key) {
            <section class="mt-3">
              <div
                class="flex flex-wrap items-center gap-2 border-b border-[var(--color-outline)]/15 pb-3"
              >
                <h3 class="font-display text-base font-semibold text-[var(--color-on-surface)]">
                  {{ group.label }}
                </h3>
                <span class="tabular-nums text-xs text-[var(--color-on-surface-muted)]">{{
                  t('vocabNext.collection.groupSummary', {
                    sets: group.items.length,
                    words: groupWordCount(group),
                  })
                }}</span>
              </div>
              <ul class="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                @for (set of group.items; track set.id; let index = $index) {
                  <ng-container
                    *ngTemplateOutlet="wordSetCard; context: { $implicit: set, index: index }"
                  ></ng-container>
                }
              </ul>
            </section>
          }
        } @else if (orderedSets().length > 0) {
          <ul class="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            @for (set of orderedSets(); track set.id; let index = $index) {
              <ng-container
                *ngTemplateOutlet="wordSetCard; context: { $implicit: set, index: index }"
              ></ng-container>
            }
          </ul>
        }
        @if (groups().length === 0) {
          <p
            class="app-card mt-6 rounded-[12px] p-8 text-center text-[var(--color-on-surface-muted)]"
          >
            {{ t('vocabNext.collection.empty') }}
          </p>
        }
        @if (hasPrevious() || hasNext()) {
          <nav class="mt-6 flex justify-center gap-3">
            <button
              type="button"
              class="relative h-8 px-3 before:absolute before:-inset-2 before:content-['']"
              [disabled]="!hasPrevious()"
              (click)="setPage(page() - 1)"
            >
              {{ t('vocabNext.common.prev') }}
            </button>
            <button
              type="button"
              class="relative h-8 px-3 before:absolute before:-inset-2 before:content-['']"
              [disabled]="!hasNext()"
              (click)="setPage(page() + 1)"
            >
              {{ t('vocabNext.common.next') }}
            </button>
          </nav>
        }
      }
    </section>
  `,
})
export class CollectionPage {
  private readonly api = inject(VocabularyNextApi);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly transloco = inject(TranslocoService);
  readonly slug = signal('');
  readonly collection = signal<CollectionCardDto | null>(null);
  readonly groups = signal<WordSetGroup[]>([]);
  readonly activeGroup = signal<string | null>(null);
  private readonly wordSetItems = signal<WordSetDto[]>([]);
  readonly page = signal(0);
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
          this.loading.set(true);
          this.error.set(null);
          this.wordSetItems.set([]);
          this.groups.set([]);
        }),
        switchMap(([params, query, userId]) => {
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
              return this.api.wordSets(card.id, Number(query.get('page') ?? 0), 50);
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
        this.page.set(result.page.page);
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
    return this.orderedSets()[0] ?? null;
  }
  loginNext(): string {
    const slug = this.slug() || this.route.snapshot.paramMap.get('slug') || '';
    return slug ? `/vocab/${encodeURIComponent(slug)}` : '/vocab';
  }
  readonly lessonOrder = unitNumber;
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
  setPage(page: number): void {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { page },
      queryParamsHandling: 'merge',
    });
  }
}
