import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter, Router } from '@angular/router';
import { provideTransloco, TranslocoLoader } from '@jsverse/transloco';
import { BehaviorSubject, of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { HubPage } from './hub-page';

class Loader implements TranslocoLoader { getTranslation() { return of({}); } }
const page = (items: unknown[], index = 0, hasNext = false) => ({ data: { items, page: index, size: 50, totalElements: items.length, totalPages: hasNext ? 2 : 1, hasNext, hasPrevious: index > 0 } });

describe('Independent vocabulary browse filters', () => {
  it('loads all books, combines URL filters server-side, preserves context and clears only browse filters', async () => {
    const query = new BehaviorSubject(convertToParamMap({ topic: '70', category: 'book', level: 'A2', page: '2', campaign: 'keep' }));
    await TestBed.configureTestingModule({ imports: [HubPage], providers: [
      provideRouter([]), provideHttpClient(), provideHttpClientTesting(),
      { provide: ActivatedRoute, useValue: { queryParamMap: query, get snapshot() { return { queryParamMap: query.value }; } } },
      provideTransloco({ config: { availableLangs: ['en'], defaultLang: 'en', prodMode: true }, loader: Loader }),
    ] }).compileComponents();
    const router = TestBed.inject(Router);
    const navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    const fixture = TestBed.createComponent(HubPage);
    const http = TestBed.inject(HttpTestingController);
    fixture.detectChanges();
    const initial = http.expectOne(req => req.url.endsWith('/collections'));
    expect(initial.request.params.get('topicId')).toBe('70');
    expect(initial.request.params.get('categorySlug')).toBe('book');
    expect(initial.request.params.get('level')).toBe('A2');
    expect(initial.request.params.get('page')).toBe('2');
    http.expectOne(req => req.url.endsWith('/topics')).flush(page([]));
    http.expectOne(req => req.url.endsWith('/categories') && req.params.get('page') === '0')
      .flush(page([{ id: 1, name: 'Book one', slug: 'book' }],0,true));
    http.expectOne(req => req.url.endsWith('/categories') && req.params.get('page') === '1')
      .flush(page([{ id: 2, name: 'Book two', slug: 'book-two' }],1));
    http.expectOne(req => req.url.endsWith('/me/progress/stats')).flush({ data: { wordsLearned: 0, dueToday: 0, mastered: 0 } });
    query.next(convertToParamMap({ topic: '70', category: 'book', level: 'B1', page: '0', campaign: 'keep' }));
    expect(initial.cancelled).toBe(true);
    http.expectOne(req => req.url.endsWith('/collections') && req.params.get('level') === 'B1').flush(page([{
      id: 4, name: 'Travel', slug: 'travel', level: 'B1', plan: 'FREE', categories: [], wordSetCount: 2, totalWords: 20,
    }]));
    fixture.detectChanges();
    expect(fixture.componentInstance.categories()).toHaveLength(2);
    expect(fixture.componentInstance.browseContext()).toMatchObject({ topic: 70, category: 'book', level: 'B1', browsePage: 0 });
    expect(fixture.nativeElement.querySelector('a[href*="/vocab/travel"]')?.getAttribute('href')).toContain('topic=70');
    fixture.componentInstance.setLevel('A1');
    expect(navigate).toHaveBeenLastCalledWith([], expect.objectContaining({ queryParams: { level: 'A1', page: 0 }, queryParamsHandling: 'merge' }));
    fixture.componentInstance.clearFilters();
    expect(navigate).toHaveBeenLastCalledWith([], expect.objectContaining({ queryParams: { keyword: null, category: null, topic: null, level: null, page: 0 }, queryParamsHandling: 'merge' }));
    http.verify();
  });
});
