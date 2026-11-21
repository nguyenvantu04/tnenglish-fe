import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { provideTransloco, TranslocoLoader } from '@jsverse/transloco';
import { of, throwError } from 'rxjs';
import { describe, expect, it } from 'vitest';
import { VocabularyNextApi } from '../api/vocabulary-next.api';
import { HubPage } from './hub-page';

class Loader implements TranslocoLoader {
  getTranslation() { return of({ vocabNext: {
    hub: { welcomeTitle: 'Start learning', welcomeNote: 'Choose a collection' },
    review: { allCaughtUp: 'All caught up', allCaughtUpSubtitle: 'Nothing due' },
  } }); }
}

async function render(wordsLearned: number, failStats = false) {
  let attempts = 0;
  const params = convertToParamMap({});
  const page = (items: unknown[]) => ({ items, page: 0, size: 12, totalElements: items.length,
    totalPages: 1, hasNext: false, hasPrevious: false });
  await TestBed.configureTestingModule({
    imports: [HubPage],
    providers: [
      provideRouter([]),
      provideHttpClient(),
      provideHttpClientTesting(),
      { provide: ActivatedRoute, useValue: { queryParamMap: of(params), snapshot: { queryParamMap: params } } },
      { provide: VocabularyNextApi, useValue: {
        collections: () => of(page([{ id: 1, slug: 'travel', name: 'Travel', plan: 'FREE',
          categories: [], wordSetCount: 2, totalWords: 20, isPublished: true }])),
        categories: () => of(page([])),
        progressStats: () => failStats && attempts++ === 0
          ? throwError(() => ({ status: 503, domainCode: 'DEPENDENCY_UNAVAILABLE', message: '' }))
          : of({ wordsLearned, dueToday: 0, mastered: 0 }),
      } },
      provideTransloco({ config: { availableLangs: ['en'], defaultLang: 'en', prodMode: true }, loader: Loader }),
    ],
  }).compileComponents();
  const fixture = TestBed.createComponent(HubPage);
  fixture.detectChanges();
  TestBed.inject(HttpTestingController).expectOne(req => req.url.endsWith('/vocabulary/topics')).flush({ data: page([]) });
  await fixture.whenStable();
  fixture.detectChanges();
  return fixture;
}

describe('Hub onboarding and truthful progress', () => {
  it('keeps the catalog available on a stats failure and recovers without fake zero counts', async () => {
    const fixture = await render(5, true);
    expect(fixture.componentInstance.stats()).toBeNull();
    expect(fixture.componentInstance.statsError()?.status).toBe(503);
    expect(fixture.nativeElement.textContent).toContain('Travel');
    expect(fixture.nativeElement.querySelector('[data-new-learner]')).toBeNull();
    fixture.componentInstance.loadStats();
    fixture.detectChanges();
    expect(fixture.componentInstance.statsError()).toBeNull();
    expect(fixture.componentInstance.stats()?.wordsLearned).toBe(5);
    expect(fixture.nativeElement.textContent).toContain('All caught up');
  });

  it('invites a new learner to begin instead of claiming their reviews are complete', async () => {
    const fixture = await render(0);
    expect(fixture.nativeElement.querySelector('[data-new-learner]')).not.toBeNull();
    expect(fixture.nativeElement.textContent).toContain('Start learning');
    expect(fixture.nativeElement.textContent).not.toContain('All caught up');
    expect(fixture.nativeElement.querySelector('[role="progressbar"]')).toBeNull();
    expect(fixture.nativeElement.textContent).toContain('Travel');
  });

  it('shows caught-up feedback only when there is a learning history', async () => {
    const fixture = await render(5);
    expect(fixture.nativeElement.querySelector('[data-new-learner]')).toBeNull();
    expect(fixture.nativeElement.textContent).toContain('All caught up');
    expect(fixture.nativeElement.querySelector('[role="progressbar"]')).toBeNull();
  });
});
